import { ProductionOrderStatus, Role, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import type { GraphQLContext } from '../index.js';
import { authorize } from '../utils/auth.js';

const processMapInclude = {
    variant: { select: { id: true, productId: true } },
    ingredients: {
        include: {
            material: true,
            product: true,
        },
    },
} satisfies Prisma.ProcessMapInclude;

type LoadedProcessMap = Prisma.ProcessMapGetPayload<{
    include: typeof processMapInclude;
}>;

type VariantWithProcessMaps = Prisma.ProductVariantGetPayload<{
    include: { processMaps: { include: typeof processMapInclude } };
}>;

interface ProcurementFilter {
    locationId?: string;
    dueFrom?: string;
    dueTo?: string;
    expandSubProducts?: boolean;
}

interface ProcurementSourceOrder {
    id: string;
    orderNumber: string;
    dueAt: string | null;
    plannedQuantity: number;
    requiredConsumptionQty: number;
}

interface ProcurementPlanItem {
    materialId: string;
    materialName: string;
    locationId: string;
    selfProduced: boolean;
    requiredConsumptionQty: number;
    consumptionUnit: string;
    toPurchaseQty: number | null;
    purchaseUnitAmount: number;
    purchaseUnit: string;
    toPurchaseUnitsCeil: number | null;
    unitPrice: number;
    VAT: number;
    estimatedCost: number | null;
    sourceOrders: ProcurementSourceOrder[];
}

interface ProcurementWarning {
    code: string;
    message: string;
    orderId: string | null;
    orderNumber: string | null;
    productId: string | null;
}

const gramsPerUnit: Record<string, number> = {
    g: 1,
    gram: 1,
    grams: 1,
    гр: 1,
    грамм: 1,
    кг: 1000,
    kg: 1000,
    kilogram: 1000,
    kilograms: 1000,
    мг: 0.001,
    mg: 0.001,
    milligram: 0.001,
    milligrams: 0.001,
};

function convertWeight(value: number, fromUnit: string, toUnit: string) {
    const normalizedFromUnit = fromUnit.trim().toLowerCase();
    const normalizedToUnit = toUnit.trim().toLowerCase();
    if (normalizedFromUnit === normalizedToUnit) return value;
    const fromFactor = gramsPerUnit[normalizedFromUnit];
    const toFactor = gramsPerUnit[normalizedToUnit];
    if (!fromFactor || !toFactor) return null;
    return (value * fromFactor) / toFactor;
}

function parseDateBound(value: string, endOfDay: boolean): Date {
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
    const parsed = new Date(
        dateOnly
            ? `${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}`
            : value
    );
    if (Number.isNaN(parsed.getTime())) {
        throw new Error(`Invalid due date filter '${value}'`);
    }
    return parsed;
}

function parseDefaultProcessMaps(
    value: Prisma.JsonValue | null | undefined
): Record<string, string> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(
        Object.entries(value)
            .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
            .map(([key, processMapId]) => [key, processMapId.trim()])
            .filter(([, processMapId]) => processMapId.length > 0)
    );
}

function displayProductName(value: Prisma.JsonValue): string {
    if (typeof value === 'string') return value;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        const defaultName = value.default;
        if (typeof defaultName === 'string') return defaultName;
    }
    return 'Unnamed product';
}

function mapOutputFactor(processMap: LoadedProcessMap): number | null {
    if (
        !Number.isFinite(processMap.outcome) ||
        processMap.outcome <= 0 ||
        !Number.isFinite(processMap.rateOfLoss) ||
        processMap.rateOfLoss < 0 ||
        processMap.rateOfLoss >= 100
    ) {
        return null;
    }
    return 1 / (processMap.outcome * (1 - processMap.rateOfLoss / 100));
}

export class ProcurementService {
    static async getProcurementPlan(
        ctx: GraphQLContext,
        filter: ProcurementFilter
    ) {
        await authorize(ctx, [Role.MANAGER, Role.ADMIN, Role.SUPERVISOR]);
        if (!ctx.locationId || !ctx.companyId) {
            throw new Error('Location and company are required');
        }

        const locationId = filter.locationId || ctx.locationId;
        if (locationId !== ctx.locationId) {
            throw new Error('Cannot view a procurement plan for another location');
        }

        const dueAt: Prisma.DateTimeFilter = {};
        if (filter.dueFrom) {
            dueAt.gte = parseDateBound(filter.dueFrom, false);
        }
        if (filter.dueTo) {
            dueAt.lte = parseDateBound(filter.dueTo, true);
        }
        if (dueAt.gte && dueAt.lte && dueAt.gte > dueAt.lte) {
            throw new Error('dueFrom must be before or equal to dueTo');
        }

        const orders = await prisma.productionOrder.findMany({
            where: {
                status: ProductionOrderStatus.PLANNED,
                locationId,
                product: { companyId: ctx.companyId },
                ...(filter.dueFrom || filter.dueTo ? { dueAt } : {}),
            },
            include: {
                product: { select: { id: true, name: true } },
                variant: { select: { id: true, weight: true, weightUnit: true } },
            },
            orderBy: [{ dueAt: 'asc' }, { orderNumber: 'asc' }],
        });

        const defaultMapIds = parseDefaultProcessMaps(
            (
                await prisma.costSettings.findUnique({
                    where: { id: 'singleton' },
                    select: { productMainProcessMaps: true },
                })
            )?.productMainProcessMaps
        );
        const productIds = [...new Set(orders.map((order) => order.productId))];
        const orderMaps = productIds.length
            ? await prisma.processMap.findMany({
                  where: { variant: { productId: { in: productIds } } },
                  include: processMapInclude,
              })
            : [];
        const mapsByProduct = new Map<string, LoadedProcessMap[]>();
        for (const processMap of orderMaps) {
            const productId = processMap.variant?.productId;
            if (!productId) continue;
            const maps = mapsByProduct.get(productId) ?? [];
            maps.push(processMap);
            mapsByProduct.set(productId, maps);
        }

        const childVariantsCache = new Map<
            string,
            VariantWithProcessMaps[]
        >();
        const loadChildVariants = async (productId: string) => {
            const cached = childVariantsCache.get(productId);
            if (cached) return cached;
            const variants = await prisma.productVariant.findMany({
                where: { productId, blocked: false },
                include: { processMaps: { include: processMapInclude } },
                orderBy: { id: 'asc' },
            });
            childVariantsCache.set(productId, variants);
            return variants;
        };

        const itemsByKey = new Map<
            string,
            {
                material: NonNullable<LoadedProcessMap['ingredients'][number]['material']>;
                requiredConsumptionQty: number;
                sourceOrders: Map<string, ProcurementSourceOrder>;
            }
        >();
        const warnings: ProcurementWarning[] = [];
        const warningKeys = new Set<string>();
        const addWarning = (
            code: string,
            message: string,
            order?: (typeof orders)[number],
            productId?: string
        ) => {
            const key = `${code}:${order?.id ?? ''}:${productId ?? ''}:${message}`;
            if (warningKeys.has(key)) return;
            warningKeys.add(key);
            warnings.push({
                code,
                message,
                orderId: order?.id ?? null,
                orderNumber: order?.orderNumber ?? null,
                productId: productId ?? order?.productId ?? null,
            });
        };
        addWarning(
            'MATERIAL_STOCK_NOT_TRACKED',
            'Material stock balances are not tracked; quantities show gross demand, not net shortages.'
        );

        const selectDefaultMap = (
            productId: string,
            variantId: string,
            processMaps: LoadedProcessMap[]
        ) => {
            const selectedId =
                defaultMapIds[variantId] ?? defaultMapIds[productId];
            const selected = selectedId
                ? processMaps.find(
                      (processMap) =>
                          processMap.id === selectedId &&
                          processMap.variantId === variantId &&
                          processMap.variant?.productId === productId
                  )
                : undefined;
            return selected ?? (processMaps.length === 1 ? processMaps[0] : null);
        };

        const addMaterialRequirement = (
            material: NonNullable<LoadedProcessMap['ingredients'][number]['material']>,
            rawConsumptionQty: number,
            order: (typeof orders)[number]
        ) => {
            if (material.companyId !== ctx.companyId) {
                addWarning(
                    'MATERIAL_COMPANY_MISMATCH',
                    `Material '${material.name}' does not belong to this company.`,
                    order
                );
                return;
            }
            if (
                !Number.isFinite(material.rateOfLoss) ||
                material.rateOfLoss < 0 ||
                material.rateOfLoss >= 100
            ) {
                addWarning(
                    'INVALID_MATERIAL_LOSS',
                    `Material '${material.name}' has an invalid rate of loss.`,
                    order
                );
                return;
            }
            const requiredConsumptionQty =
                rawConsumptionQty / (1 - material.rateOfLoss / 100);
            const key = `${locationId}:${material.id}`;
            const entry = itemsByKey.get(key) ?? {
                material,
                requiredConsumptionQty: 0,
                sourceOrders: new Map<string, ProcurementSourceOrder>(),
            };
            entry.requiredConsumptionQty += requiredConsumptionQty;
            const source = entry.sourceOrders.get(order.id) ?? {
                id: order.id,
                orderNumber: order.orderNumber,
                dueAt: order.dueAt?.toISOString() ?? null,
                plannedQuantity: order.plannedQuantity,
                requiredConsumptionQty: 0,
            };
            source.requiredConsumptionQty += requiredConsumptionQty;
            entry.sourceOrders.set(order.id, source);
            itemsByKey.set(key, entry);
        };

        const expandProcessMap = async (
            processMap: LoadedProcessMap,
            requestedOutput: number,
            order: (typeof orders)[number],
            visitedIds: Set<string>
        ): Promise<void> => {
            const outputFactor = mapOutputFactor(processMap);
            if (outputFactor === null) {
                addWarning(
                    'INVALID_PROCESS_MAP_YIELD',
                    `Process map '${processMap.name}' has invalid outcome, dose or rate of loss.`,
                    order,
                    processMap.variant?.productId
                );
                return;
            }
            const scale = requestedOutput * outputFactor;
            for (const ingredient of processMap.ingredients) {
                if (!Number.isFinite(ingredient.amount) || ingredient.amount <= 0) {
                    addWarning(
                        'INVALID_INGREDIENT_AMOUNT',
                        `Process map '${processMap.name}' has an invalid ingredient amount.`,
                        order,
                        processMap.variant?.productId
                    );
                    continue;
                }
                const scaledAmount = ingredient.amount * scale;
                if (ingredient.materialId) {
                    if (!ingredient.material) {
                        addWarning(
                            'MISSING_MATERIAL',
                            `Ingredient '${ingredient.id}' references a missing material.`,
                            order
                        );
                        continue;
                    }
                    addMaterialRequirement(ingredient.material, scaledAmount, order);
                    continue;
                }
                if (!ingredient.productId) {
                    addWarning(
                        'INGREDIENT_WITHOUT_TARGET',
                        `Ingredient '${ingredient.id}' does not reference a material or product.`,
                        order,
                        processMap.variant?.productId
                    );
                    continue;
                }
                if (filter.expandSubProducts === false) {
                    addWarning(
                        'SUBPRODUCT_NOT_EXPANDED',
                        `Semi-finished product '${displayProductName(ingredient.product?.name ?? {})}' was not expanded.`,
                        order,
                        ingredient.productId
                    );
                    continue;
                }
                if (visitedIds.has(ingredient.productId)) {
                    addWarning(
                        'PROCESS_MAP_CYCLE',
                        `A process map cycle was detected for product '${ingredient.productId}'.`,
                        order,
                        ingredient.productId
                    );
                    continue;
                }
                const childProduct = ingredient.product;
                if (!childProduct || childProduct.companyId !== ctx.companyId) {
                    addWarning(
                        'MISSING_OR_FOREIGN_SUBPRODUCT',
                        `Semi-finished product '${ingredient.productId}' is missing or belongs to another company.`,
                        order,
                        ingredient.productId
                    );
                    continue;
                }
                const childVariants = await loadChildVariants(ingredient.productId);
                if (childVariants.length !== 1) {
                    addWarning(
                        childVariants.length === 0
                            ? 'SUBPRODUCT_WITHOUT_VARIANT'
                            : 'AMBIGUOUS_SUBPRODUCT_VARIANT',
                        childVariants.length === 0
                            ? `Semi-finished product '${displayProductName(childProduct.name)}' has no active variant.`
                            : `Semi-finished product '${displayProductName(childProduct.name)}' has multiple active variants; choose one explicitly.`,
                        order,
                        ingredient.productId
                    );
                    continue;
                }
                const childVariant = childVariants[0];
                const childMaps = childVariant.processMaps;
                const childMap = selectDefaultMap(
                    ingredient.productId,
                    childVariant.id,
                    childMaps
                );
                if (!childMap) {
                    addWarning(
                        'SUBPRODUCT_WITHOUT_PROCESS_MAP',
                        `No default process map is available for semi-finished product '${displayProductName(childProduct.name)}'.`,
                        order,
                        ingredient.productId
                    );
                    continue;
                }
                const requestedChildOutput = convertWeight(
                    scaledAmount,
                    childVariant.weightUnit,
                    childMap.outcomeUnit
                );
                if (requestedChildOutput === null) {
                    addWarning(
                        'UNSUPPORTED_SUBPRODUCT_UNIT',
                        `Cannot convert ingredient unit '${childVariant.weightUnit}' to process map unit '${childMap.outcomeUnit}' for '${displayProductName(childProduct.name)}'.`,
                        order,
                        ingredient.productId
                    );
                    continue;
                }
                const nextVisitedIds = new Set(visitedIds);
                nextVisitedIds.add(ingredient.productId);
                await expandProcessMap(
                    childMap,
                    requestedChildOutput,
                    order,
                    nextVisitedIds
                );
            }
        };

        for (const order of orders) {
            if (order.plannedQuantity <= 0) continue;
            const productMaps = mapsByProduct.get(order.productId) ?? [];
            const candidates = order.variantId
                ? productMaps.filter(
                      (processMap) => processMap.variantId === order.variantId
                  )
                : productMaps;
            let selectedMap: LoadedProcessMap | null = null;
            if (order.processMapName?.trim()) {
                const matches = candidates.filter(
                    (processMap) =>
                        processMap.name === order.processMapName!.trim()
                );
                if (matches.length === 1) selectedMap = matches[0];
                else {
                    addWarning(
                        matches.length === 0
                            ? 'ORDER_PROCESS_MAP_NOT_FOUND'
                            : 'AMBIGUOUS_ORDER_PROCESS_MAP',
                        matches.length === 0
                            ? `Process map '${order.processMapName}' was not found for order ${order.orderNumber}.`
                            : `Process map name '${order.processMapName}' is ambiguous for order ${order.orderNumber}.`,
                        order
                    );
                }
            } else if (order.variantId) {
                selectedMap = selectDefaultMap(
                    order.productId,
                    order.variantId,
                    candidates
                );
            } else if (candidates.length === 1) {
                selectedMap = candidates[0];
            }

            if (!selectedMap) {
                if (!order.processMapName?.trim()) {
                    addWarning(
                        'ORDER_WITHOUT_PROCESS_MAP',
                        `No default or unique process map was found for order ${order.orderNumber}.`,
                        order
                    );
                }
                continue;
            }
            if (!Number.isFinite(selectedMap.dose) || selectedMap.dose <= 0) {
                addWarning(
                    'INVALID_PROCESS_MAP_DOSE',
                    `Process map '${selectedMap.name}' has an invalid dose.`,
                    order,
                    order.productId
                );
                continue;
            }
            await expandProcessMap(
                selectedMap,
                order.plannedQuantity * selectedMap.dose,
                order,
                new Set([order.productId])
            );
        }

        const items: ProcurementPlanItem[] = [...itemsByKey.values()]
            .map(({ material, requiredConsumptionQty, sourceOrders }) => {
                const conversionFactor =
                    material.purchaseUnitAmount * material.ratio;
                const canConvert =
                    Number.isFinite(conversionFactor) && conversionFactor > 0;
                const toPurchaseQty = canConvert
                    ? requiredConsumptionQty / conversionFactor
                    : null;
                const toPurchaseUnitsCeil =
                    toPurchaseQty === null
                        ? null
                        : Math.ceil(toPurchaseQty);
                const estimatedCost =
                    toPurchaseUnitsCeil === null ||
                    !Number.isFinite(material.Price) ||
                    material.Price < 0
                        ? null
                        : toPurchaseUnitsCeil * material.Price;
                if (!canConvert) {
                    addWarning(
                        'INVALID_PURCHASE_CONVERSION',
                        `Material '${material.name}' needs a positive purchaseUnitAmount and ratio.`
                    );
                }
                if (estimatedCost === null) {
                    addWarning(
                        'INVALID_MATERIAL_PRICE',
                        `Material '${material.name}' has no valid purchase price.`
                    );
                }
                return {
                    materialId: material.id,
                    materialName: material.name,
                    locationId,
                    selfProduced: material.selfProduced,
                    requiredConsumptionQty,
                    consumptionUnit: material.consumptionUnit,
                    toPurchaseQty,
                    purchaseUnitAmount: material.purchaseUnitAmount,
                    purchaseUnit: material.purchaseUnit,
                    toPurchaseUnitsCeil,
                    unitPrice: material.Price,
                    VAT: material.VAT,
                    estimatedCost,
                    sourceOrders: [...sourceOrders.values()].sort((a, b) =>
                        a.orderNumber.localeCompare(b.orderNumber)
                    ),
                };
            })
            .sort((a, b) => a.materialName.localeCompare(b.materialName));

        const totalEstimatedCost = items.every(
            (item) => item.estimatedCost !== null
        )
            ? items.reduce((total, item) => total + (item.estimatedCost ?? 0), 0)
            : null;

        return {
            items,
            totalEstimatedCost,
            warnings,
        };
    }
}
