/// <reference types="vitest/globals" />
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Conversation from './Conversation';

describe('Conversation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates a product conversation on the first sent message', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      json: async () => ({
        data: {
          startConversation: {
            id: 'conversation-1',
            locationId: 'location-1',
            productId: 'product-1',
            subject: 'Question about Tiramisu',
            status: 'OPEN',
            lastMessageAt: '2026-11-18T12:00:00.000Z',
            createdAt: '2026-11-18T12:00:00.000Z',
            updatedAt: '2026-11-18T12:00:00.000Z',
            customer: {
              id: 'user-1',
              name: 'Customer',
              fullName: 'Customer One',
            },
            messages: [
              {
                id: 'message-1',
                conversationId: 'conversation-1',
                body: 'Is this available today?',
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
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <Conversation
        user={{
          id: 'user-1',
          name: 'Customer',
          fullName: 'Customer One',
          entityType: 'INDIVIDUAL',
          email: 'customer@example.com',
        }}
        currentLocation="location-1"
        productId="product-1"
        initialSubject="Question about Tiramisu"
        mode="modal"
      />
    );

    fireEvent.change(screen.getByLabelText('Subject'), {
      target: { value: 'Question about Tiramisu' },
    });
    fireEvent.change(screen.getByPlaceholderText('Write a message...'), {
      target: { value: 'Is this available today?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    expect(await screen.findByText('Is this available today?')).toBeVisible();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const request = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(request.query).toContain('startConversation');
    expect(request.variables.input).toMatchObject({
      locationId: 'location-1',
      productId: 'product-1',
      subject: 'Question about Tiramisu',
      message: 'Is this available today?',
    });
  });
});
