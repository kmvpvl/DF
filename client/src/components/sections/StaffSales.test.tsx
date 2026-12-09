/// <reference types="vitest/globals" />
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import StaffSales from './StaffSales';

const product = {
  id: 'product-1',
  name: { default: 'Chocolate cake', ts: {} },
  variants: [
    {
      id: 'variant-1',
      label: { default: 'Slice', ts: {} },
      isWeightBased: false,
      weight: 1,
      weightUnit: 'pcs',
      locationPrices: [
        { locationId: 'location-1', individualPrice: 5, isAvailable: true },
      ],
    },
  ],
  stockBalances: [
    {
      productId: 'product-1',
      variantLabel: 'Slice',
      physical_balance: 8,
      reserved_balance: 3,
    },
  ],
};

describe('StaffSales', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('starts a new cashier order and reserves the product when added', async () => {
    let currentDraft: {
      id: string;
      number: string;
      totalPrice: number;
      paymentMethod: string | null;
      isPaid: boolean;
      createdAt: string;
      products: {
        id: string;
        productId: string;
        quantity: number;
        variantLabel: string;
        price: number;
        product: { id: string; name: { default: string; ts: object } };
      }[];
    } | null = null;
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const request = JSON.parse(String(init.body));
      if (request.query.includes('CashierInventory')) {
        return {
          json: async () => ({
            data: {
              getPublicProductsWithStock: [product],
              cashierDraft: currentDraft,
            },
          }),
        };
      }
      if (request.query.includes('CashierSales')) {
        return { json: async () => ({ data: { cashierSales: [] } }) };
      }
      if (request.query.includes('openCashierSale')) {
        currentDraft = {
          id: 'draft-1',
          number: 'POS-1',
          totalPrice: 0,
          paymentMethod: null,
          isPaid: false,
          createdAt: new Date().toISOString(),
          products: [],
        };
        return {
          json: async () => ({
            data: { openCashierSale: currentDraft },
          }),
        };
      }
      if (request.query.includes('UpdateCashierCart')) {
        expect(request.variables.products).toEqual([
          { productId: 'product-1', quantity: 1, variantLabel: 'Slice' },
        ]);
        currentDraft = {
          id: 'draft-1',
          number: 'POS-1',
          totalPrice: 5,
          paymentMethod: null,
          isPaid: false,
          createdAt: new Date().toISOString(),
          products: [
            {
              id: 'line-1',
              productId: 'product-1',
              quantity: 1,
              variantLabel: 'Slice',
              price: 5,
              product: { id: 'product-1', name: product.name },
            },
          ],
        };
        return {
          json: async () => ({
            data: { updateCashierCart: currentDraft },
          }),
        };
      }
      return { json: async () => ({ data: {} }) };
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <StaffSales
        currentLocation="location-1"
      />
    );

    fireEvent.click(await screen.findByRole('button', { name: 'New sale' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add to sale' }));

    expect(await screen.findByText('Chocolate cake', { selector: 'td' })).toBeVisible();
    expect(fetchMock.mock.calls.some(([, init]) =>
      JSON.parse(String(init.body)).query.includes('UpdateCashierCart')
    )).toBe(true);
    const salesRequest = fetchMock.mock.calls
      .map(([, init]) => JSON.parse(String(init.body)))
      .find((request) => request.query.includes('CashierSales'));
    const today = new Date();
    const expectedToday = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    expect(salesRequest.variables).toMatchObject({
      fromDate: expectedToday,
      toDate: expectedToday,
    });
  });
});
