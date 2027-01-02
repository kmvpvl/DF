import { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@as-integrations/express4';
import express, { type Request, type Response } from 'express';
import bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'node:crypto';
import cors, { type CorsOptions } from 'cors';
import session from 'express-session';
import fs from 'node:fs';
import path from 'node:path';
import 'dotenv/config';
import { prisma } from './lib/prisma.js';
import { ICoords, ILocation } from '@df/types/company';
import multer from 'multer';
import sharp from 'sharp';
import { BatchService } from './services/batch.service.js';
import { gql } from 'graphql-tag';
import { EquipmentService } from './services/equipment.service.js';
import { CleanActionService } from './services/cleanaction.service.js';
import { MaterialService } from './services/material.service.js';
import { CertificateService } from './services/certificate.service.js';
import { ProductService } from './services/product.service.js';
import { ProcessMapService } from './services/process-map.service.js';
import { CostSettingsService } from './services/cost-settings.service.js';
import { StorageConditionService } from './services/storage-condition.service.js';
import { MovementService } from './services/movement.service.js';
import { MovementType, ProductionOrderStatus } from '@prisma/client';
import { OrderService } from './services/order.service.js';
import { PushService } from './services/push.service.js';
import { CommunicationService } from './services/communication.service.js';
import type {
    BroadcastStatus,
    ConversationStatus,
    CreateBroadcastInput,
    CreateConversationInput,
    StartConversationInput,
} from '@df/types/communication';
import { CreateProductInput, UpdateProductInput } from '@df/types/product';
import { CreateOrderInput, IOrderProduct } from '@df/types/order';
import { CompanyService } from './services/company.service.js';
import { MLString } from './lib/mlstring.js';
import { AddressService } from './services/address.service.js';
import { authorize } from './utils/auth.js';
import { CashierService } from './services/cashier.service.js';
import { IMLString } from '@df/types/mlstring';
import {
    CreateBatchInput,
    CreateCertificateInput,
    CreateProcessMapInput,
    SearchCertificatesInput,
    UpdateBatchInput,
    UpdateCertificateInput,
    UpdateProcessMapInput,
} from '@df/types/batch';
import {
    CreateCleanActionInput,
    CreateEquipmentInput,
    UpdateEquipmentInput,
} from '@df/types/clean';
import { CreateMaterialInput, UpdateMaterialInput } from '@df/types/material';
import { CreateMovementInput } from '@df/types/movement';
import { ProductionService } from './services/production.service.js';
import { ProcurementService } from './services/procurement.service.js';
import type {
    CreateProductionOrderInput,
    UpdateProductionOrderInput,
    UpsertReorderPointInput,
} from '@df/types/production';
import type {
    CashierProductInput,
    CashierSalesFilters,
} from '@df/types/cashier';
import { CourierService } from './services/courier.service.js';

const DEFAULT_SESSION_DURATION_MINUTES = 2880; // 48 hours

export interface GraphQLContext {
    req: Request;
    res: Response;
    prisma: typeof prisma;
    userId?: string; // Удобно добавить, чтобы не проверять каждый раз req.session
    companyId?: string;
    locationId?: string;
}

function getSessionDurationMinutes(): number {
    const raw = process.env.SESSION_DURATION_MINUTES;
    if (!raw) {
        return DEFAULT_SESSION_DURATION_MINUTES;
    }

    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed <= 0) {
        return DEFAULT_SESSION_DURATION_MINUTES;
    }

    return parsed;
}

const SESSION_TTL_MS = getSessionDurationMinutes() * 60 * 1000;

interface CreateUserInput {
    name: string;
    fullName: string;
    entityType?: 'INDIVIDUAL' | 'LEGAL_ENTITY';
    phone?: string;
    email: string;
    bio?: string;
    tgId?: string;
    pib?: string;
    mbr?: string;
    account?: string;
    bank?: string;
    password: string;
    lang?: string;
}

interface UpdateSessionUserInput {
    name: string;
    fullName: string;
    entityType?: 'INDIVIDUAL' | 'LEGAL_ENTITY';
    phone?: string | null;
    email: string;
    pib?: string | null;
    mbr?: string | null;
    account?: string | null;
    bank?: string | null;
    pushSubscription?: object | null;
    lang?: string;
}

interface SendContactMessageInput {
    type: 'FEEDBACK' | 'FREE_TEST_BATCH';
    name: string;
    email?: string;
    phone?: string;
    subject: string;
    message: string;
}

interface SendOrderInput {
    orderId: string;
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    customerDeliveryAddress?: string | null;
    deliveryLat?: number | null;
    deliveryLon?: number | null;
    paymentMethod: string;
    shippingMethod: string;
    note?: string;
}

const CHECKOUT_PAYMENT_METHODS = [
    'ONLINE',
    'CARD',
    'CASH',
    'BANK_TRANSFER_7_DAYS',
];
const CHECKOUT_SHIPPING_METHODS = ['PICKUP', 'COURIER'];

function getConfiguredCheckoutMethods(
    value: unknown,
    supportedMethods: string[]
): string[] {
    if (value == null) return supportedMethods;
    if (!Array.isArray(value)) return [];
    return value.filter(
        (method): method is string =>
            typeof method === 'string' && supportedMethods.includes(method)
    );
}

type IngredientWithRefs = {
    productId?: string | null;
    materialId?: string | null;
    amount: number;
    product?: { consumptionUnit?: string } | null;
    material?: { consumptionUnit: string } | null;
};

const resolvers = {
    Ingredient: {
        unit: (parent: IngredientWithRefs): string => {
            if (parent.material) return parent.material.consumptionUnit;
            return 'gram';
        },
    },
    Query: {
        hello: () => 'DolceForte API',
        conversations: async (
            _: unknown,
            {
                locationId,
                status,
            }: {
                locationId?: string;
                status?: ConversationStatus;
            },
            ctx: GraphQLContext
        ) => CommunicationService.conversations(ctx, locationId, status),
        conversation: async (
            _: unknown,
            { id }: { id: string },
            ctx: GraphQLContext
        ) => CommunicationService.conversation(ctx, id),
        conversationsForOrder: async (
            _: unknown,
            { orderId }: { orderId: string },
            ctx: GraphQLContext
        ) => CommunicationService.conversationsForOrder(ctx, orderId),
        myBroadcasts: async (_: unknown, __: unknown, ctx: GraphQLContext) =>
            CommunicationService.myBroadcasts(ctx),
        broadcasts: async (
            _: unknown,
            {
                locationId,
                status,
            }: { locationId: string; status?: BroadcastStatus },
            ctx: GraphQLContext
        ) => CommunicationService.broadcasts(ctx, locationId, status),
        broadcastCampaign: async (
            _: unknown,
            { id }: { id: string },
            ctx: GraphQLContext
        ) => CommunicationService.broadcastCampaign(ctx, id),
        locationSubscription: async (
            _: unknown,
            { locationId }: { locationId: string },
            ctx: GraphQLContext
        ) => CommunicationService.locationSubscription(ctx, locationId),
        movements: async (
            _: unknown,
            { fromDate, toDate }: { fromDate?: string; toDate?: string },
            ctx: GraphQLContext
        ) => await MovementService.getAll(ctx, fromDate, toDate),
        productionOrders: async (
            _: unknown,
            args: {
                status?:
                    | 'DRAFT'
                    | 'PLANNED'
                    | 'IN_PROGRESS'
                    | 'COMPLETED'
                    | 'CANCELLED';
                fromDate?: string;
                toDate?: string;
            },
            ctx: GraphQLContext
        ) =>
            ProductionService.getOrders(
                ctx,
                args.status as ProductionOrderStatus | undefined,
                args.fromDate,
                args.toDate
            ),
        reorderPoints: async (
            _: unknown,
            args: { locationId?: string; productId?: string },
            ctx: GraphQLContext
        ) =>
            ProductionService.getReorderPoints(
                ctx,
                args.locationId,
                args.productId
            ),
        procurementPlan: async (
            _: unknown,
            {
                filter,
            }: {
                filter: {
                    locationId?: string;
                    dueFrom?: string;
                    dueTo?: string;
                    expandSubProducts?: boolean;
                };
            },
            ctx: GraphQLContext
        ) => ProcurementService.getProcurementPlan(ctx, filter),
        userById: async (_: unknown, { id }: { id: string }) => {
            return await prisma.user.findFirst({
                where: { id, blocked: false },
            });
        },
        userInfo: async (
            _: unknown,
            { id, email }: { id?: string; email?: string }
        ) => {
            if (!id && !email) {
                throw new Error('Provide id or email');
            }

            if (id && email) {
                throw new Error(
                    'Provide only one unique identifier: id or email'
                );
            }

            if (id) {
                return await prisma.user.findUnique({
                    where: { id, blocked: false },
                });
            }

            return await prisma.user.findUnique({
                where: { email: email!, blocked: false },
            });
        },
        companyInfo: async (_: unknown, __: unknown, ctx: GraphQLContext) =>
            CompanyService.info(ctx),
        chapters: async (_: unknown, __: unknown, ctx: GraphQLContext) =>
            prisma.chapter.findMany({
                where: { companyId: ctx.companyId! },
                orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
            }),
        equipments: async (_: unknown, __: unknown, ctx: GraphQLContext) =>
            EquipmentService.getAll(ctx),
        users: async (_: unknown, __: unknown, { req }: GraphQLContext) => {
            if (!req.session.userId) throw new Error('Not authenticated');
            return await prisma.user.findMany({
                where: { blocked: false },
                orderBy: { name: 'asc' },
            });
        },
        cleanActions: async (
            _: unknown,
            args: { cleaningType?: string; fromDate?: string; toDate?: string },
            ctx: GraphQLContext
        ) => {
            return await CleanActionService.getAll(
                ctx,
                args.cleaningType,
                args.fromDate,
                args.toDate
            );
        },
        materials: async (_: unknown, __: unknown, ctx: GraphQLContext) => {
            return await MaterialService.getAll(ctx);
        },
        materialsCsv: async (_: unknown, __: unknown, ctx: GraphQLContext) => {
            return await MaterialService.getMaterialsCsv(ctx);
        },
        products: async (_: unknown, __: unknown, ctx: GraphQLContext) => {
            return await ProductService.getAll(ctx);
        },
        productsCsv: async (_: unknown, __: unknown, ctx: GraphQLContext) => {
            return await ProductService.getProductsCsv(ctx);
        },
        storageConditions: async (
            _: unknown,
            __: unknown,
            ctx: GraphQLContext
        ) => {
            return await StorageConditionService.getAll(ctx);
        },
        processMaps: async (
            _: unknown,
            { productId }: { productId: string },
            ctx: GraphQLContext
        ) => {
            return await ProcessMapService.getAll(productId, ctx);
        },

        orders: async (_: unknown, __: unknown, ctx: GraphQLContext) => {
            return await OrderService.getLocationOrders(ctx);
        },

        getDraft: async (_: unknown, __: unknown, ctx: GraphQLContext) => {
            return await OrderService.getDraft(ctx);
        },
        cashierDraft: async (_: unknown, __: unknown, ctx: GraphQLContext) =>
            CashierService.draft(ctx),
        cashierSales: async (
            _: unknown,
            filters: CashierSalesFilters,
            ctx: GraphQLContext
        ) => CashierService.sales(ctx, filters),

        order: async (
            _: unknown,
            { orderId }: { orderId: string },
            ctx: GraphQLContext
        ) => {
            return await OrderService.order(ctx, orderId);
        },
        myVerifiedDeliveryAddress: async (
            _: unknown,
            __: unknown,
            ctx: GraphQLContext
        ) => AddressService.getVerifiedDeliveryAddress(ctx),

        batches: async (
            _: unknown,
            args: { fromDate?: string; toDate?: string; productId?: string },
            ctx: GraphQLContext
        ) => {
            return BatchService.getAll(
                ctx,
                args.fromDate,
                args.toDate,
                args.productId
            );
        },
        certificateBatchOptions: async (
            _: unknown,
            __: unknown,
            { req }: GraphQLContext
        ) => {
            if (!req.session.userId) throw new Error('Not authenticated');
            return await prisma.batch.findMany({
                where: {
                    certificate: null,
                },
                include: {
                    product: true,
                    storageCondition: true,
                    samples: true,
                    processMap: {
                        include: {
                            parameters: true,
                            ingredients: {
                                include: { product: true, material: true },
                            },
                        },
                    },
                },
                orderBy: [{ createdAt: 'desc' }, { number: 'desc' }],
            });
        },
        certificates: async (_: unknown, __: unknown, ctx: GraphQLContext) => {
            return await CertificateService.getAll(ctx);
        },
        searchCertificates: async (
            _: unknown,
            { input }: { input: SearchCertificatesInput },
            { req }: GraphQLContext
        ) => {
            if (!req.session.userId) throw new Error('Not authenticated');

            const where: Record<string, unknown> = {};

            if (input.number !== undefined) {
                where.number = input.number;
            }

            if (input.fromDate || input.toDate) {
                const dateFilter: Record<string, Date> = {};
                if (input.fromDate) {
                    dateFilter.gte = new Date(input.fromDate);
                }
                if (input.toDate) {
                    const end = new Date(input.toDate);
                    end.setHours(23, 59, 59, 999);
                    dateFilter.lte = end;
                }
                where.createdAt = dateFilter;
            }

            const batchWhere: Record<string, unknown> = {};
            if (input.productId?.trim()) {
                batchWhere.productId = input.productId.trim();
            }
            if (input.batchNumber?.trim()) {
                const normalizedBatchNumber = input.batchNumber.trim();
                const parsedNumber = Number.parseInt(normalizedBatchNumber, 10);
                if (
                    Number.isInteger(parsedNumber) &&
                    String(parsedNumber) === normalizedBatchNumber
                ) {
                    batchWhere.number = parsedNumber;
                } else {
                    batchWhere.numberStr = {
                        contains: normalizedBatchNumber,
                    };
                }
            }

            if (Object.keys(batchWhere).length > 0) {
                where.batch = { is: batchWhere };
            }

            return await prisma.certificate.findMany({
                where,
                include: {
                    batch: {
                        include: {
                            product: true,
                            storageCondition: true,
                            samples: true,
                            processMap: {
                                include: {
                                    parameters: true,
                                    ingredients: {
                                        include: {
                                            product: true,
                                            material: true,
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
                orderBy: [{ createdAt: 'desc' }, { number: 'desc' }],
            });
        },
        nextBatchPreview: async (
            _: unknown,
            { productId }: { productId: string },
            ctx: GraphQLContext
        ) => {
            return await BatchService.getNextBatchPreview(ctx, productId);
        },
        searchSamples: async (
            _: unknown,
            {
                input,
            }: {
                input: {
                    fromDate?: string;
                    toDate?: string;
                    sampleNumber?: number;
                };
            },
            { req }: GraphQLContext
        ) => {
            if (!req.session.userId) throw new Error('Not authenticated');

            const where: Record<string, unknown> = {};

            if (input.sampleNumber) {
                where.number = input.sampleNumber;
            }

            if (input.fromDate || input.toDate) {
                const dateFilter: Record<string, Date> = {};
                if (input.fromDate) {
                    const start = new Date(input.fromDate);
                    dateFilter.gte = start;
                }
                if (input.toDate) {
                    const end = new Date(input.toDate);
                    end.setHours(23, 59, 59, 999);
                    dateFilter.lte = end;
                }
                where.createdAt = dateFilter;
            }

            return await prisma.sample.findMany({
                where,
                include: { batch: { include: { product: true } } },
                orderBy: [{ createdAt: 'desc' }, { number: 'desc' }],
            });
        },
        sessionUser: async (
            _: unknown,
            __: unknown,
            { req }: GraphQLContext
        ) => {
            const userId = req.session.userId;
            if (!userId) {
                return null;
            }

            const user = await prisma.user.findUnique({
                where: { id: userId, blocked: false },
            });
            if (!user) {
                req.session.userId = undefined;
                await new Promise<void>((resolve, reject) => {
                    req.session.save((error) => {
                        if (error) {
                            reject(error);
                            return;
                        }

                        resolve();
                    });
                });
                return null;
            }

            return user;
        },
        courier: async (_: unknown, __: unknown, ctx: GraphQLContext) =>
            CourierService.getCourier(ctx),
        courierOrders: async (_: unknown, __: unknown, ctx: GraphQLContext) =>
            CourierService.listOrders(ctx),
        courierOrder: async (
            _: unknown,
            { orderId }: { orderId: string },
            ctx: GraphQLContext
        ) => CourierService.getOrder(ctx, orderId),
        costSettings: async (_: unknown, __: unknown, ctx: GraphQLContext) => {
            return await CostSettingsService.get(ctx);
        },
        getPublicProductsWithStock: async (
            _: unknown,
            { locationId }: { locationId: string },
            ctx: GraphQLContext
        ) => {
            const products = await ProductService.getPublicProductsWithStock(
                ctx,
                locationId
            );

            // Мапим результат, чтобы "stock" был простым числом, а не вложенным объектом
            return products;
        },
        searchAddress: async (
            _: any,
            { query }: { query: string },
            ctx: GraphQLContext
        ) => await AddressService.searchAddress(ctx, query),
        estimateDelivery: async (_: any, dest: ICoords, ctx: GraphQLContext) =>
            await AddressService.estimateDelivery(ctx, dest),
    },
    Mutation: {
        setCourierAvailability: async (
            _: unknown,
            { isAvailable }: { isAvailable: boolean },
            ctx: GraphQLContext
        ) => CourierService.setAvailability(ctx, isAvailable),
        claimCourierOrder: async (
            _: unknown,
            { orderId }: { orderId: string },
            ctx: GraphQLContext
        ) => CourierService.claimOrder(ctx, orderId),
        startConversation: async (
            _: unknown,
            { input }: { input: StartConversationInput },
            ctx: GraphQLContext
        ) => CommunicationService.startConversation(ctx, input),
        createConversation: async (
            _: unknown,
            { input }: { input: CreateConversationInput },
            ctx: GraphQLContext
        ) => CommunicationService.createConversation(ctx, input),
        sendMessage: async (
            _: unknown,
            { conversationId, body }: { conversationId: string; body: string },
            ctx: GraphQLContext
        ) => CommunicationService.sendMessage(ctx, conversationId, body),
        markConversationRead: async (
            _: unknown,
            { conversationId }: { conversationId: string },
            ctx: GraphQLContext
        ) => CommunicationService.markConversationRead(ctx, conversationId),
        closeConversation: async (
            _: unknown,
            { conversationId }: { conversationId: string },
            ctx: GraphQLContext
        ) => CommunicationService.closeConversation(ctx, conversationId),
        setLocationMarketingConsent: async (
            _: unknown,
            {
                locationId,
                marketingOptIn,
            }: { locationId: string; marketingOptIn: boolean },
            ctx: GraphQLContext
        ) =>
            CommunicationService.setMarketingConsent(
                ctx,
                locationId,
                marketingOptIn
            ),
        createBroadcast: async (
            _: unknown,
            { input }: { input: CreateBroadcastInput },
            ctx: GraphQLContext
        ) => CommunicationService.createBroadcast(ctx, input),
        sendBroadcast: async (
            _: unknown,
            { campaignId }: { campaignId: string },
            ctx: GraphQLContext
        ) => CommunicationService.sendBroadcast(ctx, campaignId),
        markBroadcastRead: async (
            _: unknown,
            { campaignId }: { campaignId: string },
            ctx: GraphQLContext
        ) => CommunicationService.markBroadcastRead(ctx, campaignId),
        createMovement: async (
            _: unknown,
            { input }: { input: CreateMovementInput & { type: MovementType } },
            ctx: GraphQLContext
        ) => await MovementService.createMovement(input, ctx),
        createProductionOrder: async (
            _: unknown,
            { input }: { input: CreateProductionOrderInput },
            ctx: GraphQLContext
        ) => ProductionService.create(ctx, input),
        updateProductionOrder: async (
            _: unknown,
            { id, input }: { id: string; input: UpdateProductionOrderInput },
            ctx: GraphQLContext
        ) => ProductionService.update(ctx, id, input),
        completeProductionOrder: async (
            _: unknown,
            { id, actualQuantity }: { id: string; actualQuantity: number },
            ctx: GraphQLContext
        ) => ProductionService.complete(ctx, id, actualQuantity),
        upsertReorderPoint: async (
            _: unknown,
            { input }: { input: UpsertReorderPointInput },
            ctx: GraphQLContext
        ) => ProductionService.upsertReorderPoint(ctx, input),
        deleteReorderPoint: async (
            _: unknown,
            { id }: { id: string },
            ctx: GraphQLContext
        ) => ProductionService.deleteReorderPoint(ctx, id),
        login: async (
            _: unknown,
            {
                email,
                password,
                lang,
            }: { email: string; password: string; lang: string | undefined },
            ctx: GraphQLContext
        ) => {
            const user = await prisma.user.findUnique({
                where: { email, blocked: false },
            });
            if (!user) throw new Error('Invalid email or password');
            const valid = await bcrypt.compare(password, user.passwordHash);
            if (!valid) throw new Error('Invalid email or password');
            ctx.req.session.userId = user.id;
            ctx.userId = user.id;
            if (lang && lang !== user.lang) {
                await prisma.user.update({
                    where: { id: user.id, blocked: false },
                    data: { lang },
                });
            }
            await new Promise<void>((resolve, reject) => {
                ctx.req.session.save((error) => {
                    if (error) {
                        reject(error);
                        return;
                    }

                    resolve();
                });
            });

            return user;
        },
        requestPasswordReset: async (
            _: unknown,
            { email, lang }: { email: string; lang?: string }
        ) => {
            const user = await prisma.user.findFirst({
                where: { email: email.trim(), blocked: false },
                select: { id: true, email: true, lang: true },
            });

            if (!user) return true;

            const token = randomBytes(32).toString('hex');
            const tokenHash = createHash('sha256').update(token).digest('hex');
            const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
            await prisma.user.update({
                where: { id: user.id },
                data: {
                    passwordResetTokenHash: tokenHash,
                    passwordResetExpiresAt: expiresAt,
                },
            });

            const clientOrigin = process.env.ORIGIN_CLIENT_URL;
            if (!clientOrigin) {
                throw new Error('ORIGIN_CLIENT_URL is not configured');
            }
            const resetUrl = new URL(clientOrigin);
            resetUrl.searchParams.set('resetPassword', token);
            const language = lang ?? user.lang ?? 'en';
            resetUrl.searchParams.set('lang', language);

            const translations: Record<
                string,
                {
                    subject: string;
                    body: string;
                    tokenLabel: string;
                    linkLabel: string;
                }
            > = {
                en: {
                    subject: 'Reset your DolceForte password',
                    body: 'Use the temporary token and link below to create a new password. This token expires in 1 hour.',
                    tokenLabel: 'Temporary token',
                    linkLabel: 'Create a new password',
                },
                ru: {
                    subject: 'Сброс пароля DolceForte',
                    body: 'Используйте временный токен и ссылку ниже, чтобы создать новый пароль. Срок действия токена — 1 час.',
                    tokenLabel: 'Временный токен',
                    linkLabel: 'Создать новый пароль',
                },
                sr: {
                    subject: 'Resetovanje DolceForte lozinke',
                    body: 'Koristite privremeni token i link ispod da napravite novu lozinku. Token istice za 1 sat.',
                    tokenLabel: 'Privremeni token',
                    linkLabel: 'Napravite novu lozinku',
                },
            };
            const message = translations[language] ?? translations.en;
            await PushService.sendEmail(
                user.email,
                message.subject,
                `${message.body}\n\n${message.tokenLabel}: ${token}\n${message.linkLabel}: ${resetUrl.toString()}`
            );
            return true;
        },
        resetPassword: async (
            _: unknown,
            { token, password }: { token: string; password: string }
        ) => {
            if (password.length < 8) {
                throw new Error('Password must be at least 8 characters');
            }

            const tokenHash = createHash('sha256').update(token).digest('hex');
            const passwordHash = await bcrypt.hash(password, 10);
            const result = await prisma.user.updateMany({
                where: {
                    passwordResetTokenHash: tokenHash,
                    passwordResetExpiresAt: { gt: new Date() },
                    blocked: false,
                },
                data: {
                    passwordHash,
                    passwordResetTokenHash: null,
                    passwordResetExpiresAt: null,
                },
            });
            if (result.count !== 1) {
                throw new Error('Password reset token is invalid or expired');
            }
            return true;
        },
        createUser: async (
            _: unknown,
            { input }: { input: CreateUserInput },
            { req }: GraphQLContext
        ) => {
            const entityType = input.entityType ?? 'INDIVIDUAL';
            const needsLegalEntityData = entityType === 'LEGAL_ENTITY';
            const requiredLegalEntityFields: Array<
                keyof Pick<CreateUserInput, 'pib' | 'mbr' | 'account' | 'bank'>
            > = ['pib', 'mbr', 'account', 'bank'];

            if (needsLegalEntityData) {
                const missing = requiredLegalEntityFields.filter((field) => {
                    const value = input[field];
                    return !value || value.trim().length === 0;
                });

                if (missing.length > 0) {
                    throw new Error(
                        `Missing required legal entity fields: ${missing.join(', ')}`
                    );
                }
            }

            const { password, ...userData } = input;
            const passwordHash = await bcrypt.hash(password, 10);
            const data = {
                ...userData,
                entityType,
                passwordHash,
            };

            const user = await prisma.user.create({
                data,
            });

            req.session.userId = user.id;
            await new Promise<void>((resolve, reject) => {
                req.session.save((error) => {
                    if (error) {
                        reject(error);
                        return;
                    }

                    resolve();
                });
            });

            return user;
        },
        setUserLanguage: async (
            _: unknown,
            { lang }: { lang: string },
            ctx: GraphQLContext
        ) => {
            await authorize(ctx);
            if (!ctx.userId) throw Error('User id is empty');
            return await prisma.user.update({
                where: { id: ctx.userId, blocked: false },
                data: { lang },
            });
        },
        updateSessionUser: async (
            _: unknown,
            { input }: { input: UpdateSessionUserInput },
            { req }: GraphQLContext
        ) => {
            const userId = req.session.userId;
            if (!userId) {
                throw new Error('Not authenticated');
            }

            const entityType = input.entityType ?? 'INDIVIDUAL';
            const requiredLegalEntityFields: Array<
                keyof Pick<
                    UpdateSessionUserInput,
                    'pib' | 'mbr' | 'account' | 'bank'
                >
            > = ['pib', 'mbr', 'account', 'bank'];

            if (entityType === 'LEGAL_ENTITY') {
                const missing = requiredLegalEntityFields.filter((field) => {
                    const value = input[field];
                    return !value || value.trim().length === 0;
                });

                if (missing.length > 0) {
                    throw new Error(
                        `Missing required legal entity fields: ${missing.join(', ')}`
                    );
                }
            }

            const updateData = {
                name: input.name,
                fullName: input.fullName,
                entityType,
                email: input.email,
                phone: input.phone || null,
                pib: entityType === 'LEGAL_ENTITY' ? input.pib || null : null,
                mbr: entityType === 'LEGAL_ENTITY' ? input.mbr || null : null,
                account:
                    entityType === 'LEGAL_ENTITY'
                        ? input.account || null
                        : null,
                bank: entityType === 'LEGAL_ENTITY' ? input.bank || null : null,
                pushSubscription: input.pushSubscription,
            } as any;

            return await prisma.user.update({
                where: { id: userId },
                data: updateData,
            });
        },
        savePushSubscription: async (
            _: unknown,
            { subscription }: { subscription: unknown },
            ctx: GraphQLContext
        ) => PushService.saveSubscription(ctx, subscription),
        removePushSubscription: async (
            _: unknown,
            { endpoint }: { endpoint: string },
            ctx: GraphQLContext
        ) => PushService.removeSubscription(ctx, endpoint),
        verifyDeliveryAddress: async (
            _: unknown,
            {
                address,
                lat,
                lon,
            }: { address: string; lat: number; lon: number },
            ctx: GraphQLContext
        ) => AddressService.verifyDeliveryAddress(ctx, address, { lat, lon }),
        sendContactMessage: async (
            _: unknown,
            { input }: { input: SendContactMessageInput }
        ) => {
            const name = input.name.trim();
            const subject = input.subject.trim();
            const message = input.message.trim();
            const email = input.email?.trim();
            const phone = input.phone?.trim();

            if (!name) {
                throw new Error('Name is required');
            }

            if (!subject) {
                throw new Error('Subject is required');
            }

            if (!message) {
                throw new Error('Message is required');
            }

            if (!email && !phone) {
                throw new Error('Provide at least email or phone');
            }

            await PushService.sendContactEmail({
                type: input.type,
                name,
                email,
                phone,
                subject,
                message,
            });

            return true;
        },
        publishProduct: async (
            _: unknown,
            { productId }: { productId: string },
            ctx: GraphQLContext
        ) => {
            return await ProductService.publish(ctx, productId, true);
        },
        hideProduct: async (
            _: unknown,
            { productId }: { productId: string },
            ctx: GraphQLContext
        ) => {
            return await ProductService.publish(ctx, productId, false);
        },
        createEquipment: async (
            _: unknown,
            { input }: { input: CreateEquipmentInput },
            ctx: GraphQLContext
        ) => {
            return await EquipmentService.create(input, ctx);
        },
        updateEquipment: async (
            _: unknown,
            { id, input }: { id: string; input: UpdateEquipmentInput },
            ctx: GraphQLContext
        ) => {
            return await EquipmentService.update(id, input, ctx);
        },
        deleteEquipment: async (
            _: unknown,
            { id }: { id: string },
            ctx: GraphQLContext
        ) => {
            return await EquipmentService.delete(id, ctx);
        },
        createCleanAction: async (
            _: unknown,
            { input }: { input: CreateCleanActionInput },
            ctx: GraphQLContext
        ) => {
            return await CleanActionService.create(input, ctx);
        },
        createMaterial: async (
            _: unknown,
            { input }: { input: CreateMaterialInput },
            ctx: GraphQLContext
        ) => {
            return await MaterialService.create(input, ctx);
        },
        updateMaterial: async (
            _: unknown,
            { id, input }: { id: string; input: UpdateMaterialInput },
            ctx: GraphQLContext
        ) => {
            return await MaterialService.update(id, input, ctx);
        },
        deleteMaterial: async (
            _: unknown,
            { id }: { id: string },
            ctx: GraphQLContext
        ) => {
            return await MaterialService.delete(id, ctx);
        },
        importMaterialsCsv: async (
            _: unknown,
            args: { csv: string; overwriteExisting?: boolean },
            ctx: GraphQLContext
        ) => {
            return await MaterialService.importCsv(
                args.csv,
                !!args.overwriteExisting,
                ctx
            );
        },
        createProduct: async (
            _: unknown,
            { input }: { input: CreateProductInput },
            ctx: GraphQLContext
        ) => {
            return await ProductService.create(input, ctx);
        },
        updateProduct: async (
            _: unknown,
            { id, input }: { id: string; input: UpdateProductInput },
            ctx: GraphQLContext
        ) => {
            return await ProductService.update(id, input, ctx);
        },
        importProductsCsv: async (
            _: unknown,
            args: { csv: string; overwriteExisting?: boolean },
            ctx: GraphQLContext
        ) => {
            return await ProductService.importCsv(
                args.csv,
                !!args.overwriteExisting,
                ctx
            );
        },
        createProcessMap: async (
            _: unknown,
            { input }: { input: CreateProcessMapInput },
            ctx: GraphQLContext
        ) => {
            return await ProcessMapService.create(input, ctx);
        },
        updateProcessMap: async (
            _: unknown,
            { id, input }: { id: string; input: UpdateProcessMapInput },
            ctx: GraphQLContext
        ) => {
            return await ProcessMapService.update(id, input, ctx);
        },
        createBatch: async (
            _: unknown,
            { input }: { input: CreateBatchInput },
            cnt: GraphQLContext
        ) => {
            const product = await prisma.product.findUnique({
                where: {
                    id: input.productId,
                },
                include: {
                    variants: true,
                },
            });
            if (!product)
                throw Error(
                    `Create batch product id = "${input.productId}" not found`
                );
            const variant = product.variants.find(
                (v) =>
                    (v.label === 'string'
                        ? v.label
                        : (v.label as any)?.default) === input.variantLabel
            );
            if (!variant && input.variantLabel)
                throw Error(
                    `Create Create batch product id = "${input.productId}" with wrong variantLabel`
                );
            return await prisma.$transaction(async (tx) => {
                // Передаем tx в каждую функцию
                const batch = await BatchService.create(input, cnt, tx);
                await MovementService.create(
                    {
                        type: MovementType.PRODUCTION,
                        productId: input.productId,
                        batchId: batch.id,
                        quantity: Math.trunc(
                            input.nettoWeight /
                                (variant?.weight
                                    ? variant?.weight
                                    : product.standardDose)
                        ),
                        locationId: cnt.locationId!,
                        variantId: variant?.id,
                        variantLabel: input.variantLabel,
                    },
                    cnt,
                    tx
                );

                return batch;
            });
        },
        updateBatch: async (
            _: unknown,
            { id, input }: { id: string; input: UpdateBatchInput },
            cnt: GraphQLContext
        ) => {
            return await BatchService.update(id, input, cnt);
        },
        updateSample: async (
            _: unknown,
            {
                id,
                input,
            }: {
                id: string;
                input: { result?: string; note?: string; studyAt?: string };
            },
            { req }: GraphQLContext
        ) => {
            if (!req.session.userId) throw new Error('Not authenticated');

            const data: Record<string, unknown> = {};

            if (input.result !== undefined) {
                data.result = input.result.trim() || null;
            }

            if (input.note !== undefined) {
                data.note = input.note.trim() || null;
            }

            if (input.studyAt !== undefined) {
                data.studyAt = input.studyAt ? new Date(input.studyAt) : null;
            }

            if (Object.keys(data).length === 0) {
                throw new Error('No fields provided for update');
            }

            return await prisma.sample.update({
                where: { id },
                data,
                include: {
                    batch: { include: { product: true } },
                },
            });
        },
        createCertificate: async (
            _: unknown,
            { input }: { input: CreateCertificateInput },
            ctx: GraphQLContext
        ) => {
            return await CertificateService.create(input, ctx);
        },
        updateCertificate: async (
            _: unknown,
            { id, input }: { id: string; input: UpdateCertificateInput },
            ctx: GraphQLContext
        ) => {
            return await CertificateService.update(id, input, ctx);
        },
        generateCertificateDocument: async (
            _: unknown,
            { id }: { id: string },
            ctx: GraphQLContext
        ) => {
            return await CertificateService.generateDocument(id, ctx);
        },
        updateCostSettings: async (
            _: unknown,
            { input }: { input: Record<string, unknown> },
            ctx: GraphQLContext
        ) => {
            return await CostSettingsService.update(input, ctx);
        },
        createOrder: async (
            _: unknown,
            { input }: { input: CreateOrderInput },
            ctx: GraphQLContext
        ) => {
            return OrderService.Draft(input, ctx);
        },

        draft: async (
            _: unknown,
            { input }: { input: CreateOrderInput },
            ctx: GraphQLContext
        ) => {
            return OrderService.Draft(input, ctx);
        },
        openCashierSale: async (_: unknown, __: unknown, ctx: GraphQLContext) =>
            CashierService.openSale(ctx),
        updateCashierCart: async (
            _: unknown,
            {
                orderId,
                products,
            }: { orderId: string; products: CashierProductInput[] },
            ctx: GraphQLContext
        ) => CashierService.updateCart(ctx, orderId, products),
        cancelCashierSale: async (
            _: unknown,
            { orderId }: { orderId: string },
            ctx: GraphQLContext
        ) => CashierService.cancelSale(ctx, orderId),
        completeCashierSale: async (
            _: unknown,
            {
                orderId,
                paymentMethod,
            }: { orderId: string; paymentMethod: string },
            ctx: GraphQLContext
        ) => CashierService.completeSale(ctx, orderId, paymentMethod),

        sendOrderByEmail: async (
            _: unknown,
            { input }: { input: SendOrderInput },
            ctx: GraphQLContext
        ) => {
            const { req } = ctx;
            const customerName = input.customerName.trim();
            const customerEmail = input.customerEmail.trim();
            const customerPhone = input.customerPhone.trim();
            const shippingMethod = input.shippingMethod.trim();
            const paymentMethod = input.paymentMethod.trim();
            const isPickup = shippingMethod === 'PICKUP';
            const customerDeliveryAddress = isPickup
                ? null
                : input.customerDeliveryAddress?.trim() || null;
            const note = input.note?.trim();

            if (!customerName || !customerEmail || !customerPhone) {
                throw new Error('Customer name, email and phone are required');
            }

            const draftOrder = await OrderService.getCustomerDraft(
                ctx,
                input.orderId
            );
            if (
                !draftOrder.products.length ||
                !Number.isFinite(draftOrder.totalPrice) ||
                draftOrder.totalPrice <= 0
            ) {
                throw new Error('Order total must be greater than 0');
            }

            const locationId = ctx.locationId;
            if (!locationId) {
                throw new Error('Location context is required');
            }
            const location = await prisma.location.findUnique({
                where: { id: locationId },
                select: {
                    name: true,
                    availablePaymentMethods: true,
                    availableShippingMethods: true,
                    currencySymbol: true,
                },
            });
            if (!location) throw new Error('Location not found');

            const allowedPaymentMethods = getConfiguredCheckoutMethods(
                location.availablePaymentMethods,
                CHECKOUT_PAYMENT_METHODS
            );
            const allowedShippingMethods = getConfiguredCheckoutMethods(
                location.availableShippingMethods,
                CHECKOUT_SHIPPING_METHODS
            );
            if (!allowedPaymentMethods.includes(paymentMethod)) {
                throw new Error(
                    'Payment method is not available at this location'
                );
            }
            if (!allowedShippingMethods.includes(shippingMethod)) {
                throw new Error(
                    'Shipping method is not available at this location'
                );
            }

            const sessionUserId = req.session.userId;
            const sessionUser = sessionUserId
                ? await prisma.user.findUnique({
                      where: { id: sessionUserId, blocked: false },
                  })
                : null;
            if (!sessionUser)
                throw new Error('Authenticated customer not found');
            if (
                paymentMethod === 'BANK_TRANSFER_7_DAYS' &&
                sessionUser.entityType !== 'LEGAL_ENTITY'
            ) {
                throw new Error(
                    'Deferred bank transfer is available only to legal entities'
                );
            }

            let deliveryEstimate: Awaited<
                ReturnType<typeof AddressService.estimateForOrder>
            > | null = null;
            let deliveryCoordinates: { lat: number; lon: number } | null = null;
            let deliveryFee = 0;
            if (!isPickup) {
                if (!customerDeliveryAddress) {
                    throw new Error(
                        'Delivery address is required for courier delivery'
                    );
                }
                const deliveryLat = input.deliveryLat;
                const deliveryLon = input.deliveryLon;
                if (
                    typeof deliveryLat !== 'number' ||
                    !Number.isFinite(deliveryLat) ||
                    deliveryLat < -90 ||
                    deliveryLat > 90 ||
                    typeof deliveryLon !== 'number' ||
                    !Number.isFinite(deliveryLon) ||
                    deliveryLon < -180 ||
                    deliveryLon > 180
                ) {
                    throw new Error('Delivery coordinates are invalid');
                }
                deliveryCoordinates = { lat: deliveryLat, lon: deliveryLon };
                deliveryEstimate = await AddressService.estimateForOrder(
                    ctx,
                    customerDeliveryAddress,
                    { lat: deliveryLat, lon: deliveryLon }
                );
                deliveryFee = deliveryEstimate.deliveryCost ?? NaN;
                if (!Number.isFinite(deliveryFee) || deliveryFee < 0) {
                    throw new Error(
                        'Delivery tariff is not configured for this location'
                    );
                }
            }

            const orderLines = draftOrder.products.map((item, index) => {
                const lineTotal = item.price ?? 0;
                const unitPrice =
                    item.quantity > 0 ? lineTotal / item.quantity : 0;
                const productName = new MLString(
                    item.product?.name as IMLString
                ).toString();
                return [
                    `${index + 1}. ${productName}`,
                    item.variantLabel
                        ? `   variation: ${item.variantLabel}`
                        : null,
                    `   qty: ${item.quantity}`,
                    `   unit price: ${unitPrice.toFixed(2)} din`,
                    `   line total: ${lineTotal.toFixed(2)} din`,
                ]
                    .filter(Boolean)
                    .join('\n');
            });

            await PushService.sendNewOrderEmail({
                customerName,
                customerEmail,
                customerPhone,
                deliveryAddress:
                    customerDeliveryAddress ?? `Pickup at ${location.name}`,
                paymentMethod,
                shippingMethod,
                distanceMeters: deliveryEstimate?.distanceMeters ?? null,
                deliveryCost: deliveryFee,
                currencySymbol:
                    deliveryEstimate?.currencySymbol ?? location.currencySymbol,
                sessionUserId: sessionUser?.id,
                sessionUserEntityType: sessionUser?.entityType,
                orderLines,
                productsSubtotal: draftOrder.totalPrice,
                note,
            });

            await OrderService.confirmCustomerDraft(ctx, input.orderId, {
                customerName,
                customerEmail,
                customerPhone,
                customerDeliveryAddress,
                deliveryLat: deliveryCoordinates?.lat,
                deliveryLon: deliveryCoordinates?.lon,
                deliveryFee,
                paymentMethod,
                shippingMethod,
                note,
            });

            return true;
        },
        startOrderProduction: async (
            _: unknown,
            { orderId }: { orderId: string },
            ctx: GraphQLContext
        ) => {
            const order = await OrderService.startProduction(ctx, orderId);
            return {
                order,
                ...(await PushService.notifyCustomerOrderStatus(
                    order,
                    'accepted'
                )),
            };
        },
        markOrderReady: async (
            _: unknown,
            { orderId }: { orderId: string },
            ctx: GraphQLContext
        ) => {
            const order = await OrderService.markReady(ctx, orderId);
            return {
                order,
                ...(await PushService.notifyCustomerOrderStatus(
                    order,
                    'ready'
                )),
            };
        },
        dispatchOrder: async (
            _: unknown,
            { orderId }: { orderId: string },
            ctx: GraphQLContext
        ) => {
            const order = await OrderService.dispatchOrder(ctx, orderId);
            await CourierService.notifyAvailableCouriers(ctx, order.id);
            return {
                order,
                ...(await PushService.notifyCustomerOrderStatus(
                    order,
                    'shipped'
                )),
            };
        },
        markOrderDelivered: async (
            _: unknown,
            { orderId }: { orderId: string },
            ctx: GraphQLContext
        ) => {
            const order = await OrderService.markOrderDelivered(ctx, orderId);
            return {
                order,
                staffNotified:
                    await PushService.notifyLocationStaffOrderDelivered(
                        ctx,
                        order
                    ),
            };
        },
        completeOrder: async (
            _: unknown,
            { orderId }: { orderId: string },
            ctx: GraphQLContext
        ) => ({
            order: await OrderService.completeOrder(ctx, orderId),
        }),
        cancelOrder: async (
            _: unknown,
            { orderId }: { orderId: string },
            ctx: GraphQLContext
        ) => {
            const order = await OrderService.cancelOrder(ctx, orderId);
            return {
                order,
                ...(await PushService.notifyCustomerOrderStatus(
                    order,
                    'cancelled'
                )),
            };
        },
        blockLocation: async (_: unknown, __: unknown, ctx: GraphQLContext) =>
            await CompanyService.blockLocation(ctx),
        unblockLocation: async (_: unknown, __: unknown, ctx: GraphQLContext) =>
            await CompanyService.blockLocation(ctx, false),
        pauseLocation: async (
            _: unknown,
            { pausedUntil }: { pausedUntil?: string | null },
            ctx: GraphQLContext
        ) =>
            CompanyService.pauseLocation(
                ctx,
                pausedUntil ? new Date(pausedUntil) : null
            ),
        resumeLocation: async (_: unknown, __: unknown, ctx: GraphQLContext) =>
            CompanyService.resumeLocation(ctx),
    },
    ProductionOrder: {
        canManage: (
            order: { locationId: string },
            _: unknown,
            ctx: GraphQLContext
        ) => ctx.locationId === order.locationId,
    },
    ReorderPoint: {
        availableQuantity: (point: {
            locationId: string;
            productId: string;
            variantId?: string | null;
            variantLabel: string;
        }) =>
            ProductionService.availableQuantity(
                point.locationId,
                point.productId,
                point.variantLabel,
                point.variantId
            ),
        activeProductionQuantity: (point: {
            locationId: string;
            productId: string;
            variantId?: string | null;
            variantLabel: string;
        }) =>
            ProductionService.activeProductionQuantity(
                point.locationId,
                point.productId,
                point.variantLabel,
                point.variantId
            ),
        needsReplenishment: async (point: {
            locationId: string;
            productId: string;
            variantId?: string | null;
            variantLabel: string;
            minQuantity: number;
        }) => {
            const available = await ProductionService.availableQuantity(
                point.locationId,
                point.productId,
                point.variantLabel,
                point.variantId
            );
            const active = await ProductionService.activeProductionQuantity(
                point.locationId,
                point.productId,
                point.variantLabel,
                point.variantId
            );
            return available + active < point.minQuantity;
        },
    },
    User: {
        courier: async (
            user: { id: string },
            _: unknown,
            ctx: GraphQLContext
        ) =>
            ctx.prisma.courier.findUnique({
                where: { userId: user.id },
            }),
        staffAccess: (user: { id: string }, _: unknown, ctx: GraphQLContext) =>
            ctx.userId === user.id
                ? CompanyService.hasStaffAccess(ctx, user.id)
                : false,
        createdAt: (user: { createdAt: Date | string }) => {
            return new Date(user.createdAt).toISOString();
        },
        updatedAt: (user: { updatedAt: Date | string }) => {
            return new Date(user.updatedAt).toISOString();
        },
    },
    Order: {
        location: async (
            order: {
                location?: unknown;
                locationId: string;
            },
            _: unknown,
            ctx: GraphQLContext
        ) =>
            order.location ??
            ctx.prisma.location.findUniqueOrThrow({
                where: { id: order.locationId },
            }),
    },
    Movement: {
        createdAt: (user: { createdAt: Date | string }) => {
            return new Date(user.createdAt).toISOString();
        },
    },
    Conversation: {
        messages: (
            parent: { id: string },
            {
                first,
                before,
            }: { first?: number | null; before?: string | null },
            ctx: GraphQLContext
        ) => CommunicationService.messages(ctx, parent.id, first, before),
    },
    BroadcastCampaign: {
        recipientsCount: async (
            campaign: { id: string; _count?: { recipients: number } },
            _: unknown,
            ctx: GraphQLContext
        ) => {
            if (campaign._count) return campaign._count.recipients;
            return ctx.prisma.broadcastRecipient.count({
                where: { campaignId: campaign.id },
            });
        },
    },
    Company: {
        createdAt: (c: { createdAt: Date }) => {
            return new Date(c.createdAt).toISOString();
        },
        updatedAt: (c: { updatedAt: Date }) => {
            return new Date(c.updatedAt).toISOString();
        },
        locations: (c: { locations: ILocation[] }) => {
            return c.locations.map((l) => ({
                ...l,
                availablePaymentMethods: getConfiguredCheckoutMethods(
                    l.availablePaymentMethods,
                    CHECKOUT_PAYMENT_METHODS
                ),
                availableShippingMethods: getConfiguredCheckoutMethods(
                    l.availableShippingMethods,
                    CHECKOUT_SHIPPING_METHODS
                ),
                createdAt: l.createdAt
                    ? new Date(l.createdAt).toISOString()
                    : null,
                updatedAt: l.updatedAt
                    ? new Date(l.updatedAt).toISOString()
                    : null,
            }));
        },
    },
    Location: {
        availablePaymentMethods: (location: {
            availablePaymentMethods?: unknown;
        }) =>
            getConfiguredCheckoutMethods(
                location.availablePaymentMethods,
                CHECKOUT_PAYMENT_METHODS
            ),
        availableShippingMethods: (location: {
            availableShippingMethods?: unknown;
        }) =>
            getConfiguredCheckoutMethods(
                location.availableShippingMethods,
                CHECKOUT_SHIPPING_METHODS
            ),
    },
    Equipment: {
        createdAt: (e: { createdAt: Date | string }) =>
            new Date(e.createdAt).toISOString(),
        updatedAt: (e: { updatedAt: Date | string }) =>
            new Date(e.updatedAt).toISOString(),
    },
    CleanAction: {
        equipment: (parent: { equipmend: unknown }) => parent.equipmend,
        performer: (parent: { performer: unknown }) => parent.performer,
        supervisor: (parent: { supervisor: unknown }) => parent.supervisor,
        createdAt: (parent: { createdAt: Date | string }) =>
            new Date(parent.createdAt).toISOString(),
        updatedAt: (parent: { updatedAt: Date | string }) =>
            new Date(parent.updatedAt).toISOString(),
    },
    Material: {
        createdAt: (material: { createdAt: Date | string }) =>
            new Date(material.createdAt).toISOString(),
        updatedAt: (material: { updatedAt: Date | string }) =>
            new Date(material.updatedAt).toISOString(),
    },
    Product: {
        createdAt: (product: { createdAt: Date | string }) =>
            new Date(product.createdAt).toISOString(),
        updatedAt: (product: { updatedAt: Date | string }) =>
            new Date(product.updatedAt).toISOString(),
    },
    StorageCondition: {
        createdAt: (storageCondition: { createdAt: Date | string }) =>
            new Date(storageCondition.createdAt).toISOString(),
        updatedAt: (storageCondition: { updatedAt: Date | string }) =>
            new Date(storageCondition.updatedAt).toISOString(),
    },
    ProcessMap: {
        variant: (processMap: {
            variant?: unknown;
            variantId?: string | null;
        }) => {
            if (processMap.variant !== undefined) return processMap.variant;
            if (!processMap.variantId) return null;
            return prisma.productVariant.findUnique({
                where: { id: processMap.variantId },
            });
        },
        createdAt: (pm: { createdAt: Date | string }) =>
            new Date(pm.createdAt).toISOString(),
        updatedAt: (pm: { updatedAt: Date | string }) =>
            new Date(pm.updatedAt).toISOString(),
    },
    Batch: {
        product: (batch: { product: unknown }) => batch.product,
        storageCondition: (batch: { storageCondition: unknown }) =>
            batch.storageCondition,
        processMap: (batch: { processMap?: unknown }) =>
            batch.processMap ?? null,
        samples: (batch: { samples?: unknown[] }) => batch.samples ?? [],
        certificate: (batch: { certificate?: unknown }) =>
            batch.certificate ?? null,
        createdAt: (batch: { createdAt: Date | string }) =>
            new Date(batch.createdAt).toISOString(),
        updatedAt: (batch: { updatedAt: Date | string }) =>
            new Date(batch.updatedAt).toISOString(),
    },
    Certificate: {
        batch: (certificate: { batch: unknown }) => certificate.batch,
        createdAt: (certificate: { createdAt: Date | string }) =>
            new Date(certificate.createdAt).toISOString(),
        updatedAt: (certificate: { updatedAt: Date | string }) =>
            new Date(certificate.updatedAt).toISOString(),
    },
    CertificateBatchOption: {
        product: (batch: { product: unknown }) => batch.product,
        storageCondition: (batch: { storageCondition: unknown }) =>
            batch.storageCondition,
        processMap: (batch: { processMap?: unknown }) =>
            batch.processMap ?? null,
        samples: (batch: { samples?: unknown[] }) => batch.samples ?? [],
        createdAt: (batch: { createdAt: Date | string }) =>
            new Date(batch.createdAt).toISOString(),
    },
    Sample: {
        createdAt: (sample: { createdAt: Date | string }) =>
            new Date(sample.createdAt).toISOString(),
        updatedAt: (sample: { updatedAt: Date | string }) =>
            new Date(sample.updatedAt).toISOString(),
        studyAt: (sample: { studyAt?: Date | string | null }) =>
            sample.studyAt ? new Date(sample.studyAt).toISOString() : null,
    },
};

const app = express();
const port = process.env.PORT || 5000;

const configuredOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

const allowedOrigins =
    configuredOrigins.length > 0
        ? configuredOrigins
        : [
              'http://localhost:3000',
              'http://127.0.0.1:3000',
              'http://localhost:5173',
              'http://127.0.0.1:5173',
              'http://www.dolceforte.rs',
              'https://dolceforte.rs',
              'http://dolceforte.local',
              'http://www.dolceforte.local',
          ];

const corsOptions: CorsOptions = {
    origin(origin, callback) {
        // Allow same-origin or non-browser requests (e.g. curl/Postman without Origin).
        if (!origin || allowedOrigins.includes(origin)) {
            callback(null, true);
            return;
        }

        callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
        'Content-Type',
        'Authorization',
        'df-company-id',
        'df-location-id',
    ],
    exposedHeaders: ['Content-Disposition', 'Content-Type', 'Content-Length'],
    optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
//
//app.use(cors({ origin: '*' }));
app.use(express.json());

//app.enable('trust proxy');

app.use(
    session({
        name: 'dolceforte.sid',
        secret: process.env.SESSION_SECRET || 'dev-session-secret-change-me',
        resave: false,
        saveUninitialized: false,
        rolling: true,
        cookie: {
            httpOnly: true,
            sameSite: 'lax',
            //sameSite: 'none',
            secure: process.env.NODE_ENV === 'production',
            //secure: false,
            maxAge: SESSION_TTL_MS,
        },
    })
);
app.get('/', (req, res) => {
    res.json({ message: 'DolceForte API' });
});

app.get('/certificates/:id/document', async (req, res) => {
    if (!req.session.userId) {
        res.status(401).json({ error: 'Not authenticated' });
        return;
    }

    try {
        const { fileName, mimeType, fileBuffer } =
            await CertificateService.buildCertificateDocumentPayload(
                req.params.id
            );

        res.setHeader('Content-Type', mimeType);
        res.setHeader('Content-Length', String(fileBuffer.length));
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader(
            'Content-Disposition',
            `attachment; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`
        );
        res.status(200).send(fileBuffer);
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message === 'Certificate not found') {
            res.status(404).json({ error: message });
            return;
        }

        console.error('Failed to generate certificate document', error);
        res.status(500).json({
            error: 'Failed to generate certificate document',
        });
    }
});

const upload = multer({ dest: 'public/uploads/' });

app.post('/api/upload-image', upload.single('image'), async (req, res) => {
    if (!req.file) {
        res.status(400).json({ error: 'Изображение не передано' });
        return;
    }

    const originalPath = req.file.path;
    const originalUrl = `/uploads/${req.file.filename}`;
    const thumbnailFilename = `thumb-${req.file.filename}.webp`;
    const thumbnailPath = path.join('public', 'uploads', thumbnailFilename);

    try {
        await sharp(originalPath)
            .rotate()
            .resize({
                width: 640,
                height: 640,
                fit: 'inside',
                withoutEnlargement: true,
            })
            .webp({ quality: 82 })
            .toFile(thumbnailPath);

        res.json({
            url: originalUrl,
            thumbnailUrl: `/uploads/${thumbnailFilename}`,
        });
    } catch (error) {
        console.error('Не удалось создать миниатюру:', error);
        res.status(500).json({ error: 'Не удалось обработать изображение' });
    }
});

app.use('/uploads', express.static('public/uploads'));

export default app;
const schemaString = fs.readFileSync(
    path.join(import.meta.dirname, 'schema.graphql'),
    'utf8'
);
const typeDefs = gql`
    ${schemaString}
`;
const server = new ApolloServer({
    typeDefs,
    resolvers,
    formatError: (formattedError, error) => {
        console.log('ERROR raised', JSON.stringify(error));
        return formattedError;
    },
});

(async () => {
    try {
        await prisma.$connect();
        console.log('Prisma connected');
    } catch (error) {
        console.error(
            'Prisma failed to start. Check DATABASE_URL and DB availability.'
        );
        console.error(error);
        process.exit(1);
    }

    await server.start();

    app.use(
        '/graphql',
        expressMiddleware(server, {
            context: async ({ req, res }): Promise<GraphQLContext> => {
                const getHeader = (
                    header: string | string[] | undefined
                ): string | undefined => {
                    return Array.isArray(header) ? header[0] : header;
                };
                return {
                    req,
                    res,
                    prisma,
                    companyId: getHeader(req.headers['df-company-id']),
                    locationId: getHeader(req.headers['df-location-id']),
                    userId: req.session.userId,
                };
            },
        })
    );

    app.listen(port, () => {
        console.log(`Server running on port ${port}`);
        console.log(`GraphQL playground at http://localhost:${port}/graphql`);
    });
})();
