/// <reference types="vitest/globals" />
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import StaffConversations from './StaffConversations';

const staffUser = {
  id: 'staff-1',
  name: 'Staff',
  fullName: 'Staff Member',
  entityType: 'INDIVIDUAL' as const,
  email: 'staff@example.com',
};

const conversation = {
  id: 'conversation-1',
  locationId: 'location-1',
  subject: 'Product question',
  status: 'OPEN',
  lastMessageAt: '2026-11-18T12:00:00.000Z',
  createdAt: '2026-11-18T12:00:00.000Z',
  updatedAt: '2026-11-18T12:00:00.000Z',
  customer: { id: 'customer-1', name: 'Customer', fullName: 'Customer One' },
  location: { id: 'location-1', name: 'Belgrade' },
  order: null,
  product: null,
  participants: [],
  messages: [
    {
      id: 'message-1',
      conversationId: 'conversation-1',
      body: 'Is this available?',
      createdAt: '2026-11-18T12:00:00.000Z',
      sender: {
        id: 'customer-1',
        name: 'Customer',
        fullName: 'Customer One',
      },
    },
  ],
};

describe('StaffConversations', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
  });

  it('loads the staff inbox and opens a conversation from its route', async () => {
    window.history.replaceState({}, '', '/tool/Conversations/conversation-1');
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const request = JSON.parse(String(init.body));
      if (request.query.includes('query Conversation')) {
        return {
          json: async () => ({ data: { conversation } }),
        };
      }
      if (request.query.includes('MarkConversationRead')) {
        return {
          json: async () => ({ data: { markConversationRead: true } }),
        };
      }
      return {
        json: async () => ({
          data: { conversations: [conversation] },
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <StaffConversations
        user={staffUser}
        currentLocation="location-1"
        objectId="conversation-1"
      />
    );

    expect(
      await screen.findByRole('heading', { name: 'Product question' })
    ).toBeVisible();
    expect(
      await screen.findByText('Is this available?', {
        selector: '.conversation-message-body',
      })
    ).toBeVisible();
    expect(fetchMock).toHaveBeenCalled();
    expect(
      fetchMock.mock.calls.some(([, init]) =>
        JSON.parse(String(init.body)).query.includes('conversations(locationId')
      )
    ).toBe(true);
  });
});
