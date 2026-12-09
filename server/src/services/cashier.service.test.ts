/// <reference types="vitest/globals" />
import type { GraphQLContext } from '../index.js';
import { CashierService } from './cashier.service.js';

const mocks = vi.hoisted(() => ({
    authorize: vi.fn(),
    getEffectivePrice: vi.fn(),
}));

vi.mock('../utils/auth', () => ({
    STAFF_ROLES: ['EMPLOYEE', 'MANAGER', 'ADMIN', 'SUPERVISOR'],
    authorize: mocks.authorize,
}));

vi.mock('./order.service', () => ({
    OrderService: { getEffectivePrice: mocks.getEffectivePrice },
}));

function makeContext(
    transaction: (callback: (tx: Record<string, any>) => Promise<unknown>) => Promise<unknown>
) {
    return {
        userId: 'staff-1',
        locationId: 'location-1',
        prisma: { $transaction: transaction },
    } as unknown as GraphQLContext;
}

describe('CashierService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.authorize.mockResolvedValue(undefined);
        mocks.getEffectivePrice.mockResolvedValue(20);
    });

    it('rejects cart quantities beyond free stock, including existing reservations', async () => {
        const draft = {
            id: 'draft-1',
            products: [
                {
                    productId: 'product-1',
                    variantLabel: 'small',
                    quantity: 2,
                },
            ],
        };
        const tx = {
            order: { findFirst: vi.fn().mockResolvedValue(draft) },
            stockFreeBalance: {
                findMany: vi.fn().mockResolvedValue([
                    {
                        productId: 'product-1',
                        variantLabel: 'small',
                        physical_balance: 10,
                        reserved_balance: 7,
                    },
                ]),
            },
            orderProduct: {
                deleteMany: vi.fn(),
                createMany: vi.fn(),
            },
            $transaction: vi.fn(),
        };
        const ctx = makeContext(async (callback) => callback(tx));

        await expect(
            CashierService.updateCart(ctx, 'draft-1', [
                {
                    productId: 'product-1',
                    variantLabel: 'small',
                    quantity: 6,
                },
            ])
        ).rejects.toThrow('Insufficient available stock');
        expect(tx.orderProduct.createMany).not.toHaveBeenCalled();
    });

    it('opens a POS order without linking a customer account', async () => {
        const order = { id: 'draft-1' };
        const ctx = {
            userId: 'staff-1',
            locationId: 'location-1',
            prisma: {
                order: {
                    findFirst: vi.fn().mockResolvedValue(null),
                    aggregate: vi
                        .fn()
                        .mockResolvedValue({ _max: { numberInt: 4 } }),
                    create: vi.fn().mockResolvedValue(order),
                },
            },
        } as unknown as GraphQLContext;

        await expect(CashierService.openSale(ctx)).resolves.toBe(order);
        expect(ctx.prisma.order.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    customerUserId: null,
                    shippingMethod: 'POS',
                    managerId: 'staff-1',
                    status: 'DRAFT',
                }),
            })
        );
    });

    it('saves valid cart lines immediately, preserving server-calculated prices', async () => {
        const tx = {
            order: {
                findFirst: vi.fn().mockResolvedValue({ id: 'draft-1', products: [] }),
                update: vi.fn(),
                findUniqueOrThrow: vi.fn().mockResolvedValue({ id: 'draft-1' }),
            },
            stockFreeBalance: {
                findMany: vi.fn().mockResolvedValue([
                    {
                        productId: 'product-1',
                        variantLabel: 'small',
                        physical_balance: 5,
                        reserved_balance: 1,
                    },
                ]),
            },
            orderProduct: {
                deleteMany: vi.fn(),
                createMany: vi.fn(),
            },
        };
        const ctx = makeContext(async (callback) => callback(tx));

        await CashierService.updateCart(ctx, 'draft-1', [
            { productId: 'product-1', variantLabel: 'small', quantity: 2 },
        ]);

        expect(tx.orderProduct.createMany).toHaveBeenCalledWith({
            data: [
                expect.objectContaining({
                    productId: 'product-1',
                    quantity: 2,
                    price: 20,
                }),
            ],
        });
        expect(tx.order.update).toHaveBeenCalledWith({
            where: { id: 'draft-1' },
            data: { totalPrice: 20 },
        });
    });

    it('completes a sale with grouped SALE movements in the same transaction', async () => {
        const draft = {
            id: 'draft-1',
            number: 'POS-1',
            products: [
                {
                    productId: 'product-1',
                    variantLabel: 'small',
                    quantity: 2,
                },
            ],
        };
        const tx = {
            order: {
                findFirst: vi.fn().mockResolvedValue(draft),
                updateMany: vi.fn().mockResolvedValue({ count: 1 }),
                findUniqueOrThrow: vi.fn().mockResolvedValue({ id: 'draft-1' }),
            },
            location: {
                findUnique: vi
                    .fn()
                    .mockResolvedValue({ availablePaymentMethods: ['CASH'] }),
            },
            stockFreeBalance: {
                findMany: vi.fn().mockResolvedValue([
                    {
                        productId: 'product-1',
                        variantLabel: 'small',
                        physical_balance: 5,
                        reserved_balance: 3,
                    },
                ]),
            },
            movementGroup: {
                create: vi.fn().mockResolvedValue({ id: 'movement-group-1' }),
            },
            movement: { createMany: vi.fn() },
        };
        const ctx = makeContext(async (callback) => callback(tx));

        await CashierService.completeSale(ctx, 'draft-1', 'CASH');

        expect(tx.movement.createMany).toHaveBeenCalledWith({
            data: [
                expect.objectContaining({
                    type: 'SALE',
                    productId: 'product-1',
                    groupId: 'movement-group-1',
                    quantity: 2,
                }),
            ],
        });
        expect(tx.order.updateMany).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    status: 'COMPLETED',
                    isPaid: true,
                    paymentMethod: 'CASH',
                }),
            })
        );
    });
});
