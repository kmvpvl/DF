import {
    BroadcastPushStatus as PrismaBroadcastPushStatus,
    BroadcastStatus as PrismaBroadcastStatus,
    ConversationParticipantRole as PrismaConversationParticipantRole,
    ConversationStatus as PrismaConversationStatus,
    Prisma,
    Role,
} from '@prisma/client';
import type {
    BroadcastPushStatus,
    BroadcastStatus,
    CreateBroadcastInput,
    CreateConversationInput,
    ConversationStatus,
    StartConversationInput,
} from '@df/types/communication';
import { GraphQLContext } from '../index.js';
import { PushService } from './push.service.js';
import type { IPushMessage } from '@df/types/pushes';
import { STAFF_ROLES } from '../utils/auth.js';

const CAMPAIGN_ROLES = [Role.MANAGER, Role.ADMIN];
const MAX_MESSAGE_LENGTH = 10_000;
const MAX_SUBJECT_LENGTH = 191;
const MAX_CAMPAIGN_TITLE_LENGTH = 191;

function requiredText(value: string, field: string, maxLength: number): string {
    const text = value.trim();
    if (!text) throw new Error(`${field} is required`);
    if (text.length > maxLength) {
        throw new Error(`${field} must be ${maxLength} characters or fewer`);
    }
    return text;
}

function hasPushSubscription(value: Prisma.JsonValue | null): boolean {
    const subscriptions = Array.isArray(value) ? value : value ? [value] : [];
    return subscriptions.some(
        (subscription) =>
            typeof subscription === 'object' &&
            subscription !== null &&
            'endpoint' in subscription &&
            typeof subscription.endpoint === 'string'
    );
}

export class CommunicationService {
    private static async notifyMessage(
        ctx: GraphQLContext,
        conversationId: string,
        message: { senderId: string; body: string }
    ): Promise<void> {
        try {
            const conversation = await ctx.prisma.conversation.findUnique({
                where: { id: conversationId },
                select: {
                    id: true,
                    locationId: true,
                    customerUserId: true,
                    orderId: true,
                    subject: true,
                    location: { select: { companyId: true } },
                    customer: {
                        select: {
                            id: true,
                            name: true,
                            fullName: true,
                            email: true,
                            lang: true,
                            pushSubscription: true,
                        },
                    },
                },
            });
            if (!conversation) {
                throw new Error('Conversation not found after saving message');
            }

            const fromCustomer =
                message.senderId === conversation.customerUserId;
            const isCourierSender = Boolean(
                await ctx.prisma.courier.findUnique({
                    where: { userId: message.senderId },
                    select: { id: true },
                })
            );
            const destination = fromCustomer
                ? conversation.orderId
                    ? `/tool/Orders/${encodeURIComponent(conversation.orderId)}`
                    : `/tool/Conversations/${encodeURIComponent(conversation.id)}`
                : isCourierSender && conversation.orderId
                  ? `/tool/Orders/${encodeURIComponent(conversation.orderId)}`
                  : `/customer/Conversations/${encodeURIComponent(conversation.id)}`;
            const sender = fromCustomer
                ? conversation.customer
                : await ctx.prisma.user.findFirst({
                      where: { id: message.senderId, blocked: false },
                      select: {
                          id: true,
                          name: true,
                          fullName: true,
                          email: true,
                          lang: true,
                          pushSubscription: true,
                      },
                  });
            if (!sender) {
                throw new Error('Message sender was not found');
            }

            const recipients = isCourierSender
                ? [
                      conversation.customer,
                      ...(await this.getStaffNotificationRecipients(
                          ctx,
                          conversation.locationId,
                          conversation.location.companyId
                      )),
                  ]
                : fromCustomer
                  ? await this.getStaffNotificationRecipients(
                        ctx,
                        conversation.locationId,
                        conversation.location.companyId
                    )
                  : [conversation.customer];
            if (recipients.length === 0) {
                console.error(
                    `No staff notification recipients for conversation ${conversationId}`
                );
                return;
            }
            const pushMessage: IPushMessage = fromCustomer
                ? {
                      title: {
                          default: `New message: ${conversation.subject}`,
                          ts: {
                            sr: `Nova poruka: ${conversation.subject}`,
                            ru: `Новое сообщение: ${conversation.subject}`,
                          },
                      },
                      body: { default: message.body, ts: {} },
                  }
                : {
                      title: {
                          default: 'New message from DolceForte',
                          ts: {
                            sr: 'Nova poruka od DolceForte',
                            ru: 'Новое сообщение от DolceForte',
                          },
                      },
                      body: { default: message.body, ts: {} },
                  };
            const emailSubject = fromCustomer
                ? `New customer message: ${conversation.subject}`
                : `New reply: ${conversation.subject}`;
            const emailText = [
                fromCustomer
                    ? `New message from ${sender.fullName}`
                    : 'You received a new message from DolceForte staff.',
                '',
                conversation.subject,
                '',
                message.body,
            ].join('\n');

            await Promise.all(
                recipients.map(async (recipient) => {
                    const deliveries: Promise<unknown>[] = [];
                    if (recipient.email) {
                        deliveries.push(
                            Promise.resolve().then(() => {
                                const origin =
                                    process.env.ORIGIN_CLIENT_URL?.replace(
                                        /\/+$/,
                                        ''
                                    );
                                if (!origin) {
                                    throw new Error(
                                        'ORIGIN_CLIENT_URL is not configured'
                                    );
                                }
                                return PushService.sendEmail(
                                    recipient.email,
                                    emailSubject,
                                    `${emailText}\n\nOpen conversation: ${origin}${destination}`,
                                    sender.email
                                );
                            })
                        );
                    }
                    if (hasPushSubscription(recipient.pushSubscription)) {
                        deliveries.push(
                            PushService.send(
                                recipient.id,
                                pushMessage,
                                destination,
                                recipient.lang ?? undefined
                            )
                        );
                    }

                    const results = await Promise.allSettled(deliveries);
                    results.forEach((result, index) => {
                        if (result.status === 'rejected') {
                            console.error(
                                `Failed to deliver conversation notification (${index + 1}) to user ${recipient.id}:`,
                                result.reason
                            );
                        }
                    });
                })
            );
        } catch (error) {
            console.error(
                `Failed to prepare conversation notification for ${conversationId}:`,
                error
            );
        }
    }

    private static async getStaffNotificationRecipients(
        ctx: GraphQLContext,
        locationId: string,
        companyId: string
    ) {
        const select = {
            id: true,
            name: true,
            fullName: true,
            email: true,
            lang: true,
            pushSubscription: true,
        };
        const [locationRoles, companyRoles] = await Promise.all([
            ctx.prisma.userLocationRoles.findMany({
                where: {
                    locationId,
                    role: { in: STAFF_ROLES },
                    user: { blocked: false },
                },
                select: { user: { select } },
            }),
            ctx.prisma.userCompanyRoles.findMany({
                where: {
                    companyId,
                    role: { in: STAFF_ROLES },
                    user: { blocked: false },
                },
                select: { user: { select } },
            }),
        ]);
        const recipients = new Map(
            [...locationRoles, ...companyRoles].map(({ user }) => [
                user.id,
                user,
            ])
        );
        return [...recipients.values()];
    }

    private static async requireUser(ctx: GraphQLContext): Promise<string> {
        const userId = ctx.userId;
        if (!userId) throw new Error('Not authenticated');
        const user = await ctx.prisma.user.findFirst({
            where: { id: userId, blocked: false },
            select: { id: true },
        });
        if (!user) throw new Error('Not authenticated');
        return user.id;
    }

    private static async requireLocationRole(
        ctx: GraphQLContext,
        locationId: string,
        allowedRoles: Role[]
    ): Promise<string> {
        const userId = await this.requireUser(ctx);
        const location = await ctx.prisma.location.findUnique({
            where: { id: locationId },
            select: { companyId: true },
        });
        if (!location) throw new Error('Location not found');

        const [locationRole, companyRole] = await Promise.all([
            ctx.prisma.userLocationRoles.findUnique({
                where: { userId_locationId: { userId, locationId } },
                select: { role: true },
            }),
            ctx.prisma.userCompanyRoles.findUnique({
                where: {
                    userId_companyId: {
                        userId,
                        companyId: location.companyId,
                    },
                },
                select: { role: true },
            }),
        ]);
        const assignedRoles = [locationRole?.role, companyRole?.role].filter(
            (role): role is Role => role !== undefined
        );
        if (!assignedRoles.some((role) => allowedRoles.includes(role))) {
            throw new Error('Not authorized for this location');
        }
        return userId;
    }

    private static async validateOrder(
        ctx: GraphQLContext,
        orderId: string | null | undefined,
        locationId: string,
        customerUserId: string
    ): Promise<{id: string; customerUserId: string} | undefined> {
        if (!orderId) return;
        const order = await ctx.prisma.order.findFirst({
            where: { id: orderId, locationId },
            select: { id: true, customerUserId: true },
        });
        if (!order) {
            throw new Error('Order not found for this orderId and location');
        }
        if (!order.customerUserId) { 
            throw Error("Can't create conversation by order without customerUserId");
        }
        return order as any;
    }

    private static async validateProduct(
        ctx: GraphQLContext,
        productId: string | null | undefined,
        locationId: string
    ): Promise<void> {
        if (!productId) return;
        const location = await ctx.prisma.location.findUnique({
            where: { id: locationId },
            select: { companyId: true },
        });
        if (!location) throw new Error('Location not found');
        const product = await ctx.prisma.product.findFirst({
            where: { id: productId, companyId: location.companyId },
            select: { id: true },
        });
        if (!product) {
            throw new Error('Product not found for this location');
        }
    }

    private static async includeConversation(ctx: GraphQLContext, id: string) {
        return ctx.prisma.conversation.findUnique({
            where: { id },
            include: {
                location: true,
                customer: {
                    select: { id: true, name: true, fullName: true },
                },
                order: true,
                product: { select: { id: true, name: true } },
                participants: {
                    include: {
                        user: {
                            select: { id: true, name: true, fullName: true },
                        },
                    },
                },
            },
        });
    }

    private static async requireConversationAccess(
        ctx: GraphQLContext,
        conversationId: string
    ) {
        const userId = await this.requireUser(ctx);
        const conversation = await ctx.prisma.conversation.findUnique({
            where: { id: conversationId },
        });
        if (!conversation) throw new Error('Conversation not found');

        const isCustomer = conversation.customerUserId === userId;
        const isCourier = await ctx.prisma.courier.findUnique({
            where: { userId },
            select: { id: true },
        });
        const isAssignedCourier =
            isCourier &&
            conversation.orderId &&
            (await ctx.prisma.order.findFirst({
                where: { id: conversation.orderId, courierId: isCourier.id },
                select: { id: true },
            }));
        if (!isCustomer && !isAssignedCourier) {
            await this.requireLocationRole(
                ctx,
                conversation.locationId,
                STAFF_ROLES
            );
        }
        return {
            userId,
            conversation,
            role: isCustomer
                ? PrismaConversationParticipantRole.CUSTOMER
                : isAssignedCourier
                  ? PrismaConversationParticipantRole.COURIER
                  : PrismaConversationParticipantRole.STAFF,
        };
    }

    static async conversations(
        ctx: GraphQLContext,
        locationId?: string,
        status?: ConversationStatus
    ) {
        const userId = await this.requireUser(ctx);
        if (locationId) {
            await this.requireLocationRole(ctx, locationId, STAFF_ROLES);
            return ctx.prisma.conversation.findMany({
                where: { locationId, ...(status ? { status } : {}) },
                include: {
                    location: true,
                    customer: {
                        select: { id: true, name: true, fullName: true },
                    },
                    order: true,
                    product: { select: { id: true, name: true } },
                    participants: {
                        include: {
                            user: {
                                select: {
                                    id: true,
                                    name: true,
                                    fullName: true,
                                },
                            },
                        },
                    },
                },
                orderBy: { lastMessageAt: 'desc' },
            });
        }
        const courier = await ctx.prisma.courier.findUnique({
            where: { userId },
            select: { id: true },
        });
        if (courier) {
            return ctx.prisma.conversation.findMany({
                where: {
                    ...(status ? { status } : {}),
                    order: { courierId: courier.id },
                },
                include: {
                    location: true,
                    customer: {
                        select: { id: true, name: true, fullName: true },
                    },
                    order: true,
                    product: { select: { id: true, name: true } },
                    participants: {
                        include: {
                            user: {
                                select: { id: true, name: true, fullName: true },
                            },
                        },
                    },
                },
                orderBy: { lastMessageAt: 'desc' },
            });
        }
        return ctx.prisma.conversation.findMany({
            where: { customerUserId: userId, ...(status ? { status } : {}) },
            include: {
                location: true,
                customer: {
                    select: { id: true, name: true, fullName: true },
                },
                order: true,
                product: { select: { id: true, name: true } },
                participants: {
                    include: {
                        user: {
                            select: { id: true, name: true, fullName: true },
                        },
                    },
                },
            },
            orderBy: { lastMessageAt: 'desc' },
        });
    }

    static async conversation(ctx: GraphQLContext, id: string) {
        const { conversation } = await this.requireConversationAccess(ctx, id);
        return this.includeConversation(ctx, conversation.id);
    }

    static async conversationsForOrder(ctx: GraphQLContext, orderId: string) {
        const order = await ctx.prisma.order.findUnique({
            where: { id: orderId },
            select: { id: true, locationId: true },
        });
        if (!order) throw new Error('Order not found');
        const userId = await this.requireUser(ctx);
        const courier = await ctx.prisma.courier.findUnique({
            where: { userId },
            select: { id: true },
        });
        const assigned = courier
            ? await ctx.prisma.order.findFirst({
                  where: { id: orderId, courierId: courier.id },
                  select: { id: true },
              })
            : null;
        if (!assigned) {
            await this.requireLocationRole(ctx, order.locationId, STAFF_ROLES);
        }
        return ctx.prisma.conversation.findMany({
            where: { orderId },
            include: {
                location: true,
                customer: {
                    select: { id: true, name: true, fullName: true },
                },
                order: true,
                product: { select: { id: true, name: true } },
                participants: {
                    include: {
                        user: {
                            select: { id: true, name: true, fullName: true },
                        },
                    },
                },
            },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        });
    }

    static async messages(
        ctx: GraphQLContext,
        conversationId: string,
        first?: number | null,
        before?: string | null
    ) {
        await this.requireConversationAccess(ctx, conversationId);
        const pageSize = first ?? 50;
        if (!Number.isInteger(pageSize) || pageSize < 1) {
            throw new Error('first must be a positive integer');
        }
        const limit = Math.min(pageSize, 100);
        const beforeDate = before == null ? undefined : new Date(before);
        if (beforeDate && !Number.isFinite(beforeDate.getTime())) {
            throw new Error('before must be a valid date');
        }

        const messages = await ctx.prisma.message.findMany({
            where: {
                conversationId,
                ...(beforeDate ? { createdAt: { lt: beforeDate } } : {}),
            },
            include: {
                sender: { select: { id: true, name: true, fullName: true } },
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: limit,
        });
        return messages.reverse();
    }

    static async startConversation(
        ctx: GraphQLContext,
        input: StartConversationInput
    ) {
        const userId = await this.requireUser(ctx);
        const subject = requiredText(
            input.subject,
            'Subject',
            MAX_SUBJECT_LENGTH
        );
        const body = requiredText(input.message, 'Message', MAX_MESSAGE_LENGTH);
        const orderParts = await this.validateOrder(ctx, input.orderId, input.locationId, userId);
        await this.validateProduct(ctx, input.productId, input.locationId);

        const now = new Date();
        const conversation = await ctx.prisma.conversation.create({
            data: {
                locationId: input.locationId,
                customerUserId: input.orderId && orderParts?orderParts.customerUserId:userId,
                orderId: input.orderId,
                productId: input.productId,
                subject,
                lastMessageAt: now,
                participants: {
                    create: {
                        userId,
                        role: PrismaConversationParticipantRole.CUSTOMER,
                        lastReadAt: now,
                    },
                },
                messages: {
                    create: { senderId: userId, body },
                },
            },
            include: {
                messages: {
                    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                    take: 1,
                    select: { senderId: true, body: true },
                },
            },
        });
        const firstMessage = conversation.messages?.[0];
        if (firstMessage) {
            await this.notifyMessage(ctx, conversation.id, firstMessage);
        }
        return this.includeConversation(ctx, conversation.id);
    }

    static async createConversation(
        ctx: GraphQLContext,
        input: CreateConversationInput
    ) {
        const staffId = await this.requireLocationRole(
            ctx,
            input.locationId,
            STAFF_ROLES
        );
        if (staffId === input.customerUserId) {
            throw new Error(
                'Staff cannot start a conversation with themselves'
            );
        }
        const customer = await ctx.prisma.user.findFirst({
            where: { id: input.customerUserId, blocked: false },
            select: { id: true },
        });
        if (!customer) throw new Error('Customer not found');

        const subject = requiredText(
            input.subject,
            'Subject',
            MAX_SUBJECT_LENGTH
        );
        const body = requiredText(input.message, 'Message', MAX_MESSAGE_LENGTH);
        await this.validateOrder(
            ctx,
            input.orderId,
            input.locationId,
            customer.id
        );
        await this.validateProduct(ctx, input.productId, input.locationId);

        const now = new Date();
        const conversation = await ctx.prisma.conversation.create({
            data: {
                locationId: input.locationId,
                customerUserId: customer.id,
                orderId: input.orderId,
                productId: input.productId,
                subject,
                lastMessageAt: now,
                participants: {
                    create: [
                        {
                            userId: customer.id,
                            role: PrismaConversationParticipantRole.CUSTOMER,
                        },
                        {
                            userId: staffId,
                            role: PrismaConversationParticipantRole.STAFF,
                            lastReadAt: now,
                        },
                    ],
                },
                messages: { create: { senderId: staffId, body } },
            },
            include: {
                messages: {
                    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                    take: 1,
                    select: { senderId: true, body: true },
                },
            },
        });
        const firstMessage = conversation.messages?.[0];
        if (firstMessage) {
            await this.notifyMessage(ctx, conversation.id, firstMessage);
        }
        return this.includeConversation(ctx, conversation.id);
    }

    static async sendMessage(
        ctx: GraphQLContext,
        conversationId: string,
        rawBody: string
    ) {
        const { userId, conversation, role } =
            await this.requireConversationAccess(ctx, conversationId);
        if (conversation.status !== PrismaConversationStatus.OPEN) {
            throw new Error('Conversation is closed');
        }
        const body = requiredText(rawBody, 'Message', MAX_MESSAGE_LENGTH);
        const now = new Date();

        const message = await ctx.prisma.$transaction(async (transaction) => {
            await transaction.conversationParticipant.upsert({
                where: {
                    conversationId_userId: { conversationId, userId },
                },
                create: {
                    conversationId,
                    userId,
                    role,
                    lastReadAt: now,
                },
                update: { lastReadAt: now },
            });
            await transaction.conversation.update({
                where: { id: conversationId },
                data: { lastMessageAt: now },
            });
            return transaction.message.create({
                data: { conversationId, senderId: userId, body },
                include: {
                    sender: {
                        select: { id: true, name: true, fullName: true },
                    },
                },
            });
        });
        await this.notifyMessage(ctx, conversationId, message);
        return message;
    }

    static async markConversationRead(
        ctx: GraphQLContext,
        conversationId: string
    ): Promise<boolean> {
        const { userId, role } = await this.requireConversationAccess(
            ctx,
            conversationId
        );
        const now = new Date();
        await ctx.prisma.conversationParticipant.upsert({
            where: { conversationId_userId: { conversationId, userId } },
            create: { conversationId, userId, role, lastReadAt: now },
            update: { lastReadAt: now },
        });
        return true;
    }

    static async closeConversation(
        ctx: GraphQLContext,
        conversationId: string
    ) {
        await this.requireConversationAccess(ctx, conversationId);
        await ctx.prisma.conversation.update({
            where: { id: conversationId },
            data: { status: PrismaConversationStatus.CLOSED },
        });
        return this.includeConversation(ctx, conversationId);
    }

    static async locationSubscription(ctx: GraphQLContext, locationId: string) {
        const userId = await this.requireUser(ctx);
        return ctx.prisma.locationSubscription.findUnique({
            where: { userId_locationId: { userId, locationId } },
        });
    }

    static async setMarketingConsent(
        ctx: GraphQLContext,
        locationId: string,
        marketingOptIn: boolean
    ) {
        const userId = await this.requireUser(ctx);
        const location = await ctx.prisma.location.findUnique({
            where: { id: locationId },
            select: { id: true },
        });
        if (!location) throw new Error('Location not found');
        const now = new Date();
        return ctx.prisma.locationSubscription.upsert({
            where: { userId_locationId: { userId, locationId } },
            create: {
                userId,
                locationId,
                marketingOptIn,
                consentedAt: marketingOptIn ? now : null,
                revokedAt: marketingOptIn ? null : now,
            },
            update: {
                marketingOptIn,
                ...(marketingOptIn
                    ? { consentedAt: now, revokedAt: null }
                    : { revokedAt: now }),
            },
        });
    }

    static async createBroadcast(
        ctx: GraphQLContext,
        input: CreateBroadcastInput
    ) {
        const userId = await this.requireLocationRole(
            ctx,
            input.locationId,
            CAMPAIGN_ROLES
        );
        const title = requiredText(
            input.title,
            'Title',
            MAX_CAMPAIGN_TITLE_LENGTH
        );
        const body = requiredText(input.body, 'Body', MAX_MESSAGE_LENGTH);
        return ctx.prisma.broadcastCampaign.create({
            data: {
                locationId: input.locationId,
                createdById: userId,
                title,
                body,
            },
            include: {
                location: true,
                createdBy: {
                    select: { id: true, name: true, fullName: true },
                },
                _count: { select: { recipients: true } },
            },
        });
    }

    static async broadcasts(
        ctx: GraphQLContext,
        locationId: string,
        status?: BroadcastStatus
    ) {
        await this.requireLocationRole(ctx, locationId, CAMPAIGN_ROLES);
        return ctx.prisma.broadcastCampaign.findMany({
            where: { locationId, ...(status ? { status } : {}) },
            include: {
                location: true,
                createdBy: {
                    select: { id: true, name: true, fullName: true },
                },
                _count: { select: { recipients: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
    }

    static async broadcastCampaign(ctx: GraphQLContext, id: string) {
        const campaign = await ctx.prisma.broadcastCampaign.findUnique({
            where: { id },
            include: {
                location: true,
                createdBy: {
                    select: { id: true, name: true, fullName: true },
                },
                _count: { select: { recipients: true } },
            },
        });
        if (!campaign) throw new Error('Broadcast campaign not found');
        await this.requireLocationRole(
            ctx,
            campaign.locationId,
            CAMPAIGN_ROLES
        );
        return campaign;
    }

    static async myBroadcasts(ctx: GraphQLContext) {
        const userId = await this.requireUser(ctx);
        return ctx.prisma.broadcastRecipient.findMany({
            where: {
                userId,
                campaign: { status: PrismaBroadcastStatus.SENT },
            },
            include: {
                campaign: {
                    include: {
                        location: true,
                        createdBy: {
                            select: { id: true, name: true, fullName: true },
                        },
                        _count: { select: { recipients: true } },
                    },
                },
            },
            orderBy: { deliveredAt: 'desc' },
        });
    }

    static async markBroadcastRead(
        ctx: GraphQLContext,
        campaignId: string
    ): Promise<boolean> {
        const userId = await this.requireUser(ctx);
        const result = await ctx.prisma.broadcastRecipient.updateMany({
            where: {
                userId,
                campaignId,
                campaign: { status: PrismaBroadcastStatus.SENT },
            },
            data: { readAt: new Date() },
        });
        if (result.count === 0) {
            throw new Error('Broadcast campaign not found for this user');
        }
        return true;
    }

    static async sendBroadcast(ctx: GraphQLContext, campaignId: string) {
        const campaign = await ctx.prisma.broadcastCampaign.findUnique({
            where: { id: campaignId },
            select: { id: true, locationId: true, title: true, body: true },
        });
        if (!campaign) throw new Error('Broadcast campaign not found');
        await this.requireLocationRole(
            ctx,
            campaign.locationId,
            CAMPAIGN_ROLES
        );

        const recipients = await ctx.prisma
            .$transaction(async (transaction) => {
                const claimed = await transaction.broadcastCampaign.updateMany({
                    where: {
                        id: campaignId,
                        status: PrismaBroadcastStatus.DRAFT,
                    },
                    data: { status: PrismaBroadcastStatus.SENDING },
                });
                if (claimed.count !== 1) {
                    throw new Error('Broadcast campaign has already been sent');
                }

                const optedInUsers =
                    await transaction.locationSubscription.findMany({
                        where: {
                            locationId: campaign.locationId,
                            marketingOptIn: true,
                            user: { blocked: false },
                        },
                        select: {
                            userId: true,
                            user: { select: { pushSubscription: true } },
                        },
                    });
                const sentAt = new Date();
                if (optedInUsers.length > 0) {
                    await transaction.broadcastRecipient.createMany({
                        data: optedInUsers.map(({ userId }) => ({
                            campaignId,
                            userId,
                            deliveredAt: sentAt,
                        })),
                    });
                }
                await transaction.broadcastCampaign.update({
                    where: { id: campaignId },
                    data: { status: PrismaBroadcastStatus.SENT, sentAt },
                });
                return optedInUsers;
            })
            .catch(async (error: unknown) => {
                await ctx.prisma.broadcastCampaign.updateMany({
                    where: {
                        id: campaignId,
                        status: PrismaBroadcastStatus.DRAFT,
                    },
                    data: { status: PrismaBroadcastStatus.FAILED },
                });
                throw error;
            });

        const pushMessage = {
            title: { default: campaign.title, ts: {} },
            body: { default: campaign.body, ts: {} },
        };
        await Promise.all(
            recipients.map(async (recipient) => {
                if (!hasPushSubscription(recipient.user.pushSubscription)) {
                    return;
                }
                let pushStatus: BroadcastPushStatus =
                    PrismaBroadcastPushStatus.SENT;
                try {
                    await PushService.send(
                        recipient.userId,
                        pushMessage,
                        `/?broadcastId=${encodeURIComponent(campaignId)}`
                    );
                } catch (error) {
                    pushStatus = PrismaBroadcastPushStatus.FAILED;
                    console.error(
                        `Failed to send broadcast push to user ${recipient.userId}`,
                        error
                    );
                }
                await ctx.prisma.broadcastRecipient.update({
                    where: {
                        campaignId_userId: {
                            campaignId,
                            userId: recipient.userId,
                        },
                    },
                    data: { pushStatus },
                });
            })
        );

        return ctx.prisma.broadcastCampaign.findUniqueOrThrow({
            where: { id: campaignId },
            include: {
                location: true,
                createdBy: {
                    select: { id: true, name: true, fullName: true },
                },
                _count: { select: { recipients: true } },
            },
        });
    }
}
