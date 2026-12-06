import type { GraphQLContext } from '../index.js';
import { Role } from '@prisma/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommunicationService } from './communication.service.js';
import { PushService } from './push.service.js';

vi.mock('./push.service.js', () => ({
    PushService: {
        send: vi.fn().mockResolvedValue(undefined),
        sendEmail: vi.fn().mockResolvedValue(undefined),
    },
}));

describe('CommunicationService', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.clearAllMocks();
    });

    it('starts a conversation without an order', async () => {
        const prisma = {
            user: {
                findFirst: vi.fn().mockResolvedValue({ id: 'customer-1' }),
            },
            order: { findFirst: vi.fn() },
            conversation: {
                create: vi.fn().mockResolvedValue({ id: 'conversation-1' }),
                findUnique: vi.fn().mockResolvedValue({
                    id: 'conversation-1',
                }),
            },
        };
        const ctx = {
            userId: 'customer-1',
            prisma,
        } as unknown as GraphQLContext;

        await CommunicationService.startConversation(ctx, {
            locationId: 'location-1',
            subject: 'General question',
            message: 'Can you help me?',
        });

        expect(prisma.order.findFirst).not.toHaveBeenCalled();
        expect(prisma.conversation.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({ orderId: undefined }),
            })
        );
    });

    it('links a customer conversation to an order owned at that location', async () => {
        const prisma = {
            user: {
                findFirst: vi.fn().mockResolvedValue({ id: 'customer-1' }),
            },
            order: {
                findFirst: vi.fn().mockResolvedValue({ id: 'order-1' }),
            },
            conversation: {
                create: vi.fn().mockResolvedValue({ id: 'conversation-1' }),
                findUnique: vi.fn().mockResolvedValue({
                    id: 'conversation-1',
                }),
            },
        };
        const ctx = {
            userId: 'customer-1',
            prisma,
        } as unknown as GraphQLContext;

        await CommunicationService.startConversation(ctx, {
            locationId: 'location-1',
            orderId: 'order-1',
            subject: 'Order question',
            message: 'Can you help me?',
        });

        expect(prisma.order.findFirst).toHaveBeenCalledWith({
            where: {
                id: 'order-1',
                locationId: 'location-1',
                customerUserId: 'customer-1',
            },
            select: { id: true },
        });
        expect(prisma.conversation.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    orderId: 'order-1',
                    customerUserId: 'customer-1',
                }),
            })
        );
    });

    it('rejects linking an order that does not belong to the customer', async () => {
        const prisma = {
            user: {
                findFirst: vi.fn().mockResolvedValue({ id: 'customer-1' }),
            },
            order: { findFirst: vi.fn().mockResolvedValue(null) },
            conversation: {
                create: vi.fn(),
                findUnique: vi.fn(),
            },
        };
        const ctx = {
            userId: 'customer-1',
            prisma,
        } as unknown as GraphQLContext;

        await expect(
            CommunicationService.startConversation(ctx, {
                locationId: 'location-1',
                orderId: 'another-customer-order',
                subject: 'Order question',
                message: 'Can you help me?',
            })
        ).rejects.toThrow('Order not found for this customer and location');
        expect(prisma.conversation.create).not.toHaveBeenCalled();
    });

    it('links a product belonging to the selected location company', async () => {
        const prisma = {
            user: {
                findFirst: vi.fn().mockResolvedValue({ id: 'customer-1' }),
            },
            location: {
                findUnique: vi.fn().mockResolvedValue({
                    companyId: 'company-1',
                }),
            },
            product: {
                findFirst: vi.fn().mockResolvedValue({ id: 'product-1' }),
            },
            conversation: {
                create: vi.fn().mockResolvedValue({ id: 'conversation-1' }),
                findUnique: vi.fn().mockResolvedValue({
                    id: 'conversation-1',
                }),
            },
        };
        const ctx = {
            userId: 'customer-1',
            prisma,
        } as unknown as GraphQLContext;

        await CommunicationService.startConversation(ctx, {
            locationId: 'location-1',
            productId: 'product-1',
            subject: 'Product question',
            message: 'Can you tell me more?',
        });

        expect(prisma.product.findFirst).toHaveBeenCalledWith({
            where: { id: 'product-1', companyId: 'company-1' },
            select: { id: true },
        });
        expect(prisma.conversation.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({ productId: 'product-1' }),
            })
        );
    });

    it('rejects a product from another company', async () => {
        const prisma = {
            user: {
                findFirst: vi.fn().mockResolvedValue({ id: 'customer-1' }),
            },
            location: {
                findUnique: vi.fn().mockResolvedValue({
                    companyId: 'company-1',
                }),
            },
            product: { findFirst: vi.fn().mockResolvedValue(null) },
            conversation: { create: vi.fn(), findUnique: vi.fn() },
        };
        const ctx = {
            userId: 'customer-1',
            prisma,
        } as unknown as GraphQLContext;

        await expect(
            CommunicationService.startConversation(ctx, {
                locationId: 'location-1',
                productId: 'another-company-product',
                subject: 'Product question',
                message: 'Can you tell me more?',
            })
        ).rejects.toThrow('Product not found for this location');
        expect(prisma.conversation.create).not.toHaveBeenCalled();
    });

    it('does not expose a conversation to an unrelated user', async () => {
        const prisma = {
            user: {
                findFirst: vi.fn().mockResolvedValue({ id: 'other-user' }),
            },
            conversation: {
                findUnique: vi.fn().mockResolvedValue({
                    id: 'conversation-1',
                    customerUserId: 'customer-1',
                    locationId: 'location-1',
                }),
            },
            location: {
                findUnique: vi.fn().mockResolvedValue({
                    companyId: 'company-1',
                }),
            },
            userLocationRoles: { findUnique: vi.fn().mockResolvedValue(null) },
            userCompanyRoles: { findUnique: vi.fn().mockResolvedValue(null) },
        };
        const ctx = {
            userId: 'other-user',
            prisma,
        } as unknown as GraphQLContext;

        await expect(
            CommunicationService.conversation(ctx, 'conversation-1')
        ).rejects.toThrow('Not authorized for this location');
        expect(prisma.conversation.findUnique).toHaveBeenCalledTimes(1);
    });

    it('sends campaigns only to users opted into that location', async () => {
        const transaction = {
            broadcastCampaign: {
                updateMany: vi.fn().mockResolvedValue({ count: 1 }),
                update: vi.fn().mockResolvedValue({}),
            },
            locationSubscription: {
                findMany: vi.fn().mockResolvedValue([]),
            },
            broadcastRecipient: { createMany: vi.fn() },
        };
        const prisma = {
            user: {
                findFirst: vi.fn().mockResolvedValue({ id: 'manager-1' }),
            },
            location: {
                findUnique: vi.fn().mockResolvedValue({
                    companyId: 'company-1',
                }),
            },
            userLocationRoles: {
                findUnique: vi.fn().mockResolvedValue({ role: Role.MANAGER }),
            },
            userCompanyRoles: { findUnique: vi.fn().mockResolvedValue(null) },
            broadcastCampaign: {
                findUnique: vi.fn().mockResolvedValue({
                    id: 'campaign-1',
                    locationId: 'location-1',
                    title: 'New arrivals',
                    body: 'Fresh products are here',
                }),
                findUniqueOrThrow: vi.fn().mockResolvedValue({
                    id: 'campaign-1',
                }),
            },
            $transaction: vi.fn(
                async (
                    callback: (tx: typeof transaction) => Promise<unknown>
                ) => callback(transaction)
            ),
        };
        const ctx = {
            userId: 'manager-1',
            prisma,
        } as unknown as GraphQLContext;

        await CommunicationService.sendBroadcast(ctx, 'campaign-1');

        expect(transaction.locationSubscription.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    locationId: 'location-1',
                    marketingOptIn: true,
                    user: { blocked: false },
                },
            })
        );
        expect(
            transaction.broadcastRecipient.createMany
        ).not.toHaveBeenCalled();
    });

    it('notifies staff at the order route when a customer sends a message', async () => {
        vi.stubEnv('ORIGIN_CLIENT_URL', 'https://client.test');
        const staff = {
            id: 'staff-1',
            name: 'Staff',
            fullName: 'Staff Member',
            email: 'staff@example.com',
            lang: 'en',
            pushSubscription: { endpoint: 'https://push.test/staff' },
        };
        const transaction = {
            conversationParticipant: { upsert: vi.fn() },
            conversation: { update: vi.fn() },
            message: {
                create: vi.fn().mockResolvedValue({
                    id: 'message-1',
                    conversationId: 'conversation-1',
                    senderId: 'customer-1',
                    body: 'Where is my order?',
                    createdAt: new Date(),
                }),
            },
        };
        const prisma = {
            user: {
                findFirst: vi.fn().mockResolvedValue({ id: 'customer-1' }),
            },
            conversation: {
                findUnique: vi
                    .fn()
                    .mockResolvedValueOnce({
                        id: 'conversation-1',
                        customerUserId: 'customer-1',
                        locationId: 'location-1',
                        status: 'OPEN',
                    })
                    .mockResolvedValueOnce({
                        id: 'conversation-1',
                        locationId: 'location-1',
                        customerUserId: 'customer-1',
                        orderId: 'order-1',
                        subject: 'Order question',
                        location: { companyId: 'company-1' },
                        customer: {
                            id: 'customer-1',
                            name: 'Customer',
                            fullName: 'Customer One',
                            email: 'customer@example.com',
                            lang: 'en',
                            pushSubscription: null,
                        },
                    }),
            },
            userLocationRoles: {
                findMany: vi.fn().mockResolvedValue([{ user: staff }]),
            },
            userCompanyRoles: {
                findMany: vi.fn().mockResolvedValue([{ user: staff }]),
            },
            $transaction: vi.fn(
                async (
                    callback: (tx: typeof transaction) => Promise<unknown>
                ) => callback(transaction)
            ),
        };
        const ctx = {
            userId: 'customer-1',
            prisma,
        } as unknown as GraphQLContext;

        await CommunicationService.sendMessage(
            ctx,
            'conversation-1',
            'Where is my order?'
        );

        expect(PushService.send).toHaveBeenCalledWith(
            'staff-1',
            expect.objectContaining({
                body: { default: 'Where is my order?', ts: {} },
            }),
            '/tool/Orders/order-1',
            'en'
        );
        expect(PushService.sendEmail).toHaveBeenCalledWith(
            'staff@example.com',
            'New customer message: Order question',
            expect.stringContaining('https://client.test/tool/Orders/order-1'),
            'customer@example.com'
        );
        expect(PushService.sendEmail).toHaveBeenCalledOnce();
    });

    it('notifies staff when a customer starts a product conversation', async () => {
        vi.stubEnv('ORIGIN_CLIENT_URL', 'https://client.test');
        const staff = {
            id: 'staff-1',
            name: 'Staff',
            fullName: 'Staff Member',
            email: 'staff@example.com',
            lang: 'en',
            pushSubscription: null,
        };
        const prisma = {
            user: {
                findFirst: vi.fn().mockResolvedValue({ id: 'customer-1' }),
            },
            location: {
                findUnique: vi.fn().mockResolvedValue({ companyId: 'company-1' }),
            },
            product: {
                findFirst: vi.fn().mockResolvedValue({ id: 'product-1' }),
            },
            conversation: {
                create: vi.fn().mockResolvedValue({
                    id: 'conversation-1',
                    messages: [
                        {
                            senderId: 'customer-1',
                            body: 'Is this available?',
                        },
                    ],
                }),
                findUnique: vi
                    .fn()
                    .mockResolvedValueOnce({
                        id: 'conversation-1',
                        locationId: 'location-1',
                        customerUserId: 'customer-1',
                        orderId: null,
                        subject: 'Product question',
                        location: { companyId: 'company-1' },
                        customer: {
                            id: 'customer-1',
                            name: 'Customer',
                            fullName: 'Customer One',
                            email: 'customer@example.com',
                            lang: 'en',
                            pushSubscription: null,
                        },
                    })
                    .mockResolvedValueOnce({ id: 'conversation-1' }),
            },
            userLocationRoles: {
                findMany: vi.fn().mockResolvedValue([{ user: staff }]),
            },
            userCompanyRoles: { findMany: vi.fn().mockResolvedValue([]) },
        };
        const ctx = {
            userId: 'customer-1',
            prisma,
        } as unknown as GraphQLContext;

        await CommunicationService.startConversation(ctx, {
            locationId: 'location-1',
            productId: 'product-1',
            subject: 'Product question',
            message: 'Is this available?',
        });

        expect(PushService.sendEmail).toHaveBeenCalledWith(
            'staff@example.com',
            'New customer message: Product question',
            expect.stringContaining(
                'https://client.test/tool/Conversations/conversation-1'
            ),
            'customer@example.com'
        );
        expect(prisma.conversation.create).toHaveBeenCalledWith(
            expect.objectContaining({
                include: {
                    messages: expect.objectContaining({ take: 1 }),
                },
            })
        );
    });

    it('notifies the customer at their conversation route when staff replies', async () => {
        vi.stubEnv('ORIGIN_CLIENT_URL', 'https://client.test');
        const customer = {
            id: 'customer-1',
            name: 'Customer',
            fullName: 'Customer One',
            email: 'customer@example.com',
            lang: 'en',
            pushSubscription: { endpoint: 'https://push.test/customer' },
        };
        const transaction = {
            conversationParticipant: { upsert: vi.fn() },
            conversation: { update: vi.fn() },
            message: {
                create: vi.fn().mockResolvedValue({
                    id: 'message-2',
                    conversationId: 'conversation-2',
                    senderId: 'staff-1',
                    body: 'We will check this for you.',
                    createdAt: new Date(),
                }),
            },
        };
        const prisma = {
            user: {
                findFirst: vi.fn().mockResolvedValue({
                    id: 'staff-1',
                    name: 'Staff',
                    fullName: 'Staff Member',
                    email: 'staff@example.com',
                }),
            },
            conversation: {
                findUnique: vi
                    .fn()
                    .mockResolvedValueOnce({
                        id: 'conversation-2',
                        customerUserId: 'customer-1',
                        locationId: 'location-1',
                        status: 'OPEN',
                    })
                    .mockResolvedValueOnce({
                        id: 'conversation-2',
                        locationId: 'location-1',
                        customerUserId: 'customer-1',
                        orderId: null,
                        subject: 'Product question',
                        location: { companyId: 'company-1' },
                        customer,
                    }),
            },
            location: {
                findUnique: vi
                    .fn()
                    .mockResolvedValue({ companyId: 'company-1' }),
            },
            userLocationRoles: {
                findUnique: vi.fn().mockResolvedValue({ role: Role.EMPLOYEE }),
            },
            userCompanyRoles: { findUnique: vi.fn().mockResolvedValue(null) },
            $transaction: vi.fn(
                async (
                    callback: (tx: typeof transaction) => Promise<unknown>
                ) => callback(transaction)
            ),
        };
        const ctx = {
            userId: 'staff-1',
            prisma,
        } as unknown as GraphQLContext;

        await CommunicationService.sendMessage(
            ctx,
            'conversation-2',
            'We will check this for you.'
        );

        expect(PushService.send).toHaveBeenCalledWith(
            'customer-1',
            expect.objectContaining({
                body: { default: 'We will check this for you.', ts: {} },
            }),
            '/customer/Conversations/conversation-2',
            'en'
        );
        expect(PushService.sendEmail).toHaveBeenCalledWith(
            'customer@example.com',
            'New reply: Product question',
            expect.stringContaining(
                'https://client.test/customer/Conversations/conversation-2'
            ),
            'staff@example.com'
        );
    });
});
