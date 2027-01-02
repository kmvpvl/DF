import { randomBytes } from 'node:crypto';
import { MovementType, OrderStatus, Prisma } from '@prisma/client';
import type {
    CashierProductInput,
    CashierSalesFilters,
} from '@df/types/cashier';
import { GraphQLContext } from '../index.js';
import { OrderService } from './order.service.js';
import { STAFF_ROLES, authorize } from '../utils/auth.js';
import { ProductionService } from './production.service.js';

const PAYMENT_METHODS = ['ONLINE', 'CARD', 'CASH', 'BANK_TRANSFER_7_DAYS'];

function lineKey(
    productId: string,
    variantId?: string | null,
    variantLabel?: string | null
): string {
    return `${productId}:${variantId ?? variantLabel ?? ''}`;
}

export class CashierService {
    private static async authorizeCashier(
        ctx: GraphQLContext
    ): Promise<{ locationId: string; userId: string }> {
        await authorize(ctx, STAFF_ROLES);
        if (!ctx.locationId) throw new Error('Location context is required');
        if (!ctx.userId) throw new Error('Not authenticated');
        return { locationId: ctx.locationId, userId: ctx.userId };
    }

    private static async getOwnDraft(ctx: GraphQLContext) {
        const { locationId, userId } = await this.authorizeCashier(ctx);
        return ctx.prisma.order.findFirst({
            where: {
                locationId,
                managerId: userId,
                customerUserId: null,
                shippingMethod: 'POS',
                status: OrderStatus.DRAFT,
            },
            include: { products: { include: { product: true } } },
            orderBy: { createdAt: 'desc' },
        });
    }

    private static async assertDraft(
        tx: Prisma.TransactionClient,
        ctx: GraphQLContext,
        orderId: string,
        locationId: string
    ) {
        if (!ctx.userId) throw new Error('Not authenticated');
        const order = await tx.order.findFirst({
            where: {
                id: orderId,
                locationId,
                managerId: ctx.userId,
                customerUserId: null,
                shippingMethod: 'POS',
                status: OrderStatus.DRAFT,
            },
            include: { products: true },
        });
        if (!order)
            throw new Error('Cashier draft not found or no longer active');
        return order;
    }

    private static async assertAvailability(
        tx: Prisma.TransactionClient,
        locationId: string,
        lines: CashierProductInput[],
        existingLines: CashierProductInput[]
    ) {
        const productIds = [...new Set(lines.map((line) => line.productId))];
        if (productIds.length === 0) return;

        const balances = await tx.stockFreeBalance.findMany({
            where: { locationId, productId: { in: productIds } },
        });
        const currentReserved = new Map<string, number>();
        for (const line of existingLines) {
            const key = lineKey(
                line.productId,
                line.variantId,
                line.variantLabel
            );
            currentReserved.set(
                key,
                (currentReserved.get(key) ?? 0) + line.quantity
            );
        }

        for (const line of lines) {
            if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
                throw new Error('Quantity must be greater than zero');
            }
            const balance = balances.find(
                (item) =>
                    item.productId === line.productId &&
                    (line.variantId
                        ? item.variantId === line.variantId ||
                          (!item.variantId &&
                              item.variantLabel === (line.variantLabel ?? null))
                        : item.variantLabel === (line.variantLabel ?? null))
            );
            const available =
                (balance
                    ? balance.physical_balance - balance.reserved_balance
                    : 0) +
                (currentReserved.get(
                    lineKey(line.productId, line.variantId, line.variantLabel)
                ) ?? 0);
            if (line.quantity > available) {
                throw new Error(
                    `Insufficient available stock for product ${line.productId} (${line.variantLabel ?? 'default'}): ${Math.max(0, available)} available`
                );
            }
        }
    }

    static async draft(ctx: GraphQLContext) {
        return this.getOwnDraft(ctx);
    }

    static async openSale(ctx: GraphQLContext) {
        const { locationId, userId } = await this.authorizeCashier(ctx);
        const existing = await this.getOwnDraft(ctx);
        if (existing) return existing;

        const numberInt =
            (
                await ctx.prisma.order.aggregate({
                    where: { locationId },
                    _max: { numberInt: true },
                })
            )._max.numberInt ?? 0;
        const number = `POS-${Date.now()}-${randomBytes(3).toString('hex')}`;
        return ctx.prisma.order.create({
            data: {
                number,
                numberInt: numberInt + 1,
                customerName: 'POS sale',
                customerUserId: null,
                status: OrderStatus.DRAFT,
                totalPrice: 0,
                isPaid: false,
                shippingMethod: 'POS',
                managerId: userId,
                locationId,
            },
            include: { products: { include: { product: true } } },
        });
    }

    static async updateCart(
        ctx: GraphQLContext,
        orderId: string,
        lines: CashierProductInput[]
    ) {
        const { locationId } = await this.authorizeCashier(ctx);
        const normalized = new Map<string, CashierProductInput>();
        for (const line of lines) {
            if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
                throw new Error('Quantity must be greater than zero');
            }
            const key = lineKey(
                line.productId,
                line.variantId,
                line.variantLabel
            );
            const existing = normalized.get(key);
            normalized.set(key, {
                productId: line.productId,
                variantId: line.variantId ?? null,
                variantLabel: line.variantLabel ?? null,
                quantity: line.quantity + (existing?.quantity ?? 0),
            });
        }
        const nextLines = [...normalized.values()];

        const completedOrder = await ctx.prisma.$transaction(
            async (tx) => {
                const draft = await this.assertDraft(
                    tx,
                    ctx,
                    orderId,
                    locationId
                );
                await this.assertAvailability(
                    tx,
                    locationId,
                    nextLines,
                    draft.products
                );

                const pricedLines = await Promise.all(
                    nextLines.map(async (line, sortOrder) => ({
                        ...line,
                        sortOrder,
                        price: await OrderService.getEffectivePrice(
                            ctx,
                            line.productId,
                            line.quantity,
                            line.variantLabel ?? undefined,
                            [],
                            'INDIVIDUAL'
                        ),
                    }))
                );
                const totalPrice = pricedLines.reduce(
                    (total, line) => total + line.price,
                    0
                );

                await tx.orderProduct.deleteMany({ where: { orderId } });
                if (pricedLines.length > 0) {
                    await tx.orderProduct.createMany({
                        data: pricedLines.map((line) => ({
                            orderId,
                            productId: line.productId,
                            variantId: line.variantId,
                            quantity: line.quantity,
                            variantLabel: line.variantLabel,
                            sortOrder: line.sortOrder,
                            price: line.price,
                        })),
                    });
                }
                await tx.order.update({
                    where: { id: orderId },
                    data: { totalPrice },
                });
                return tx.order.findUniqueOrThrow({
                    where: { id: orderId },
                    include: { products: { include: { product: true } } },
                });
            },
            { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
        );
        return completedOrder;
    }

    static async cancelSale(ctx: GraphQLContext, orderId: string) {
        const { locationId } = await this.authorizeCashier(ctx);
        await ctx.prisma.$transaction(async (tx) => {
            await this.assertDraft(tx, ctx, orderId, locationId);
            await tx.order.update({
                where: { id: orderId },
                data: { status: OrderStatus.CANCELLED },
            });
        });
        return true;
    }

    static async completeSale(
        ctx: GraphQLContext,
        orderId: string,
        paymentMethod: string
    ) {
        const { locationId, userId } = await this.authorizeCashier(ctx);
        const method = paymentMethod.trim();
        if (!method) throw new Error('Payment method is required');

        const completedOrder = await ctx.prisma.$transaction(
            async (tx) => {
                const draft = await this.assertDraft(
                    tx,
                    ctx,
                    orderId,
                    locationId
                );
                if (draft.products.length === 0) {
                    throw new Error('Cannot complete an empty sale');
                }

                const location = await tx.location.findUnique({
                    where: { id: locationId },
                    select: { availablePaymentMethods: true },
                });
                const availableMethods =
                    location?.availablePaymentMethods == null
                        ? PAYMENT_METHODS
                        : Array.isArray(location.availablePaymentMethods)
                          ? location.availablePaymentMethods.filter(
                                (value): value is string =>
                                    typeof value === 'string'
                            )
                          : [];
                if (
                    !PAYMENT_METHODS.includes(method) ||
                    !availableMethods.includes(method)
                ) {
                    throw new Error(
                        'Payment method is not available at this location'
                    );
                }

                await this.assertAvailability(
                    tx,
                    locationId,
                    draft.products,
                    draft.products
                );

                const group = await tx.movementGroup.create({
                    data: {
                        label: `POS sale ${draft.number}`,
                        userId,
                    },
                });
                await tx.movement.createMany({
                    data: draft.products.map((product) => ({
                        type: MovementType.SALE,
                        productId: product.productId,
                        variantId: product.variantId,
                        batchId: null,
                        variantLabel: product.variantLabel,
                        quantity: product.quantity,
                        locationId,
                        groupId: group.id,
                        userId,
                    })),
                });
                const updated = await tx.order.updateMany({
                    where: {
                        id: orderId,
                        locationId,
                        managerId: userId,
                        status: OrderStatus.DRAFT,
                    },
                    data: {
                        status: OrderStatus.COMPLETED,
                        isPaid: true,
                        paymentMethod: method,
                    },
                });
                if (updated.count !== 1) {
                    throw new Error('Cashier draft is no longer active');
                }
                return tx.order.findUniqueOrThrow({
                    where: { id: orderId },
                    include: { products: { include: { product: true } } },
                });
            },
            { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
        );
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

    static async sales(ctx: GraphQLContext, filters: CashierSalesFilters = {}) {
        const { locationId } = await this.authorizeCashier(ctx);
        const createdAt: Prisma.DateTimeFilter = {};
        if (filters.fromDate) {
            const from = new Date(filters.fromDate);
            if (!Number.isFinite(from.getTime()))
                throw new Error('Invalid fromDate');
            createdAt.gte = from;
        }
        if (filters.toDate) {
            const to = new Date(filters.toDate);
            if (!Number.isFinite(to.getTime()))
                throw new Error('Invalid toDate');
            to.setHours(23, 59, 59, 999);
            createdAt.lte = to;
        }

        return ctx.prisma.order.findMany({
            where: {
                locationId,
                shippingMethod: 'POS',
                status: OrderStatus.COMPLETED,
                ...(filters.paymentMethod
                    ? { paymentMethod: filters.paymentMethod }
                    : {}),
                ...(filters.productId
                    ? { products: { some: { productId: filters.productId } } }
                    : {}),
                ...(Object.keys(createdAt).length > 0 ? { createdAt } : {}),
            },
            include: { products: { include: { product: true } } },
            orderBy: { createdAt: 'desc' },
        });
    }
}
