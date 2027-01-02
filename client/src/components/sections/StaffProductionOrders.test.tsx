/// <reference types="vitest/globals" />
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import StaffProductionOrders from './StaffProductionOrders';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('StaffProductionOrders', () => {
  it('only offers maps for the selected variant and submits the selected map id', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test');
    const requests: { query: string; variables?: Record<string, unknown> }[] =
      [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const request = JSON.parse(String(init?.body)) as {
          query: string;
          variables?: Record<string, unknown>;
        };
        requests.push(request);
        const data = request.query.includes('processMaps(productId: $productId)')
          ? {
              processMaps: [
                { id: 'map-1', name: 'Small recipe', variantId: 'variant-1' },
                { id: 'map-2', name: 'Large recipe', variantId: 'variant-2' },
              ],
            }
          : request.query.includes('createProductionOrder(input:')
            ? { createProductionOrder: { id: 'order-1' } }
            : {
                productionOrders: [],
                products: [
                  {
                    id: 'product-1',
                    name: { default: 'Cake', ts: {} },
                    variants: [
                      {
                        id: 'variant-1',
                        label: { default: 'Small', ts: {} },
                        weight: 100,
                        weightUnit: 'g',
                      },
                      {
                        id: 'variant-2',
                        label: { default: 'Large', ts: {} },
                        weight: 500,
                        weightUnit: 'g',
                      },
                    ],
                  },
                ],
              };

        return { json: async () => ({ data }) } as Response;
      })
    );

    render(<StaffProductionOrders />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create order' }));
    fireEvent.change(screen.getByLabelText('Product'), {
      target: { value: 'product-1' },
    });
    await waitFor(() => {
      expect(
        requests.some((request) =>
          request.query.includes('processMaps(productId: $productId)')
        )
      ).toBe(true);
    });
    fireEvent.change(screen.getByLabelText('Variant'), {
      target: { value: 'variant-1' },
    });

    await screen.findByRole('option', { name: 'Small recipe' });
    const processMapSelect = screen.getByLabelText('Process map');
    expect(screen.getByRole('option', { name: 'Small recipe' })).toBeVisible();
    expect(
      screen.queryByRole('option', { name: 'Large recipe' })
    ).not.toBeInTheDocument();

    fireEvent.change(processMapSelect, { target: { value: 'map-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      const createRequest = requests.find((request) =>
        request.query.includes('createProductionOrder(input:')
      );
      expect(createRequest?.variables?.input).toMatchObject({
        productId: 'product-1',
        variantId: 'variant-1',
        processMapId: 'map-1',
      });
    });
  });
});
