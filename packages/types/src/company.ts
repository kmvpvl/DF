export type LocationWeekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface LocationOpeningDay {
    isOpen: boolean;
    openTime: string;
    closeTime: string;
}

export type LocationOpeningHours = Partial<Record<LocationWeekday, LocationOpeningDay>>;

export interface LocationStatus {
    isOpen: boolean;
    opensAt: Date | null;
    closesAt: Date | null;
}

export interface ILocation {
    id: string;
    name: string;
    googleReviewUrl?: string | null;
    timezone: string;
    currencyCode: string;
    currencySymbol: string;
    openingHours?: LocationOpeningHours | null;
    isManuallyPaused?: boolean;
    pausedUntil?: string | Date | null;
    openingBufferMinutes?: number;
    closingCutoffMinutes?: number;
    availablePaymentMethods?: string[];
    availableShippingMethods?: string[];
    deliveryPricePerKm?: number;
    deliveryDispatchFee?: number;
    deliveryMeetingFee?: number;
    location?: ICoords;
    city?: string;
    createdAt?: Date;
    updatedAt?: Date;
}

export interface ICompany {
    id: string;
    name: string;
    locations: ILocation[];
    createdAt?: Date;
    updatedAt?: Date;
}

export interface ICoords {
    lat: number;
    lon: number;
}

export interface IRouteEstimate {
    distanceMeters: number;
    durationSeconds: number;
    isValidAddress: boolean;
    deliveryCost: number | null;
    currencySymbol: string;
}

export interface IAddressSuggestion {
    formatted: string;
    lat: number;
    lon: number;
    isExactHouse: boolean; // true, если найден конкретный номер дома
}
