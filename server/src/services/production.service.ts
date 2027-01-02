import {
    MovementType,
    Prisma,
    ProductionOrderStatus,
    Role,
} from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { authorize } from '../utils/auth.js';
import type { GraphQLContext } from '../index.js';
import type {
    CreateProductionOrderInput,
    UpdateProductionOrderInput,
    UpsertReorderPointInput,
} from '@df/types/production';
import { ProductionOrderStatus as SharedProductionOrderStatus } from '@df/types/production';

export class ProductionService {
    static async plannedSalesQuantity(
        productId: string,
        variantLabel: string,
        locationId: string,
        variantId?: string | null
    ): Promise<number> {
        const from = new Date();
        from.setDate(from.getDate() - 7);
        const result = await prisma.movement.aggregate({
            where: {
                type: MovementType.SALE,
                productId,
                ...(variantId
                    ? {
                          OR: [
                              { variantId },
                              { variantId: null, variantLabel },
                          ],
                      }
                    : { variantLabel }),
                locationId,
                createdAt: { gte: from },
            },
            _sum: { quantity: true },
        });
        return result._sum.quantity ?? 0;
    }

    private static async nextOrderNumber() {
        for (let attempt = 0; attempt < 100; attempt++) {
            const count = await prisma.productionOrder.count();
            const orderNumber = `PO-${String(count + 1 + attempt).padStart(4, '0')}`;
            const exists = await prisma.productionOrder.findUnique({
                where: { orderNumber },
            });
            if (!exists) return orderNumber;
        }
        throw new Error('Unable to generate production order number');
    }

    static async getOrders(
        ctx: GraphQLContext,
        status?: ProductionOrderStatus,
        fromDate?: string,
        toDate?: string
    ) {
        await authorize(ctx, [Role.EMPLOYEE, Role.MANAGER, Role.SUPERVISOR]);
        if (!ctx.locationId) throw new Error('Location is required');

        const createdAt: Prisma.DateTimeFilter = {};
        if (fromDate) createdAt.gte = new Date(`${fromDate}T00:00:00.000`);
        if (toDate) createdAt.lte = new Date(`${toDate}T23:59:59.999`);
        if (createdAt.gte && createdAt.lte && createdAt.gte > createdAt.lte) {
            throw new Error('fromDate must be before or equal to toDate');
        }

        return prisma.productionOrder.findMany({
            where: {
                OR: [
                    { locationId: ctx.locationId },
                    { destinationLocationId: ctx.locationId },
                ],
                ...(status ? { status } : {}),
                ...(fromDate || toDate ? { createdAt } : {}),
            },
            include: {
                product: true,
                location: true,
                destinationLocation: true,
            },
            orderBy: [{ dueAt: 'asc' }, { createdAt: 'desc' }],
        });
    }

    static async create(
        ctx: GraphQLContext,
        input: CreateProductionOrderInput
    ) {
        await authorize(ctx, [Role.EMPLOYEE, Role.MANAGER, Role.SUPERVISOR]);
        if (!ctx.locationId) throw new Error('Location is required');
        if (!input.variantLabel.trim())
            throw new Error('Variant label is required');

        const destinationLocationId =
            input.destinationLocationId || ctx.locationId;
        const salesLocationId = destinationLocationId;
        const plannedQuantity =
            input.plannedQuantity != null
                ? input.plannedQuantity
                : await this.plannedSalesQuantity(
                      input.productId,
                      input.variantLabel,
                      salesLocationId,
                      input.variantId
                  );
        if (input.variantId) {
            const variant = await prisma.productVariant.findFirst({
                where: {
                    id: input.variantId,
                    productId: input.productId,
                    blocked: false,
                },
                select: { id: true },
            });
            if (!variant) throw new Error('Product variant not found');
        }
        if (!Number.isFinite(plannedQuantity) || plannedQuantity < 0) {
            throw new Error('Planned quantity must be a non-negative number');
        }

        const costSettings = await prisma.costSettings.findUnique({
            where: { id: 'singleton' },
        });
        const mainProcessMapIds =
            (costSettings?.productMainProcessMaps as unknown as Record<
                string,
                string
            > | null) ?? {};
        let selectedProcessMap = null;
        if (input.processMapId) {
            selectedProcessMap = await prisma.processMap.findFirst({
                where: {
                    id: input.processMapId,
                    variantId: input.variantId,
                    variant: { productId: input.productId },
                },
            });
            if (!selectedProcessMap) {
                throw new Error('Process map does not belong to this variant');
            }
        } else if (input.processMapName?.trim()) {
            if (!input.variantId) {
                throw new Error('Variant is required to select a process map');
            }
            selectedProcessMap = await prisma.processMap.findFirst({
                where: {
                    name: input.processMapName.trim(),
                    variantId: input.variantId,
                    variant: { productId: input.productId },
                },
            });
            if (!selectedProcessMap) {
                throw new Error('Process map does not belong to this variant');
            }
        } else if (input.variantId) {
            const defaultProcessMapId =
                mainProcessMapIds[input.variantId] ??
                mainProcessMapIds[input.productId];
            selectedProcessMap = defaultProcessMapId
                ? await prisma.processMap.findFirst({
                      where: {
                          id: defaultProcessMapId,
                          variantId: input.variantId,
                          variant: { productId: input.productId },
                      },
                  })
                : null;
        }
        let dueAt = input.dueAt ? new Date(input.dueAt) : null;
        if (!dueAt) {
            const reorder = await prisma.reorderPoint.findFirst({
                where: {
                    locationId: destinationLocationId,
                    productId: input.productId,
                    ...(input.variantId
                        ? { variantId: input.variantId }
                        : { variantLabel: input.variantLabel }),
                    isActive: true,
                },
            });
            if (reorder?.leadTimeHours != null) {
                dueAt = new Date(
                    Date.now() + reorder.leadTimeHours * 60 * 60 * 1000
                );
            }
        }

        return prisma.productionOrder.create({
            data: {
                orderNumber: await this.nextOrderNumber(),
                status: ProductionOrderStatus.PLANNED,
                productId: input.productId,
                variantId: input.variantId ?? null,
                variantLabel: input.variantLabel.trim(),
                plannedQuantity,
                locationId: ctx.locationId,
                destinationLocationId,
                processMapName:
                    selectedProcessMap?.name || null,
                notes: input.notes?.trim() || null,
                dueAt,
            },
            include: {
                product: true,
                location: true,
                destinationLocation: true,
            },
        });
    }

    static async update(
        ctx: GraphQLContext,
        id: string,
        input: UpdateProductionOrderInput
    ) {
        await authorize(ctx, [Role.EMPLOYEE, Role.MANAGER, Role.SUPERVISOR]);
        if (!ctx.locationId) throw new Error('Location is required');
        const order = await prisma.productionOrder.findUnique({
            where: { id },
        });
        if (!order) throw new Error('Production order not found');
        if (order.locationId !== ctx.locationId) {
            throw new Error(
                'Only the production location can manage this order'
            );
        }

        if (input.status === SharedProductionOrderStatus.COMPLETED) {
            if (input.actualQuantity == null && order.actualQuantity == null) {
                throw new Error(
                    'Actual quantity is required to complete an order'
                );
            }
        }
        const data: Prisma.ProductionOrderUpdateInput = {};
        if (input.status) data.status = input.status;
        if (input.actualQuantity != null)
            data.actualQuantity = input.actualQuantity;
        if (input.plannedQuantity != null)
            data.plannedQuantity = input.plannedQuantity;
        if (input.destinationLocationId !== undefined) {
            data.destinationLocation = input.destinationLocationId
                ? { connect: { id: input.destinationLocationId } }
                : { disconnect: true };
        }
        if (input.processMapName !== undefined)
            data.processMapName = input.processMapName?.trim() || null;
        if (input.notes !== undefined) data.notes = input.notes?.trim() || null;
        if (input.dueAt !== undefined)
            data.dueAt = input.dueAt ? new Date(input.dueAt) : null;

        return prisma.productionOrder.update({
            where: { id },
            data,
            include: {
                product: true,
                location: true,
                destinationLocation: true,
            },
        });
    }

    static async complete(
        ctx: GraphQLContext,
        id: string,
        actualQuantity: number
    ) {
        if (!Number.isFinite(actualQuantity) || actualQuantity < 0) {
            throw new Error('Actual quantity must be a non-negative number');
        }
        return this.update(ctx, id, {
            status: SharedProductionOrderStatus.COMPLETED,
            actualQuantity,
        }).then(async (order) => {
            await prisma.productionOrder.update({
                where: { id: order.id },
                data: {
                    readyAt: new Date(),
                    status: ProductionOrderStatus.COMPLETED,
                    actualQuantity,
                },
            });
            return prisma.productionOrder.findUnique({
                where: { id: order.id },
                include: {
                    product: true,
                    location: true,
                    destinationLocation: true,
                },
            });
        });
    }

    static async getReorderPoints(
        ctx: GraphQLContext,
        locationId?: string,
        productId?: string
    ) {
        await authorize(ctx, [Role.MANAGER, Role.ADMIN, Role.SUPERVISOR]);
        if (!ctx.locationId && !ctx.companyId)
            throw new Error('Location or company is required');
        return prisma.reorderPoint.findMany({
            where: {
                ...(locationId
                    ? { locationId }
                    : ctx.locationId
                      ? { locationId: ctx.locationId }
                      : {}),
                ...(productId ? { productId } : {}),
            },
            include: { product: true, location: true },
            orderBy: [
                { locationId: 'asc' },
                { productId: 'asc' },
                { variantLabel: 'asc' },
            ],
        });
    }

    static async upsertReorderPoint(
        ctx: GraphQLContext,
        input: UpsertReorderPointInput
    ) {
        await authorize(ctx, [Role.MANAGER, Role.ADMIN, Role.SUPERVISOR]);
        if (!ctx.locationId) throw new Error('Location is required');
        if (!Number.isFinite(input.minQuantity) || input.minQuantity < 0) {
            throw new Error('Minimum quantity must be a non-negative number');
        }
        if (input.variantId) {
            const variant = await prisma.productVariant.findFirst({
                where: {
                    id: input.variantId,
                    productId: input.productId,
                    blocked: false,
                },
                select: { id: true },
            });
            if (!variant) throw new Error('Product variant not found');
        }
        const locationId = ctx.locationId;
        const data = {
            locationId,
            productId: input.productId,
            variantId: input.variantId ?? null,
            variantLabel: input.variantLabel.trim(),
            minQuantity: input.minQuantity,
            targetQuantity: input.targetQuantity ?? undefined,
            minOrderQuantity: input.minOrderQuantity ?? undefined,
            leadTimeHours: input.leadTimeHours ?? undefined,
            isActive: input.isActive ?? true,
        };
        const pointId = input.id?.trim();
        const point = pointId
            ? await (async () => {
                  const existing = await prisma.reorderPoint.findUnique({
                      where: { id: pointId },
                  });
                  if (!existing) throw new Error('Reorder point not found');
                  if (existing.locationId !== locationId)
                      throw new Error('Cannot update another location rule');
                  return prisma.reorderPoint.update({
                      where: { id: pointId },
                      data,
                      include: { product: true, location: true },
                  });
              })()
            : await prisma.reorderPoint.upsert({
                  where: {
                      locationId_productId_variantLabel: {
                          locationId,
                          productId: input.productId,
                          variantLabel: input.variantLabel.trim(),
                      },
                  },
                  update: data,
                  create: data,
                  include: { product: true, location: true },
              });
        return point;
    }

    static async deleteReorderPoint(ctx: GraphQLContext, id: string) {
        await authorize(ctx, [Role.MANAGER, Role.ADMIN, Role.SUPERVISOR]);
        const point = await prisma.reorderPoint.findUnique({ where: { id } });
        if (!point) throw new Error('Reorder point not found');
        if (ctx.locationId && point.locationId !== ctx.locationId)
            throw new Error('Cannot delete another location rule');
        await prisma.reorderPoint.delete({ where: { id } });
        return true;
    }

    static async availableQuantity(
        locationId: string,
        productId: string,
        variantLabel: string,
        variantId?: string | null
    ) {
        const stock = await prisma.stockFreeBalance
            ?.findFirst({
                where: {
                    locationId,
                    productId,
                    ...(variantId
                        ? {
                              OR: [
                                  { variantId },
                                  { variantId: null, variantLabel },
                              ],
                          }
                        : { variantLabel }),
                },
            })
            .catch(() => null);
        if (stock) return stock.physical_balance - stock.reserved_balance;

        const movements = await prisma.movement
            .findMany({
                where: {
                    locationId,
                    productId,
                    ...(variantId
                        ? {
                              OR: [
                                  { variantId },
                                  { variantId: null, variantLabel },
                              ],
                          }
                        : { variantLabel }),
                },
                select: { type: true, quantity: true },
            })
            .catch(() => []);
        return movements.reduce((total, movement) => {
            if (
                movement.type === MovementType.PURCHASE ||
                movement.type === MovementType.PRODUCTION ||
                movement.type === MovementType.MOVE_IN ||
                movement.type === MovementType.RETURN
            ) {
                return total + movement.quantity;
            }
            if (
                movement.type === MovementType.SALE ||
                movement.type === MovementType.WRITE_OFF ||
                movement.type === MovementType.MOVE_OUT
            ) {
                return total - movement.quantity;
            }
            return total;
        }, 0);
    }

    static async activeProductionQuantity(
        locationId: string,
        productId: string,
        variantLabel: string,
        variantId?: string | null
    ) {
        const result = await prisma.productionOrder.aggregate({
            where: {
                destinationLocationId: locationId,
                productId,
                ...(variantId
                    ? {
                          OR: [
                              { variantId },
                              { variantId: null, variantLabel },
                          ],
                      }
                    : { variantLabel }),
                status: {
                    in: [
                        ProductionOrderStatus.PLANNED,
                        ProductionOrderStatus.IN_PROGRESS,
                    ],
                },
            },
            _sum: { plannedQuantity: true },
        });
        return result._sum.plannedQuantity ?? 0;
    }

    static async ensureReplenishment(
        locationId: string,
        productId: string,
        variantLabel?: string | null,
        variantId?: string | null
    ): Promise<void> {
        const normalizedVariant = variantLabel?.trim();
        if (!normalizedVariant) return;
        const reorderPointClient = prisma.reorderPoint as
            typeof prisma.reorderPoint | undefined;
        if (!reorderPointClient?.findFirst) return;

        const reorderPoint = await reorderPointClient.findFirst({
            where: {
                locationId,
                productId,
                ...(variantId
                    ? {
                          OR: [
                              { variantId },
                              {
                                  variantId: null,
                                  variantLabel: normalizedVariant,
                              },
                          ],
                      }
                    : { variantLabel: normalizedVariant }),
                isActive: true,
            },
            include: {
                location: true,
                product: true,
            },
        });
        if (!reorderPoint) return;

        const productionLocationId =
            reorderPoint.location.productionSiteLocationId || locationId;

        const availableQuantity = await this.availableQuantity(
            locationId,
            productId,
            normalizedVariant,
            variantId
        );

        const existingOrder = await prisma.productionOrder.findFirst({
            where: {
                destinationLocationId: locationId,
                locationId: productionLocationId,
                productId,
                ...(variantId
                    ? {
                          OR: [
                              { variantId },
                              {
                                  variantId: null,
                                  variantLabel: normalizedVariant,
                              },
                          ],
                      }
                    : { variantLabel: normalizedVariant }),
                status: {
                    in: [
                        ProductionOrderStatus.PLANNED,
                        ProductionOrderStatus.IN_PROGRESS,
                    ],
                },
            },
            orderBy: { createdAt: 'desc' },
        });

        const otherActiveOrders = await prisma.productionOrder.aggregate({
            where: {
                destinationLocationId: locationId,
                locationId: productionLocationId,
                productId,
                ...(variantId
                    ? {
                          OR: [
                              { variantId },
                              {
                                  variantId: null,
                                  variantLabel: normalizedVariant,
                              },
                          ],
                      }
                    : { variantLabel: normalizedVariant }),
                status: {
                    in: [
                        ProductionOrderStatus.PLANNED,
                        ProductionOrderStatus.IN_PROGRESS,
                    ],
                },
                ...(existingOrder ? { id: { not: existingOrder.id } } : {}),
            },
            _sum: { plannedQuantity: true },
        });

        const targetQuantity = Math.max(
            reorderPoint.minQuantity,
            reorderPoint.targetQuantity ?? reorderPoint.minQuantity
        );
        const otherActiveQuantity = otherActiveOrders._sum.plannedQuantity ?? 0;
        const existingActiveQuantity = existingOrder?.plannedQuantity ?? 0;
        let requiredQuantity =
            targetQuantity - availableQuantity - otherActiveQuantity;
        if (
            availableQuantity + otherActiveQuantity + existingActiveQuantity >=
            reorderPoint.minQuantity
        ) {
            return;
        }

        if (
            reorderPoint.minOrderQuantity &&
            reorderPoint.minOrderQuantity > 0
        ) {
            requiredQuantity =
                Math.ceil(requiredQuantity / reorderPoint.minOrderQuantity) *
                reorderPoint.minOrderQuantity;
        }

        if (requiredQuantity <= 0) return;

        if (existingOrder) {
            const dueAt =
                existingOrder.dueAt ||
                (reorderPoint.leadTimeHours != null
                    ? new Date(
                          Date.now() +
                              reorderPoint.leadTimeHours * 60 * 60 * 1000
                      )
                    : null);
            await prisma.productionOrder.update({
                where: { id: existingOrder.id },
                data: {
                    plannedQuantity: requiredQuantity,
                    dueAt,
                },
            });
            return;
        }

        const costSettings = await prisma.costSettings.findUnique({
            where: { id: 'singleton' },
        });
        const mainProcessMapIds =
            (costSettings?.productMainProcessMaps as unknown as Record<
                string,
                string
            > | null) ?? {};
        const processMapId = variantId
            ? mainProcessMapIds[variantId] ?? mainProcessMapIds[productId]
            : null;
        const processMap = processMapId && variantId
            ? await prisma.processMap.findFirst({
                  where: {
                      id: processMapId,
                      variantId,
                      variant: { productId },
                  },
              })
            : null;

        const dueAt =
            reorderPoint.leadTimeHours != null
                ? new Date(
                      Date.now() + reorderPoint.leadTimeHours * 60 * 60 * 1000
                  )
                : null;

        await prisma.productionOrder.create({
            data: {
                orderNumber: await this.nextOrderNumber(),
                status: ProductionOrderStatus.PLANNED,
                productId,
                variantId: variantId ?? null,
                variantLabel: normalizedVariant,
                plannedQuantity: requiredQuantity,
                locationId: productionLocationId,
                destinationLocationId: locationId,
                processMapName: processMap?.name || null,
                dueAt,
            },
        });
    }
}
