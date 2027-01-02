import { randomBytes } from 'node:crypto';
import { MovementType, Order, OrderStatus, Prisma, Role } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { GraphQLContext } from '../index.js';
import { authorize, STAFF_ROLES } from '../utils/auth.js';
import { getYearRange } from '../utils/common.js';
import { ProductService } from './product.service.js';
import { PushService } from './push.service.js';
import { CreateOrderInput, CreateOrderProductInput } from '@df/types/order';
import { IPushMessage } from '@df/types/pushes';
import {
    getLocationStatus,
    normalizeLocationDeliveryTime,
    type LocationSchedule,
} from '@df/types/location';
import { ProductionService } from './production.service.js';
import { isDirectDiscountActive } from '@df/types/product';
import { connect } from 'node:http2';

const ORDER_NUMBER_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const ORDER_NUMBER_ATTEMPTS = 10;

function generateOrderNumber(year: number, numberInt: number): string {
    const token = Array.from(randomBytes(8), (byte) =>
        ORDER_NUMBER_ALPHABET.charAt(byte & 31)
    ).join('');
    return `${year.toString().slice(-2)}-${token.slice(0, 4)}-${numberInt.toString().padStart(4, '0')}`; //-${token.slice(4)}`;
}

function isOrderNumberUniqueConflict(error: unknown): boolean {
    if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== 'P2002'
    ) {
        return false;
    }

    const target = error.meta?.target;
    const fields = Array.isArray(target) ? target : [target];
    return fields.some(
        (field) =>
            typeof field === 'string' && field.toLowerCase().includes('number')
    );
}

function getNewOrderPushMessage(
    orderNumber: string,
    customerName: string
): IPushMessage {
    return {
        title: {
            default: 'New order received',
            ts: {
                de: 'Neue Bestellung eingegangen',
                fr: 'Nouvelle commande reçue',
                es: 'Nuevo pedido recibido',
                ru: 'Поступил новый заказ',
                it: 'Nuovo ordine ricevuto',
                sr: 'Primljena je nova porudžbina',
            },
        },
        body: {
            default: `Order #${orderNumber} from ${customerName}`,
            ts: {
                de: `Bestellung #${orderNumber} von ${customerName}`,
                fr: `Commande n° ${orderNumber} de ${customerName}`,
                es: `Pedido n.º ${orderNumber} de ${customerName}`,
                ru: `Заказ №${orderNumber} от ${customerName}`,
                it: `Ordine n. ${orderNumber} da ${customerName}`,
                sr: `Porudžbina br. ${orderNumber} od ${customerName}`,
            },
        },
    };
}

function getOrderPushUrl(orderId: string): string {
    return `/tool/Orders/${encodeURIComponent(orderId)}`;
}

export class OrderService {
    static removeDoubles(
        ctx: GraphQLContext,
        order: CreateOrderInput
    ): CreateOrderInput {
        const uniqueWithMax = Object.values(
            order.products.reduce<Record<string, CreateOrderProductInput>>(
                (acc, current) => {
                    const key = `${current.productId}-${current.variantId ?? current.variantLabel}`;
                    const existing = acc[key];

                    // Если объекта с таким id еще нет ИЛИ текущая версия больше существующей
                    if (!existing || current.quantity > existing.quantity) {
                        acc[key] = current;
                    }

                    return acc;
                },
                {}
            )
        );
        return {
            ...order,
            products: uniqueWithMax,
        };
    }
    static async checkAvailability(
        ctx: GraphQLContext,
        order: CreateOrderInput
    ): Promise<CreateOrderInput> {
        const stocks = ProductService.getPublicProductsWithStock(ctx);
        const userDraft = prisma.order.findFirst({
            where: {
                status: OrderStatus.DRAFT,
                customerUserId: ctx.userId,
                locationId: ctx.locationId,
            },
            include: {
                products: true,
            },
        });
        const location = ctx.locationId
            ? prisma.location.findUnique({ where: { id: ctx.locationId } })
            : Promise.resolve(null);
        const calcData = await Promise.all([stocks, userDraft, location]);
        let plannedReadyAt: Date | null = null;
        for (const product of order.products) {
            const stock = calcData[0].find((el) => el.id === product.productId);
            if (stock !== undefined) {
                const balances = stock.stockBalances.find((s) =>
                    product.variantId
                        ? s.variantId === product.variantId ||
                          (!s.variantId &&
                              s.variantLabel === product.variantLabel)
                        : s.variantLabel === product.variantLabel
                );
                const delta = balances
                    ? balances.physical_balance - balances.reserved_balance
                    : 0;
                const oldQty = calcData[1]?.products.find(
                    (el) =>
                        el.productId === product.productId &&
                        (product.variantId
                            ? el.variantId === product.variantId ||
                              (!el.variantId &&
                                  el.variantLabel === product.variantLabel)
                            : el.variantLabel === product.variantLabel)
                )?.quantity;
                const availableQuantity =
                    delta + (oldQty && calcData[1]?.id ? oldQty : 0);
                if (product.quantity > availableQuantity) {
                    const productionHours = Number.isFinite(
                        stock.productionHours
                    )
                        ? Math.max(0, stock.productionHours)
                        : 24;
                    const candidate = new Date(
                        Date.now() + productionHours * 60 * 60 * 1000
                    );
                    const rounded = new Date(
                        Math.ceil(candidate.getTime() / (30 * 60 * 1000)) *
                            30 *
                            60 *
                            1000
                    );
                    if (!plannedReadyAt || rounded > plannedReadyAt) {
                        plannedReadyAt = rounded;
                    }
                }
            }
        }
        if (calcData[2]) {
            const locationSchedule: LocationSchedule = {
                timezone: calcData[2].timezone,
                openingHours:
                    (calcData[2]
                        .openingHours as LocationSchedule['openingHours']) ??
                    null,
                isManuallyPaused: calcData[2].isManuallyPaused,
                pausedUntil: calcData[2].pausedUntil,
                openingBufferMinutes: calcData[2].openingBufferMinutes,
                closingCutoffMinutes: calcData[2].closingCutoffMinutes,
            };
            if (!plannedReadyAt) {
                const status = getLocationStatus(
                    locationSchedule,
                    new Date(),
                    true
                );
                if (!status.isOpen) {
                    plannedReadyAt = status.opensAt;
                }
            } else {
                plannedReadyAt = normalizeLocationDeliveryTime(
                    locationSchedule,
                    plannedReadyAt
                );
            }
        }
        return {
            ...order,
            orderDate: plannedReadyAt,
        };
    }
    static async normalizeOrder(
        ctx: GraphQLContext,
        order: CreateOrderInput
    ): Promise<CreateOrderInput> {
        return OrderService.checkAvailability(
            ctx,
            OrderService.removeDoubles(ctx, order)
        );
    }

    static async getEffectivePrice(
        ctx: GraphQLContext,
        productId: string,
        qty: number,
        variantionLabel?: string,
        modifierIds: string[] = [],
        entityTypeOverride?: 'INDIVIDUAL' | 'LEGAL_ENTITY'
    ): Promise<number> {
        const locationId = ctx.locationId;

        if (!locationId) {
            throw new Error('Location ID is missing in context');
        }

        // 1. Проверяем тип пользователя
        let isLegalEntity = entityTypeOverride === 'LEGAL_ENTITY';
        if (entityTypeOverride === undefined && ctx.userId) {
            const user = await prisma.user.findFirst({
                where: { id: ctx.userId, blocked: false },
                select: { entityType: true },
            });
            if (user?.entityType === 'LEGAL_ENTITY') {
                isLegalEntity = true;
            }
        }

        // 2. Запрашиваем продукт
        const product = await prisma.product.findFirst({
            where: {
                id: productId,
                isPublic: true,
            },
            include: {
                variants: {
                    include: {
                        locationPrices: {
                            where: { locationId: locationId },
                        },
                    },
                },
                modifierGroups: {
                    include: {
                        modifiers: {
                            include: {
                                locationPrices: {
                                    where: { locationId: locationId },
                                },
                            },
                        },
                    },
                },
            },
        });

        if (!product) {
            throw new Error(
                `Product with ID ${productId} not found or inactive`
            );
        }

        // 3. Валидация правил групп модификаторов
        for (const group of product.modifierGroups) {
            const groupModifierIds = group.modifiers.map((m) => m.id);
            const selectedInGroupCount = modifierIds.filter((id) =>
                groupModifierIds.includes(id)
            ).length;

            if (
                group.isRequired &&
                selectedInGroupCount < Math.max(1, group.minSelect)
            ) {
                throw new Error(`Modifier group "${group.title}" is required.`);
            }
            if (
                !group.isRequired &&
                group.minSelect > 0 &&
                selectedInGroupCount > 0 &&
                selectedInGroupCount < group.minSelect
            ) {
                throw new Error(
                    `Minimum ${group.minSelect} options required for "${group.title}".`
                );
            }
            if (group.maxSelect > 0 && selectedInGroupCount > group.maxSelect) {
                throw new Error(
                    `Maximum ${group.maxSelect} options allowed for "${group.title}".`
                );
            }
        }

        // 4. Определяем нужный вариант товара
        let targetVariant;
        if (variantionLabel) {
            targetVariant = product.variants.find((v) => {
                const labelObj = v.label as Record<string, string>;
                return Object.values(labelObj).includes(variantionLabel);
            });
        } else {
            // Если массив не пустой, берем первый дефолтный вариант
            targetVariant = product.variants[0];
        }

        if (!targetVariant) {
            throw new Error(`Variant not found for product ${productId}`);
        }

        // 🔥 ИСПРАВЛЕНИЕ: Берем первый элемент из массива [0]
        const locationPriceConfig = targetVariant.locationPrices[0];

        if (!locationPriceConfig || !locationPriceConfig.isAvailable) {
            throw new Error(
                `Product variant is not available in location ${locationId}`
            );
        }

        // 5. Выбираем базочную цену и скидки
        let basePrice: number;
        let discountsJson: any;
        let compareAtPrice: number | null | undefined;

        if (isLegalEntity) {
            basePrice =
                locationPriceConfig.legalEntityPrice ??
                locationPriceConfig.individualPrice;
            discountsJson = locationPriceConfig.legalDiscounts;
            compareAtPrice =
                locationPriceConfig.legalEntityCompareAtPrice ??
                (locationPriceConfig.legalEntityPrice == null
                    ? locationPriceConfig.individualCompareAtPrice
                    : undefined);
        } else {
            basePrice = locationPriceConfig.individualPrice;
            discountsJson = locationPriceConfig.individualDiscounts;
            compareAtPrice = locationPriceConfig.individualCompareAtPrice;
        }

        const hasActiveDirectDiscount = isDirectDiscountActive(
            basePrice,
            compareAtPrice,
            locationPriceConfig.discountEndsAt
        );

        // 6. Акционная цена заменяет скидку по количеству, а не комбинируется с ней.
        const discounts = (discountsJson as any) || [];
        if (!hasActiveDirectDiscount && discounts.length > 0) {
            const sortedDiscounts = [...discounts].sort(
                (a, b) => b.threshold - a.threshold
            );
            const applicableDiscount = sortedDiscounts.find(
                (tier) => qty >= tier.threshold
            );

            if (applicableDiscount) {
                const discountAmount =
                    (basePrice * applicableDiscount.discount) / 100;
                basePrice = basePrice - discountAmount;
            }
        }

        // 7. Считаем стоимость выбранных модификаторов
        let totalModifiersPrice = 0;
        const allModifiers = product.modifierGroups.flatMap(
            (group) => group.modifiers
        );

        for (const modifierId of modifierIds) {
            const modifier = allModifiers.find((m) => m.id === modifierId);

            if (!modifier) {
                throw new Error(
                    `Modifier ${modifierId} is not valid for product ${productId}`
                );
            }

            // 🔥 ИСПРАВЛЕНИЕ: Здесь тоже берем первый элемент массива [0]
            const modLocationConfig = modifier.locationPrices[0];

            if (!modLocationConfig || !modLocationConfig.isAvailable) {
                throw new Error(
                    `Modifier ${modifierId} is not available in location ${locationId}`
                );
            }

            let modPrice = isLegalEntity
                ? (modLocationConfig.legalEntityPrice ??
                  modLocationConfig.individualPrice)
                : modLocationConfig.individualPrice;

            totalModifiersPrice += modPrice;
        }

        const finalUnitPrice = basePrice + totalModifiersPrice;
        return finalUnitPrice * qty;
    }

    static async Draft(data: CreateOrderInput, ctx: GraphQLContext) {
        let newData: Order | null;
        await authorize(ctx);
        const normalizedOrder = await this.normalizeOrder(ctx, data);
        const oldDraft = await prisma.order.findFirst({
            where: {
                status: OrderStatus.DRAFT,
                customerUserId: ctx.userId,
                locationId: ctx.locationId,
            },
            include: {
                products: true,
            },
        });
        if (oldDraft && oldDraft.id !== data.id) {
            await prisma.order.delete({
                where: { id: oldDraft.id },
                include: {
                    products: true,
                },
            });
        }
        if (normalizedOrder.id === undefined) {
            const now = new Date();
            const { start, end } = getYearRange(now);
            const aggregate = await prisma.order.aggregate({
                where: {
                    locationId: ctx.locationId,
                    createdAt: {
                        gte: start,
                        lte: end,
                    },
                },
                _max: {
                    numberInt: true,
                },
            });

            const legacyNumberInt = (aggregate._max.numberInt ?? 0) + 1;
            // 1. Map the products into an array of Promises
            const productDataPromises = normalizedOrder.products.map(
                async (el, idx) => {
                    const price = await this.getEffectivePrice(
                        ctx,
                        el.productId,
                        el.quantity,
                        el.variantLabel ?? undefined
                    );
                    return {
                        product: {
                            connect: { id: el.productId },
                        },
                        variantId: el.variantId ?? null,
                        quantity: el.quantity,
                        sortOrder: idx,
                        variantLabel: el.variantLabel,
                        price: price,
                    };
                }
            );

            // 2. Wait for all prices to resolve concurrently
            const resolvedProducts = await Promise.all(productDataPromises);

            // 3. Create the order with the fully resolved data
            const totalPrice = resolvedProducts.reduce(
                (sum, p) => sum + p.price,
                0
            );
            const orderData = {
                ...normalizedOrder,
                customerName: normalizedOrder.customerName ?? '',
                customerUserId: ctx.userId,
                numberInt: legacyNumberInt,
                status: OrderStatus.DRAFT,
                locationId: ctx.locationId!,
                totalPrice,
                deliveryFee: 0,
                products: {
                    create: resolvedProducts,
                },
            };

            for (
                let attempt = 0;
                attempt < ORDER_NUMBER_ATTEMPTS;
                attempt += 1
            ) {
                try {
                    return await prisma.order.create({
                        data: {
                            ...orderData,
                            number: generateOrderNumber(
                                now.getFullYear(),
                                orderData.numberInt
                            ),
                        },
                        include: {
                            products: {
                                include: {
                                    product: {
                                        include: {
                                            variants: {
                                                include: {
                                                    locationPrices: true,
                                                },
                                            },
                                            modifierGroups: true,
                                            comboItems: true,
                                        },
                                    },
                                },
                            },
                        },
                    });
                } catch (error) {
                    if (
                        !isOrderNumberUniqueConflict(error) ||
                        attempt === ORDER_NUMBER_ATTEMPTS - 1
                    ) {
                        throw error;
                    }
                }
            }

            throw new Error('Unable to generate a unique order number');
        } else {
            newData = await prisma.order.findFirst({
                where: {
                    locationId: ctx.locationId,
                    customerUserId: ctx.userId,
                    id: data.id,
                },
                include: {
                    products: {
                        include: {
                            product: true,
                        },
                    },
                },
            });
            if (!newData)
                throw Error(
                    `INCONSTISTENCY: Order id = "${data.id}" not found`
                );
            // 1. Map the products into an array of Promises
            const productDataPromises = normalizedOrder.products.map(
                async (el, idx) => {
                    const price = await this.getEffectivePrice(
                        ctx,
                        el.productId,
                        el.quantity,
                        el.variantLabel ?? undefined
                    );

                    return {
                        product: {
                            connect: { id: el.productId },
                        },
                        variant: el.variantId ? {
                            connect: {id: el.variantId},
                        } : undefined,
                        quantity: el.quantity,
                        sortOrder: idx,
                        variantLabel: el.variantLabel,
                        price: isNaN(price) ? Infinity : price,
                    };
                }
            );

            // 2. Wait for all prices to resolve concurrently
            const resolvedProducts = await Promise.all(productDataPromises);

            const totalPrice = resolvedProducts.reduce(
                (sum, p) => sum + p.price,
                0
            );
            const deliveryFee = newData.deliveryFee;
            data.totalPrice = totalPrice + deliveryFee;

            const updatedOrder = await prisma.order.update({
                where: { id: data.id },
                data: {
                    products: {
                        deleteMany: { orderId: data.id },
                        create: resolvedProducts,
                    },
                    totalPrice: totalPrice + deliveryFee,
                    customerName: normalizedOrder.customerName,
                    orderDate: normalizedOrder.orderDate,
                },
                include: {
                    products: {
                        include: {
                            product: {
                                include: {
                                    variants: {
                                        include: {
                                            locationPrices: true,
                                        },
                                    },
                                    modifierGroups: true,
                                    comboItems: true,
                                },
                            },
                        },
                    },
                },
            });
            //console.log(updatedOrder);
            return updatedOrder;
        }
    }
    static async getCustomerDraft(ctx: GraphQLContext, orderId: string) {
        await authorize(ctx);
        const userId = ctx.userId;
        const locationId = ctx.locationId;
        if (!userId || !locationId) {
            throw new Error('Customer and location context are required');
        }

        const order = await prisma.order.findFirst({
            where: {
                id: orderId,
                customerUserId: userId,
                locationId,
                status: OrderStatus.DRAFT,
            },
            include: {
                products: {
                    include: {
                        product: true,
                    },
                },
            },
        });
        if (!order) {
            throw new Error('Draft order not found or cannot be submitted');
        }
        return order;
    }

    static async confirmCustomerDraft(
        ctx: GraphQLContext,
        orderId: string,
        delivery: {
            customerName: string;
            customerEmail: string;
            customerPhone: string;
            customerDeliveryAddress: string | null;
            deliveryLat?: number;
            deliveryLon?: number;
            deliveryFee: number;
            paymentMethod: string;
            shippingMethod: string;
            note?: string;
        }
    ) {
        await authorize(ctx);
        const userId = ctx.userId;
        const locationId = ctx.locationId;
        if (!userId || !locationId) {
            throw new Error('Customer and location context are required');
        }
        if (
            !Number.isFinite(delivery.deliveryFee) ||
            delivery.deliveryFee < 0
        ) {
            throw new Error('Delivery fee must be a non-negative number');
        }
        const customerPhone = delivery.customerPhone.trim();
        if (!customerPhone) {
            throw new Error('Customer phone is required');
        }

        await prisma.$transaction(async (transaction) => {
            const updated = await transaction.order.updateMany({
                where: {
                    id: orderId,
                    customerUserId: userId,
                    locationId,
                    status: OrderStatus.DRAFT,
                },
                data: {
                    status: OrderStatus.CONFIRMED,
                    customerName: delivery.customerName,
                    customerEmail: delivery.customerEmail,
                    customerPhone,
                    deliveryAddress: delivery.customerDeliveryAddress,
                    deliveryLocation:
                        delivery.deliveryLat !== undefined &&
                        delivery.deliveryLon !== undefined
                            ? {
                                  lat: delivery.deliveryLat,
                                  lon: delivery.deliveryLon,
                              }
                            : Prisma.DbNull,
                    deliveryFee: delivery.deliveryFee,
                    totalPrice: { increment: delivery.deliveryFee },
                    paymentMethod: delivery.paymentMethod,
                    shippingMethod: delivery.shippingMethod,
                    notes: delivery.note ?? null,
                },
            });
            if (updated.count !== 1) {
                throw new Error('Draft order not found or cannot be submitted');
            }

            await transaction.user.update({
                where: { id: userId },
                data: { phone: customerPhone },
            });
        });

        const order = await prisma.order.findUnique({
            where: { id: orderId },
            select: { id: true, number: true },
        });
        if (!order) {
            throw new Error('Confirmed order not found');
        }

        await PushService.sendLocationManagers(
            ctx,
            getNewOrderPushMessage(order.number, delivery.customerName),
            getOrderPushUrl(order.id)
        );
        return order;
    }

    static async getLocationOrders(ctx: GraphQLContext) {
        await authorize(ctx);
        const locationId = ctx.locationId;
        if (!locationId) {
            throw new Error('Location context is required to view orders');
        }

        let isStaff = false;
        try {
            await authorize(ctx, STAFF_ROLES);
            isStaff = true;
        } catch {
            isStaff = false;
        }

        const orders = await prisma.order.findMany({
            where: isStaff
                ? { locationId }
                : { locationId, customerUserId: ctx.userId ?? undefined },
            include: {
                products: {
                    include: {
                        product: true,
                    },
                },
            },
            orderBy: [{ createdAt: 'desc' }],
        });
        const customerIds = [
            ...new Set(
                orders
                    .map((order) => order.customerUserId)
                    .filter((userId): userId is string => Boolean(userId))
            ),
        ];
        const customers = customerIds.length
            ? await prisma.user.findMany({
                  where: { id: { in: customerIds }, blocked: false },
                  select: { id: true, email: true, phone: true },
              })
            : [];
        const customerById = new Map(
            customers.map((customer) => [customer.id, customer])
        );

        return orders.map((order) => {
            const customer = order.customerUserId
                ? customerById.get(order.customerUserId)
                : undefined;
            return {
                ...order,
                customerEmail: order.customerEmail ?? customer?.email ?? null,
                customerPhone: order.customerPhone ?? customer?.phone ?? null,
            };
        });
    }

    static async startProduction(ctx: GraphQLContext, orderId: string) {
        await authorize(ctx, [Role.MANAGER, Role.SUPERVISOR, Role.EMPLOYEE]);
        const locationId = ctx.locationId;
        if (!locationId) {
            throw new Error('Location context is required to update orders');
        }

        const updated = await prisma.order.updateMany({
            where: {
                id: orderId,
                locationId,
                status: OrderStatus.CONFIRMED,
            },
            data: {
                status: OrderStatus.IN_PRODUCTION,
            },
        });
        if (updated.count !== 1) {
            throw new Error(
                'Order not found in this location or is not awaiting acceptance'
            );
        }

        const order = await prisma.order.findFirst({
            where: { id: orderId, locationId },
            include: {
                products: {
                    include: {
                        product: true,
                    },
                },
            },
        });
        if (!order) {
            throw new Error('Updated order could not be loaded');
        }
        return order;
    }

    static async markReady(ctx: GraphQLContext, orderId: string) {
        await authorize(ctx, [Role.MANAGER, Role.SUPERVISOR, Role.EMPLOYEE]);
        const locationId = ctx.locationId;
        if (!locationId) {
            throw new Error('Location context is required to update orders');
        }

        const updated = await prisma.order.updateMany({
            where: {
                id: orderId,
                locationId,
                status: OrderStatus.IN_PRODUCTION,
            },
            data: { status: OrderStatus.READY },
        });
        if (updated.count !== 1) {
            throw new Error(
                'Order not found in this location or is not in production'
            );
        }

        const order = await prisma.order.findFirst({
            where: { id: orderId, locationId },
            include: {
                products: {
                    include: {
                        product: true,
                    },
                },
            },
        });
        if (!order) {
            throw new Error('Ready order could not be loaded');
        }
        return order;
    }

    private static async transitionManagerOrder(
        ctx: GraphQLContext,
        orderId: string,
        fromStatuses: OrderStatus[],
        status: OrderStatus
    ) {
        await authorize(ctx, Role.MANAGER);
        const locationId = ctx.locationId;
        if (!locationId) {
            throw new Error('Location context is required to update orders');
        }

        const updated = await prisma.order.updateMany({
            where: {
                id: orderId,
                locationId,
                status: { in: fromStatuses },
            },
            data: { status },
        });
        if (updated.count !== 1) {
            throw new Error(
                'Order not found in this location or has an invalid status'
            );
        }

        const order = await prisma.order.findFirst({
            where: { id: orderId, locationId },
            include: {
                products: {
                    include: { product: true },
                },
            },
        });
        if (!order) {
            throw new Error('Updated order could not be loaded');
        }
        return order;
    }

    static async dispatchOrder(ctx: GraphQLContext, orderId: string) {
        return await this.transitionManagerOrder(
            ctx,
            orderId,
            [OrderStatus.READY],
            OrderStatus.SHIPPED
        );
    }

    static async markOrderDelivered(ctx: GraphQLContext, orderId: string) {
        return await this.transitionManagerOrder(
            ctx,
            orderId,
            [OrderStatus.SHIPPED],
            OrderStatus.DELIVERED
        );
    }

    static async completeOrder(ctx: GraphQLContext, orderId: string) {
        await authorize(ctx, Role.MANAGER);
        const locationId = ctx.locationId;
        if (!locationId) {
            throw new Error('Location context is required to complete orders');
        }

        const completedOrder = await prisma.$transaction(async (tx) => {
            const updated = await tx.order.updateMany({
                where: {
                    id: orderId,
                    locationId,
                    status: {
                        in: [OrderStatus.READY, OrderStatus.DELIVERED],
                    },
                },
                data: { status: OrderStatus.COMPLETED },
            });
            if (updated.count !== 1) {
                throw new Error(
                    'Order not found in this location or cannot be completed'
                );
            }

            const order = await tx.order.findFirst({
                where: { id: orderId, locationId },
                include: { products: true },
            });
            if (!order) {
                throw new Error('Completed order could not be loaded');
            }

            await Promise.all(
                order.products.map((product) =>
                    tx.movement.create({
                        data: {
                            type: MovementType.SALE,
                            productId: product.productId,
                            variantId: product.variantId,
                            batchId: null,
                            variantLabel: product.variantLabel,
                            quantity: product.quantity,
                            locationId,
                            userId: ctx.userId,
                        },
                    })
                )
            );
            return order;
        });
        await Promise.all(
            completedOrder.products.map((product) =>
                ProductionService.ensureReplenishment(
                    locationId,
                    product.productId,
                    product.variantLabel,
                    product.variantId
                )
            )
        );
        return completedOrder;
    }

    static async cancelOrder(ctx: GraphQLContext, orderId: string) {
        await authorize(ctx, [Role.MANAGER, Role.SUPERVISOR]);
        const locationId = ctx.locationId;
        if (!locationId) {
            throw new Error('Location context is required to cancel orders');
        }

        const updated = await prisma.order.updateMany({
            where: {
                id: orderId,
                locationId,
                status: { not: OrderStatus.CANCELLED },
            },
            data: { status: OrderStatus.CANCELLED },
        });
        if (updated.count !== 1) {
            throw new Error(
                'Order not found in this location or is already cancelled'
            );
        }

        const order = await prisma.order.findFirst({
            where: { id: orderId, locationId },
            include: {
                products: {
                    include: {
                        product: true,
                    },
                },
            },
        });
        if (!order) {
            throw new Error('Cancelled order could not be loaded');
        }
        return order;
    }

    static async getDraft(ctx: GraphQLContext): Promise<Order | null> {
        await authorize(ctx);
        const data = await prisma.order.findFirst({
            where: {
                status: OrderStatus.DRAFT,
                locationId: ctx.locationId,
                customerUserId: ctx.userId,
            },
            include: {
                products: {
                    include: {
                        product: {
                            include: {
                                variants: {
                                    include: {
                                        locationPrices: true,
                                    },
                                },
                                modifierGroups: true,
                                comboItems: true,
                            },
                        },
                    },
                },
            },
        });
        //console.log(data);
        return data;
    }

    static async order(
        ctx: GraphQLContext,
        orderId: string
    ): Promise<Order | null> {
        await authorize(ctx);
        const order = await prisma.order.findFirst({
            where: {
                id: orderId,
            },
            include: {
                products: {
                    include: {
                        product: {
                            include: {
                                variants: true,
                                modifierGroups: true,
                                comboItems: true,
                            },
                        },
                    },
                },
            },
        });
        if (
            order?.customerUserId === ctx.userId ||
            (await authorize(ctx, Role.MANAGER))
        ) {
            return order;
        }
        return null;
    }
}
