import { IMLString } from '@df/types/mlstring';

export enum ProductionOrderStatus {
    DRAFT = 'DRAFT',
    PLANNED = 'PLANNED',
    IN_PROGRESS = 'IN_PROGRESS',
    COMPLETED = 'COMPLETED',
    CANCELLED = 'CANCELLED',
}

export interface ILocationReference {
    id: string;
    name: string;
}

export interface IProductionOrderProduct {
    id: string;
    name: IMLString;
}

export interface IProductionProductVariant {
    id: string;
    label: IMLString;
    weight: number;
    weightUnit: string;
}

export interface IProductionProduct {
    id: string;
    name: IMLString;
    variants: IProductionProductVariant[];
}

export interface IProductionOrder {
    id: string;
    orderNumber: string;
    status: ProductionOrderStatus;
    productId: string;
    product: IProductionOrderProduct;
    variantLabel: string;
    plannedQuantity: number;
    actualQuantity?: number | null;
    locationId: string;
    location: ILocationReference;
    destinationLocationId?: string | null;
    destinationLocation?: ILocationReference | null;
    processMapName?: string | null;
    notes?: string | null;
    dueAt?: string | null;
    readyAt?: string | null;
    createdAt: string;
    updatedAt: string;
    canManage: boolean;
}

export interface CreateProductionOrderInput {
    productId: string;
    variantLabel: string;
    plannedQuantity?: number | null;
    destinationLocationId?: string | null;
    processMapName?: string | null;
    notes?: string | null;
    dueAt?: string | null;
}

export interface UpdateProductionOrderInput {
    status?: ProductionOrderStatus;
    actualQuantity?: number | null;
    plannedQuantity?: number | null;
    destinationLocationId?: string | null;
    processMapName?: string | null;
    notes?: string | null;
    dueAt?: string | null;
}

export interface IReorderPoint {
    id: string;
    locationId: string;
    location: ILocationReference;
    productId: string;
    product: IProductionOrderProduct;
    variantLabel: string;
    minQuantity: number;
    targetQuantity?: number | null;
    minOrderQuantity?: number | null;
    leadTimeHours?: number | null;
    isActive: boolean;
    availableQuantity: number;
    activeProductionQuantity: number;
    needsReplenishment: boolean;
    createdAt: string;
    updatedAt: string;
}

export interface UpsertReorderPointInput {
    id?: string | null;
    locationId?: string | null;
    productId: string;
    variantLabel: string;
    minQuantity: number;
    targetQuantity?: number | null;
    minOrderQuantity?: number | null;
    leadTimeHours?: number | null;
    isActive?: boolean | null;
}
