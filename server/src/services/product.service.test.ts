/// <reference types="vitest/globals" />
import type { GraphQLContext } from '../index.js';
import type { UpdateProductInput } from '@df/types/product';
import { ProductService } from './product.service.js';

const mocks = vi.hoisted(() => ({
    authorize: vi.fn(),
    transaction: vi.fn(),
    productUpdate: vi.fn(),
    productFindFirst: vi.fn(),
    variantFindMany: vi.fn(),
    variantUpdateMany: vi.fn(),
    variantUpdate: vi.fn(),
    variantCreate: vi.fn(),
}));

vi.mock('../lib/prisma', () => ({
    prisma: {
        $transaction: mocks.transaction,
        product: {
            update: mocks.productUpdate,
            findFirst: mocks.productFindFirst,
        },
    },
}));
vi.mock('../utils/auth', () => ({ authorize: mocks.authorize }));

describe('ProductService.update variants', () => {
    const tx = {
        product: { update: mocks.productUpdate },
        productVariant: {
            findMany: mocks.variantFindMany,
            updateMany: mocks.variantUpdateMany,
            update: mocks.variantUpdate,
            create: mocks.variantCreate,
        },
    };

    beforeEach(() => {
        vi.clearAllMocks();
        mocks.authorize.mockResolvedValue(undefined);
        mocks.productUpdate.mockResolvedValue({ id: 'product-1' });
        mocks.productFindFirst.mockResolvedValue({ id: 'product-1' });
        mocks.variantFindMany.mockResolvedValue([
            { id: 'variant-kept' },
            { id: 'variant-blocked' },
        ]);
        mocks.transaction.mockImplementation(
            async (callback: (client: typeof tx) => Promise<unknown>) =>
                callback(tx)
        );
    });

    it('updates supplied variants, creates only new variants, and blocks omitted variants', async () => {
        const input = {
            id: 'product-1',
            isPublic: true,
            variants: [
                {
                    id: 'variant-kept',
                    label: { default: 'Large', ts: {} },
                    isWeightBased: false,
                    weight: 1,
                    weightUnit: 'g',
                    locationPrices: [
                        { locationId: 'location-1', individualPrice: 10 },
                    ],
                },
                {
                    label: { default: 'Small', ts: {} },
                    isWeightBased: false,
                    weight: 1,
                    weightUnit: 'g',
                    locationPrices: [],
                },
            ],
        } as UpdateProductInput;

        await ProductService.update('product-1', input, {} as GraphQLContext);

        expect(mocks.variantFindMany).toHaveBeenCalledWith({
            where: { productId: 'product-1' },
            select: { id: true },
        });
        expect(mocks.variantUpdateMany).toHaveBeenCalledWith({
            where: { productId: 'product-1', id: { notIn: ['variant-kept'] } },
            data: { blocked: true },
        });
        expect(mocks.variantUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'variant-kept' },
                data: expect.objectContaining({
                    blocked: false,
                    locationPrices: expect.objectContaining({
                        deleteMany: {},
                        create: expect.any(Array),
                    }),
                }),
            })
        );
        expect(mocks.variantCreate).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    productId: 'product-1',
                    label: { default: 'Small', ts: {} },
                    blocked: false,
                }),
            })
        );
        expect(tx.productVariant).not.toHaveProperty('deleteMany');
    });

    it('rejects variant IDs that do not belong to the product', async () => {
        await expect(
            ProductService.update(
                'product-1',
                {
                    id: 'product-1',
                    isPublic: true,
                    variants: [
                        {
                            id: 'foreign-variant',
                            label: { default: 'Large', ts: {} },
                            isWeightBased: false,
                            weight: 1,
                            weightUnit: 'g',
                            locationPrices: [],
                        },
                    ],
                } as UpdateProductInput,
                {} as GraphQLContext
            )
        ).rejects.toThrow('Product variant does not belong to this product');
        expect(mocks.variantUpdateMany).not.toHaveBeenCalled();
    });
});
