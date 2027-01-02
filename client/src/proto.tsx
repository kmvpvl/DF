import React from 'react';
import { mlStrings, MLString } from './mlstring';
import { I18nContext, I18nContextValue } from './i18n/I18nContext';
import { ICompany } from '@df/types/company';
import { IMLString } from '@df/types/mlstring';

export enum ProtoErrorCode {
  serverNotAvailable,
  httpError,
  authDataExpected,
  serverBroken,
}

export interface IProtoProps {
  user?: User | null;
  companyInfo?: ICompany | null;
  currentLocation?: string | null;
}

const API_URL = `${import.meta.env.VITE_API_BASE_URL}/graphql`;

export interface User {
  id: string;
  name: string;
  fullName: string;
  staffAccess?: boolean;
  entityType: 'INDIVIDUAL' | 'LEGAL_ENTITY';
  email: string;
  phone?: string | null;
  pib?: string | null;
  mbr?: string | null;
  account?: string | null;
  bank?: string | null;
  deliveryAddress?: string | null;
  pushSubscription?: object | object[] | null;
  courier?: {
    id: string;
    baseLocation: { lat: number; lon: number };
    maxDeliveryRadiusKm: number;
    isAvailable: boolean;
  } | null;
}

export interface IProtoState {
  user?: User | null;
  companyInfo?: ICompany | null;
  currentLocation?: string | null;
}

export const LOCATION_STORAGE_KEY = 'dolceforte.locationId';

export default class Proto<
  IProps extends IProtoProps,
  IState extends IProtoState,
> extends React.Component<IProps, IState> {
  static contextType = I18nContext;
  declare context: I18nContextValue | null;
  state: Readonly<IState> = {
    user: this.props.user,
    companyInfo: this.props.companyInfo,
    currentLocation: this.props.currentLocation,
  } as IState;

  protected getLanguage(): string {
    return this.context?.language ?? 'en';
  }

  protected toString(mlString?: IMLString, lang?: string): string {
    if (mlString === undefined) return '';
    const mls = new MLString(mlString);
    return mls.toString(lang === undefined ? this.getLanguage() : lang);
  }

  protected ML(str?: string | IMLString, lang?: string): string {
    if (lang === undefined) {
      lang = this.getLanguage();
    }
    if (str === undefined) {
      console.warn('Empty or undefined string');
      return ``;
    }
    if (typeof str === 'object') {
      return new MLString(str).toString(lang);
    }
    if (lang === undefined) return str;
    if (!mlStrings.has(str)) {
      console.warn(`String '${str}' is absent`);
      return str;
    }
    const el = mlStrings.get(str);
    if (!el?.has(lang)) return str;
    if (el.get(lang) === undefined) return str;
    return el.get(lang) as string;
  }

  protected toCurrency(x?: number, cents: boolean = true): string {
    const location = this.props.companyInfo?.locations.find(
      (l) => l.id === this.props.currentLocation
    );
    if (x === undefined) return `- ${location?.currencySymbol ?? '-'}`;
    return `${Intl.NumberFormat(this.getLanguage(), {
      minimumFractionDigits: cents?2:0,
      maximumFractionDigits: cents?2:0,
    }).format(x)} ${location?.currencySymbol ?? '-'}`;
  }
  protected toFixed(x: number): string {
    return Intl.NumberFormat(this.getLanguage(), {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(x);
  }
  protected toInteger(x: number): string {
    return Intl.NumberFormat(this.getLanguage(), {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(x);
  }
  protected toLocalDate(x: string | Date) {
    return typeof x === 'string'
      ? new Date(x).toLocaleString([this.getLanguage()], {
          dateStyle: 'short',
          timeStyle: 'short',
        })
      : x.toLocaleString([this.getLanguage()], {
          dateStyle: 'short',
          timeStyle: 'short',
        });
  }

  protected async gql<T>(
    query: string,
    variables: Record<string, unknown> = {}
  ): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'df-company-id': '088e3a63cbcd11f1ba2cd256a398ea10',
    };
    const locationId =
      typeof window === 'undefined' ||
      typeof window.localStorage === 'undefined'
        ? null
        : window.localStorage.getItem(LOCATION_STORAGE_KEY);
    if (locationId) {
      headers['df-location-id'] = locationId;
    }

    const response = await fetch(API_URL, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify({ query, variables }),
    });

    const json = (await response.json()) as {
      data?: Record<string, unknown>;
      errors?: { message: string }[];
    };

    if (json.errors?.length) {
      throw new Error(json.errors[0].message);
    }

    return json.data as T;
  }
}
