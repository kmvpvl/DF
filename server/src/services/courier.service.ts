import { Prisma, OrderStatus } from '@prisma/client';
import type { GraphQLContext } from '../index.js';
import type { ICourier } from '@df/types/courier';
import { AddressService } from './address.service.js';
import { PushService } from './push.service.js';
import type { IPushMessage } from '@df/types/pushes';

function coords(value: unknown): { lat: number; lon: number } | null {
    if (!value || typeof value !== 'object') return null;
    const record = value as Record<string, unknown>;
    const lat = typeof record.lat === 'number' ? record.lat : null;
    const lon =
        typeof record.lon === 'number'
            ? record.lon
            : typeof record.lng === 'number'
              ? record.lng
              : null;
    return lat !== null && lon !== null ? { lat, lon } : null;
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

export class CourierService {
    private static async requireCourier(ctx: GraphQLContext) {
        const userId = ctx.req.session.userId;
        if (!userId) throw new Error('Not authenticated');
        const courier = await ctx.prisma.courier.findUnique({
            where: { userId },
        });
        if (!courier) throw new Error('Courier profile not found');
        return courier;
    }

    static async getCourier(ctx: GraphQLContext): Promise<ICourier> {
        const courier = await this.requireCourier(ctx);
        return courier as unknown as ICourier;
    }

    static async setAvailability(ctx: GraphQLContext, isAvailable: boolean) {
        const courier = await this.requireCourier(ctx);
        return await ctx.prisma.courier.update({
            where: { id: courier.id },
            data: { isAvailable },
        });
    }

    static async listOrders(ctx: GraphQLContext) {
        const courier = await this.requireCourier(ctx);
        return await ctx.prisma.order.findMany({
            where: {
                OR: [
                    { courierId: courier.id },
                    { courierId: null, status: OrderStatus.SHIPPED },
                ],
            },
            include: {
                location: true,
                products: { include: { product: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
    }

    static async getOrder(ctx: GraphQLContext, orderId: string) {
        const courier = await this.requireCourier(ctx);
        return await ctx.prisma.order.findFirst({
            where: {
                id: orderId,
                OR: [
                    { courierId: courier.id },
                    { courierId: null, status: OrderStatus.SHIPPED },
                ],
            },
            include: {
                location: true,
                products: { include: { product: true } },
            },
        });
    }

    static async claimOrder(ctx: GraphQLContext, orderId: string) {
        const courier = await this.requireCourier(ctx);
        const claimed = await ctx.prisma.order.updateMany({
            where: {
                id: orderId,
                courierId: null,
                status: OrderStatus.SHIPPED,
            },
            data: { courierId: courier.id },
        });
        if (claimed.count !== 1) {
            throw new Error('This order is no longer available');
        }
        return await ctx.prisma.order.findUnique({
            where: { id: orderId },
            include: {
                location: true,
                products: { include: { product: true } },
            },
        });
    }

    static async notifyAvailableCouriers(
        ctx: GraphQLContext,
        orderId: string
    ): Promise<number> {
        const order = await ctx.prisma.order.findFirst({
            where: { id: orderId },
            include: { location: true },
        });
        if (!order) return 0;
        const pickup = coords(order.location.location);
        const delivery = coords(order.deliveryLocation);
        if (!pickup || !delivery) return 0;

        const couriers = await ctx.prisma.courier.findMany({
            where: { isAvailable: true },
            include: { user: true },
        });
        const origin = process.env.ORIGIN_CLIENT_URL?.replace(/\/+$/, '');
        if (!origin) throw new Error('ORIGIN_CLIENT_URL is not configured');

        let notified = 0;
        for (const courier of couriers) {
            const base = coords(courier.baseLocation);
            if (!base) continue;
            const [pickupRoute, deliveryRoute] = await Promise.all([
                AddressService.estimateRouteBetween(base, pickup),
                AddressService.estimateRouteBetween(base, delivery),
            ]);
            const radiusMeters = courier.maxDeliveryRadiusKm * 1000;
            if (
                pickupRoute.distanceMeters <= radiusMeters &&
                deliveryRoute.distanceMeters <= radiusMeters
            ) {
                notified += 1;
                const destination = `/courier/Orders/${encodeURIComponent(order.id)}`;
                const push: IPushMessage = {
                    title: {
                        default: `New delivery: ${order.number}`,
                        ts: {
                            sr: `Nova dostava: ${order.number}`,
                            ru: `Новая доставка: ${order.number}`,
                        },
                    },
                    body: {
                        default: 'An available order is waiting for a courier.',
                        ts: {
                            sr: 'Dostupan je novi poziv za dostavu.',
                            ru: 'Новый заказ доступен курьеру.',
                        },
                    },
                };
                await Promise.all([
                    courier.user.email
                        ? PushService.sendEmail(
                              courier.user.email,
                              `New delivery: ${order.number}`,
                              `A new delivery is available.\n\nOpen: ${origin}${destination}`
                          )
                        : Promise.resolve(),
                    hasPushSubscription(courier.user.pushSubscription)
                        ? PushService.send(
                              courier.userId,
                              push,
                              destination,
                              courier.user.lang ?? undefined
                          )
                        : Promise.resolve(),
                ]);
            }
        }
        return notified;
    }
}
