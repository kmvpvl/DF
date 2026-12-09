import type { IMLString } from './mlstring.js';

export interface CashierProductInput {
    productId: string;
    quantity: number;
    variantLabel?: string | null;
}

export interface CashierSalesFilters {
    fromDate?: string | null;
    toDate?: string | null;
    productId?: string | null;
    paymentMethod?: string | null;
}

export interface ICashierVariant {
    id: string;
    label: IMLString;
    isWeightBased: boolean;
    weight: number;
    weightUnit: string;
    locationPrices: {
        locationId: string;
        individualPrice: number;
        isAvailable: boolean;
    }[];
}

export interface ICashierProduct {
    id: string;
    name: IMLString;
    variants: ICashierVariant[];
    stockBalances: {
        productId: string;
        variantLabel: string | null;
        physical_balance: number;
        reserved_balance: number;
    }[];
}

export interface ICashierOrderProduct {
    id: string;
    productId: string;
    quantity: number;
    variantLabel: string | null;
    price: number | null;
    product: {
        id: string;
        name: IMLString;
    };
}

export interface ICashierOrder {
    id: string;
    number: string;
    totalPrice: number;
    paymentMethod: string | null;
    isPaid: boolean;
    createdAt: string | Date;
    products: ICashierOrderProduct[];
}
