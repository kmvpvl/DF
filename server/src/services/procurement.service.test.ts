/// <reference types="vitest/globals" />
import { prisma } from '../lib/prisma.js';
import type { GraphQLContext } from '../index.js';
import { ProcurementService } from './procurement.service.js';

vi.mock('../lib/prisma.js', () => ({
    prisma: {
        productionOrder: { findMany: vi.fn() },
        costSettings: { findUnique: vi.fn() },
        processMap: { findMany: vi.fn() },
        productVariant: { findMany: vi.fn() },
    },
}));

vi.mock('../utils/auth.js', () => ({
    authorize: vi.fn().mockResolvedValue(true),
}));

describe('ProcurementService', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('uses the variant default map and recursively scales semi-finished ingredients', async () => {
        const material = {
            id: 'material-1',
            name: 'Flour',
            companyId: 'company-1',
            selfProduced: false,
            rateOfLoss: 10,
            purchaseUnitAmount: 1000,
            ratio: 1,
            Price: 20,
            VAT: 20,
            purchaseUnit: 'kg',
            consumptionUnit: 'g',
        };
        const rootMap = {
            id: 'root-map',
            name: 'Root recipe',
            variantId: 'root-variant',
            variant: { id: 'root-variant', productId: 'root-product' },
            outcome: 1000,
            dose: 100,
            rateOfLoss: 10,
            ingredients: [
                {
                    id: 'root-flour',
                    amount: 100,
                    materialId: material.id,
                    material,
                    productId: null,
                    product: null,
                },
                {
                    id: 'root-semi',
                    amount: 100,
                    materialId: null,
                    material: null,
                    productId: 'semi-product',
                    product: {
                        id: 'semi-product',
                        name: { default: 'Filling' },
                        companyId: 'company-1',
                    },
                },
            ],
        };
        const childMap = {
            id: 'child-map',
            name: 'Filling recipe',
            variantId: 'semi-variant',
            variant: { id: 'semi-variant', productId: 'semi-product' },
            outcome: 1000,
            dose: 100,
            rateOfLoss: 0,
            outcomeUnit: 'kom.',
            ingredients: [
                {
                    id: 'child-flour',
                    amount: 50,
                    materialId: material.id,
                    material,
                    productId: null,
                    product: null,
                },
            ],
        };

        vi.mocked(prisma.productionOrder.findMany).mockResolvedValue([
            {
                id: 'order-1',
                orderNumber: 'PO-0001',
                locationId: 'location-1',
                productId: 'root-product',
                variantId: 'root-variant',
                plannedQuantity: 10,
                processMapName: null,
                dueAt: new Date('2027-01-03T00:00:00.000Z'),
                product: {
                    id: 'root-product',
                    name: { default: 'Cake' },
                },
                variant: { id: 'root-variant', weight: 100, weightUnit: 'g' },
            },
        ] as never);
        vi.mocked(prisma.costSettings.findUnique).mockResolvedValue({
            productMainProcessMaps: {
                'root-variant': 'root-map',
                'semi-variant': 'child-map',
            },
        } as never);
        vi.mocked(prisma.processMap.findMany).mockResolvedValue([
            rootMap,
        ] as never);
        vi.mocked(prisma.productVariant.findMany).mockResolvedValue([
            {
                id: 'semi-variant',
                productId: 'semi-product',
                blocked: false,
                weight: 1,
                weightUnit: 'kom.',
                processMaps: [childMap],
            },
        ] as never);

        const result = await ProcurementService.getProcurementPlan(
            {
                companyId: 'company-1',
                locationId: 'location-1',
            } as GraphQLContext,
            { expandSubProducts: true }
        );

        expect(result.items).toHaveLength(1);
        expect(result.items[0]).toMatchObject({
            materialId: 'material-1',
            requiredConsumptionQty: 129.62962962962962,
            toPurchaseQty: 0.12962962962962962,
            toPurchaseUnitsCeil: 1,
            estimatedCost: 20,
            sourceOrders: [
                {
                    id: 'order-1',
                    orderNumber: 'PO-0001',
                    requiredConsumptionQty: 129.62962962962962,
                },
            ],
        });
        expect(result.totalEstimatedCost).toBe(20);
        expect(result.warnings.map((warning) => warning.code)).toContain(
            'MATERIAL_STOCK_NOT_TRACKED'
        );
    });
});
