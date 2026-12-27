/// <reference types="vitest/globals" />
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Customer from './customer';

describe('Customer order deep link', () => {
  const mockFetch = vi.fn();

  beforeEach(() => {
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);
    window.history.replaceState({}, '', '/customer/Orders/order-123');
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
  });

  it('loads and displays order details from the URL object id', async () => {
    mockFetch.mockResolvedValue({
      json: async () => ({
        data: {
          orders: [
            {
              id: 'order-123',
              number: '26-1',
              numberInt: 1,
              status: 'CONFIRMED',
              createdAt: '2026-11-18T12:00:00.000Z',
              totalPrice: 1200,
              locationId: 'location-1',
            },
          ],
          order: {
            id: 'order-123',
            number: '26-1',
            numberInt: 1,
            status: 'CONFIRMED',
            createdAt: '2026-11-18T12:00:00.000Z',
            totalPrice: 1200,
            deliveryAddress: 'Knez Mihailova 1, Belgrade',
            shippingMethod: 'Delivery',
            paymentMethod: 'Cash',
            products: [
              {
                id: 'order-item-1',
                productId: 'product-1',
                quantity: 2,
                price: 1200,
                sortOrder: 0,
                variantLabel: '500g',
                product: {
                  name: 'Tiramisu',
                  variants: [{ label: '500g' }],
                },
              },
            ],
          },
        },
      }),
    });

    render(
      <Customer
        user={{
          id: 'user-1',
          name: 'Customer',
          fullName: 'Customer One',
          entityType: 'INDIVIDUAL',
          email: 'customer@example.com',
        }}
        chapter="Orders"
        objectId="order-123"
        onLoginRequired={vi.fn()}
        onCloseAuth={vi.fn()}
      />
    );

    expect(await screen.findByText('Tiramisu')).toBeVisible();
    expect(screen.getByText('Order #26-1')).toBeVisible();
    expect(screen.getByText('2', { selector: 'strong' })).toBeVisible();
    expect(screen.getByText('Knez Mihailova 1, Belgrade')).toBeVisible();
    expect(mockFetch.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(
      mockFetch.mock.calls.some((call) => {
        const request = JSON.parse(String(call[1].body));
        return request.variables?.orderId === 'order-123';
      })
    ).toBe(true);

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Close order details' })
      );
    });
    expect(window.location.pathname).toBe('/customer/Orders');
    expect(screen.queryByText('Tiramisu')).not.toBeInTheDocument();
    expect(await screen.findByText('Previous orders')).toBeVisible();
    expect(await screen.findByText(/26-1/)).toBeVisible();
  });

  it('lists previous orders and starts a new order conversation', async () => {
    window.history.replaceState({}, '', '/customer/Orders');
    mockFetch.mockResolvedValue({
      json: async () => ({
        data: {
          orders: [
            {
              id: 'order-123',
              number: '26-1',
              status: 'CONFIRMED',
              createdAt: '2026-11-18T12:00:00.000Z',
              updatedAt: '2026-11-18T12:00:00.000Z',
              locationId: 'location-1',
              totalPrice: 1200,
            },
          ],
        },
      }),
    });

    render(
      <Customer
        user={{
          id: 'user-1',
          name: 'Customer',
          fullName: 'Customer One',
          entityType: 'INDIVIDUAL',
          email: 'customer@example.com',
        }}
        chapter="Orders"
        onLoginRequired={vi.fn()}
        onCloseAuth={vi.fn()}
      />
    );

    expect(await screen.findByText('Previous orders')).toBeVisible();
    expect(screen.getByText(/26-1/)).toBeVisible();
    expect(screen.getByText('CONFIRMED')).toBeVisible();

    fireEvent.click(
      screen.getByRole('button', { name: 'Start conversation' })
    );
    expect(await screen.findByDisplayValue('Question about order #26-1')).toBeVisible();
  });

  it('lists customer conversations and opens the selected conversation', async () => {
    window.history.replaceState({}, '', '/customer/Conversations');
    mockFetch
      .mockResolvedValueOnce({
        json: async () => ({
          data: {
            conversations: [
              {
                id: 'conversation-1',
                locationId: 'location-1',
                subject: 'My product question',
                status: 'OPEN',
                lastMessageAt: '2026-11-18T12:00:00.000Z',
                createdAt: '2026-11-18T12:00:00.000Z',
                updatedAt: '2026-11-18T12:00:00.000Z',
                location: { id: 'location-1', name: 'Belgrade' },
                order: null,
                product: null,
                messages: [
                  {
                    id: 'message-1',
                    conversationId: 'conversation-1',
                    body: 'Could you tell me more?',
                    createdAt: '2026-11-18T12:00:00.000Z',
                    sender: {
                      id: 'user-1',
                      name: 'Customer',
                      fullName: 'Customer One',
                    },
                  },
                ],
              },
            ],
          },
        }),
      })
      .mockResolvedValueOnce({
        json: async () => ({
          data: {
            conversation: {
              id: 'conversation-1',
              locationId: 'location-1',
              subject: 'My product question',
              status: 'OPEN',
              lastMessageAt: '2026-11-18T12:00:00.000Z',
              createdAt: '2026-11-18T12:00:00.000Z',
              updatedAt: '2026-11-18T12:00:00.000Z',
              customer: {
                id: 'user-1',
                name: 'Customer',
                fullName: 'Customer One',
              },
              location: { id: 'location-1', name: 'Belgrade' },
              order: null,
              product: null,
              participants: [],
              messages: [
                {
                  id: 'message-1',
                  conversationId: 'conversation-1',
                  body: 'Could you tell me more?',
                  createdAt: '2026-11-18T12:00:00.000Z',
                  sender: {
                    id: 'user-1',
                    name: 'Customer',
                    fullName: 'Customer One',
                  },
                },
              ],
            },
          },
        }),
      })
      .mockResolvedValueOnce({
        json: async () => ({ data: { markConversationRead: true } }),
      });

    render(
      <Customer
        user={{
          id: 'user-1',
          name: 'Customer',
          fullName: 'Customer One',
          entityType: 'INDIVIDUAL',
          email: 'customer@example.com',
        }}
        chapter="Conversations"
        onLoginRequired={vi.fn()}
        onCloseAuth={vi.fn()}
      />
    );

    fireEvent.click(
      await screen.findByRole('button', { name: /My product question/ })
    );

    expect(await screen.findByText('Could you tell me more?')).toBeVisible();
    expect(window.location.pathname).toBe(
      '/customer/Conversations/conversation-1'
    );
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });
});
