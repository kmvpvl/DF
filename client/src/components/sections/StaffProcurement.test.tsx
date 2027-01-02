/// <reference types="vitest/globals" />
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import StaffProcurement from './StaffProcurement';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('StaffProcurement', () => {
  it('copies the four procurement columns as tab-separated text', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test');
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        json: async () => ({
          data: {
            procurementPlan: {
              totalEstimatedCost: 24,
              warnings: [],
              items: [
                {
                  materialId: 'material-1',
                  materialName: 'Flour',
                  locationId: 'location-1',
                  selfProduced: false,
                  requiredConsumptionQty: 1500,
                  consumptionUnit: 'g',
                  purchaseUnitAmount: 1,
                  purchaseUnit: 'kg',
                  toPurchaseUnitsCeil: 2,
                  unitPrice: 12,
                  VAT: 20,
                  estimatedCost: 24,
                  sourceOrders: [],
                },
              ],
            },
          },
        }),
      })) as typeof fetch
    );

    render(<StaffProcurement currentLocation="location-1" />);
    await screen.findByText('Flour');
    fireEvent.click(screen.getByRole('button', { name: 'Copy table' }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        'Material\tRequired\tPurchase units\tEstimated cost\nFlour\t1,500.00 g\t2 (1 kg)\t24.00 -'
      );
    });
  });
});
