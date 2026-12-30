import type { ILocation } from "./company.js";
import type { IOrder } from "./order.js";

export interface ICourier {
  id: string;
  userId: string;
  baseLocation: { lat: number; lon: number };
  maxDeliveryRadiusKm: number;
  isAvailable: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ICourierOrder extends IOrder {
  location?: ILocation | null;
  courierId?: string | null;
}

