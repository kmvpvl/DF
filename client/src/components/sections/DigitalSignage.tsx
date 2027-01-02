import React, { useLayoutEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import type { ILocation, LocationWeekday } from '@df/types/company';
import { getLocationStatus, type LocationSchedule } from '@df/types/location';
import {
  isDirectDiscountActive,
  type PublicProductData,
} from '@df/types/product';
import type { IMLString } from '@df/types/mlstring';
import { I18nContext, type I18nContextValue } from '../../i18n/I18nContext';
import { MLString } from '../../mlstring';
import { formatLocationStatusTime } from '../../utils/formatLocationStatusTime';
import { PUBLIC_PRODUCT_FIELDS } from './Products';
import './DigitalSignage.css';

const API_URL = `${import.meta.env.VITE_API_BASE_URL}/graphql`;
const COMPANY_ID = '088e3a63cbcd11f1ba2cd256a398ea10';

const DIGITAL_SIGNAGE_QUERY = `
  query DigitalSignage($locationId: String!) {
    companyInfo {
      name
      locations {
        id
        name
        googleReviewUrl
        timezone
        currencySymbol
        openingHours
        isManuallyPaused
        pausedUntil
        openingBufferMinutes
        closingCutoffMinutes
      }
    }
    getPublicProductsWithStock(locationId: $locationId) {
      ${PUBLIC_PRODUCT_FIELDS}
      stockBalances {
        productId
        variantId
        variantLabel
        locationId
        physical_balance
        reserved_balance
      }
    }
  }
`;

const COPY: Record<string, IMLString> = {
  promotion: {
    default: 'Promotion',
    ts: { ru: 'Акция', sr: 'Akcija' },
  },
  available: {
    default: 'Available now',
    ts: { ru: 'В наличии', sr: 'Dostupno odmah' },
  },
  madeToOrder: {
    default: 'Available to order',
    ts: { ru: 'Доступно под заказ', sr: 'Dostupno po porudžbini' },
  },
  readyAround: {
    default: 'Ready in about',
    ts: { ru: 'Ориентировочно готово через', sr: 'Spremno za približno' },
  },
  scanOrder: {
    default: 'Scan to order',
    ts: { ru: 'Отсканируйте, чтобы заказать', sr: 'Skenirajte za poručivanje' },
  },
  reviewHeading: {
    default: 'Enjoyed your visit? Review us on Google Maps!',
    ts: {
      ru: 'Понравилось у нас? Оцените нас на Google Картах!',
      sr: 'Da li vam se dopalo? Ocenite nas na Google mapama!',
    },
  },
  reviewPrompt: {
    default: 'Scan to leave a review',
    ts: {
      ru: 'Отсканируйте, чтобы оставить отзыв',
      sr: 'Skenirajte i ostavite recenziju',
    },
  },
  open: { default: 'Open now', ts: { ru: 'Открыто', sr: 'Otvoreno' } },
  closed: { default: 'Closed', ts: { ru: 'Закрыто', sr: 'Zatvoreno' } },
  opensAt: { default: 'Opens', ts: { ru: 'Откроется', sr: 'Otvara se' } },
  closesAt: { default: 'Closes', ts: { ru: 'Закроется', sr: 'Zatvara se' } },
  autoLanguages: {
    default: 'Auto languages',
    ts: { ru: 'Автосмена языков', sr: 'Automatska promena jezika' },
  },
  pause: { default: 'Pause', ts: { ru: 'Пауза', sr: 'Pauziraj' } },
  play: { default: 'Resume', ts: { ru: 'Продолжить', sr: 'Nastavi' } },
  noProducts: {
    default: 'No products available',
    ts: { ru: 'Нет доступных товаров', sr: 'Nema dostupnih proizvoda' },
  },
  scheduleTitle: {
    default: 'Working hours',
    ts: { ru: 'Расписание работы', sr: 'Radno vreme' },
  },
  scheduleUnavailable: {
    default: 'Working hours are not set',
    ts: { ru: 'Расписание не задано', sr: 'Radno vreme nije podešeno' },
  },
  monday: { default: 'Monday', ts: { ru: 'Понедельник', sr: 'Ponedeljak' } },
  tuesday: { default: 'Tuesday', ts: { ru: 'Вторник', sr: 'Utorak' } },
  wednesday: { default: 'Wednesday', ts: { ru: 'Среда', sr: 'Sreda' } },
  thursday: { default: 'Thursday', ts: { ru: 'Четверг', sr: 'Četvrtak' } },
  friday: { default: 'Friday', ts: { ru: 'Пятница', sr: 'Petak' } },
  saturday: { default: 'Saturday', ts: { ru: 'Суббота', sr: 'Subota' } },
  sunday: { default: 'Sunday', ts: { ru: 'Воскресенье', sr: 'Nedelja' } },
  closedDay: { default: 'Closed', ts: { ru: 'Выходной', sr: 'Zatvoreno' } },
  loading: {
    default: 'Loading menu…',
    ts: { ru: 'Загрузка меню…', sr: 'Učitavanje menija…' },
  },
  hours: { default: 'h', ts: { ru: 'ч', sr: 'h' } },
  minutes: { default: 'min', ts: { ru: 'мин', sr: 'min' } },
};

interface DigitalSignageData {
  companyInfo: {
    name: string;
    locations: ILocation[];
  } | null;
  getPublicProductsWithStock: PublicProductData[];
}

interface ProductSlide {
  type: 'product';
  product: PublicProductData;
}

interface ReviewSlide {
  type: 'review';
  url: string;
}

interface ScheduleSlide {
  type: 'schedule';
}

type SignageSlide = ProductSlide | ReviewSlide | ScheduleSlide;

interface DigitalSignageState {
  location: ILocation | null;
  companyName: string;
  products: PublicProductData[];
  hasLoaded: boolean;
  activeIndex: number;
  isPaused: boolean;
  controlsVisible: boolean;
  autoLanguages: boolean;
  displayLanguage: string;
  clock: Date;
}

const WEEKDAYS: { key: LocationWeekday; label: string }[] = [
  { key: 'mon', label: 'monday' },
  { key: 'tue', label: 'tuesday' },
  { key: 'wed', label: 'wednesday' },
  { key: 'thu', label: 'thursday' },
  { key: 'fri', label: 'friday' },
  { key: 'sat', label: 'saturday' },
  { key: 'sun', label: 'sunday' },
];

function localized(value: IMLString | undefined, language: string): string {
  if (value === undefined) return '';
  return new MLString(value).toString(language);
}

function translate(key: string, language: string): string {
  const copy = COPY[key];
  return copy ? localized(copy, language) : key;
}

function productHasStock(product: PublicProductData, locationId: string) {
  return product.variants.some((variant) => {
    const label = localized(variant.label, 'default');
    return (product.stockBalances ?? []).some(
      (stock) =>
        stock.locationId === locationId &&
        (stock.variantId
          ? stock.variantId === variant.id
          : stock.variantLabel === label) &&
        stock.physical_balance - stock.reserved_balance > 0
    );
  });
}

function getImageUrl(path?: string) {
  if (!path) return '';
  if (/^https?:\/\//i.test(path)) return path;
  return `${import.meta.env.VITE_API_BASE_URL}${path}`;
}

function durationLabel(hours: number, language: string) {
  const totalMinutes = Math.max(0, Math.ceil(hours * 60));
  const wholeHours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (wholeHours === 0) return `${minutes} ${translate('minutes', language)}`;
  if (minutes === 0) return `${wholeHours} ${translate('hours', language)}`;
  return `${wholeHours} ${translate('hours', language)} ${minutes} ${translate('minutes', language)}`;
}

function getReadyHours(product: PublicProductData, location: ILocation) {
  const now = new Date();
  const locationSchedule = location as ILocation & LocationSchedule;
  const status = getLocationStatus(locationSchedule, now);
  const start = status.isOpen ? now : (status.opensAt ?? now);
  const productionMs =
    Math.max(0, product.productionHours ?? 24) * 60 * 60 * 1000;
  const readyAt = new Date(start.getTime() + productionMs);
  const readyStatus = getLocationStatus(locationSchedule, readyAt);
  const finalReadyAt =
    readyStatus.isOpen || !readyStatus.opensAt ? readyAt : readyStatus.opensAt;
  return Math.max(
    0,
    (finalReadyAt.getTime() - now.getTime()) / (60 * 60 * 1000)
  );
}

export default class DigitalSignage extends React.Component<
  Record<string, never>,
  DigitalSignageState
> {
  static contextType = I18nContext;
  declare context: I18nContextValue | null;

  private readonly locationId: string;
  private readonly category: string | null;
  private readonly intervalSeconds: number;
  private readonly languages: string[];
  private isMounted = false;
  private originalBodyOverflow = '';
  private pollTimer: number | null = null;
  private clockTimer: number | null = null;
  private slideTimer: number | null = null;
  private languageTimer: number | null = null;
  private hideControlsTimer: number | null = null;

  constructor(props: Record<string, never>, context: I18nContextValue | null) {
    super(props, context);
    if (!context) {
      throw new Error('DigitalSignage must be used within I18nProvider');
    }

    const search = new URLSearchParams(window.location.search);
    const queryLanguage = search.get('lang')?.trim().toLowerCase() ?? null;
    const requestedInterval = Number.parseInt(
      search.get('interval') ?? '8',
      10
    );
    this.locationId = window.location.pathname.split('/')[2] ?? '';
    this.category = search.get('category');
    this.intervalSeconds =
      Number.isFinite(requestedInterval) && requestedInterval > 0
        ? Math.min(requestedInterval, 300)
        : 8;
    this.languages = [...context.languages];

    const isRequestedLanguageAvailable =
      queryLanguage !== null && this.languages.includes(queryLanguage);
    this.state = {
      location: null,
      companyName: '',
      products: [],
      hasLoaded: false,
      activeIndex: 0,
      isPaused: false,
      controlsVisible: false,
      autoLanguages: !queryLanguage || !isRequestedLanguageAvailable,
      displayLanguage: isRequestedLanguageAvailable
        ? queryLanguage
        : queryLanguage
          ? (this.languages[0] ?? 'en')
          : context.language,
      clock: new Date(),
    };
  }

  componentDidMount() {
    this.isMounted = true;
    this.originalBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', this.handleKeyDown);
    this.pollTimer = window.setInterval(() => void this.load(), 90_000);
    this.clockTimer = window.setInterval(
      () => this.setState({ clock: new Date() }),
      60_000
    );
    void this.load();
    this.resetSlideTimer();
    this.resetLanguageTimer();
  }

  componentDidUpdate(
    _previousProps: Record<string, never>,
    previousState: DigitalSignageState
  ) {
    const previousSlideCount = this.getSlides(previousState).length;
    const currentSlideCount = this.getSlides().length;
    if (
      previousState.activeIndex !== this.state.activeIndex ||
      previousState.isPaused !== this.state.isPaused ||
      previousSlideCount !== currentSlideCount
    ) {
      this.resetSlideTimer();
    }
    if (previousState.autoLanguages !== this.state.autoLanguages) {
      this.resetLanguageTimer();
    }
  }

  componentWillUnmount() {
    this.isMounted = false;
    document.body.style.overflow = this.originalBodyOverflow;
    window.removeEventListener('keydown', this.handleKeyDown);
    if (this.pollTimer) window.clearInterval(this.pollTimer);
    if (this.clockTimer) window.clearInterval(this.clockTimer);
    if (this.slideTimer) window.clearTimeout(this.slideTimer);
    if (this.languageTimer) window.clearInterval(this.languageTimer);
    if (this.hideControlsTimer) window.clearTimeout(this.hideControlsTimer);
  }

  private refresh = async () => {
    if (!this.locationId) return;
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'df-company-id': COMPANY_ID,
      },
      body: JSON.stringify({
        query: DIGITAL_SIGNAGE_QUERY,
        variables: { locationId: this.locationId },
      }),
    });
    if (!response.ok) {
      throw new Error(`Menu refresh failed: ${response.status}`);
    }
    const result = (await response.json()) as {
      data?: DigitalSignageData;
      errors?: { message: string }[];
    };
    if (result.errors?.length) throw new Error(result.errors[0].message);
    const data = result.data;
    if (!data) throw new Error('Menu response did not contain data.');
    if (!this.isMounted) return;

    const targetLocation =
      data.companyInfo?.locations.find((item) => item.id === this.locationId) ??
      null;
    this.setState({
      location: targetLocation,
      companyName: data.companyInfo?.name ?? '',
      products: Array.isArray(data.getPublicProductsWithStock)
        ? data.getPublicProductsWithStock
        : [],
      hasLoaded: true,
    });
  };

  private load = async () => {
    try {
      await this.refresh();
    } catch (error) {
      if (this.isMounted) {
        console.warn(
          'Digital signage refresh failed; keeping cached slides.',
          error
        );
      }
    }
  };

  private getSlides(state: DigitalSignageState = this.state): SignageSlide[] {
    const visibleProducts = state.products
      .filter(
        (product) =>
          !this.category || (product.chapters ?? []).includes(this.category)
      )
      .sort((first, second) => (first.priority ?? 0) - (second.priority ?? 0));
    const result: SignageSlide[] = [];
    visibleProducts.forEach((product, index) => {
      result.push({ type: 'product', product });
      if ((index + 1) % 4 === 0 && state.location?.googleReviewUrl) {
        result.push({ type: 'review', url: state.location.googleReviewUrl });
      }
    });
    if (visibleProducts.length < 4 && state.location?.googleReviewUrl) {
      result.push({ type: 'review', url: state.location.googleReviewUrl });
    }
    if (state.location) result.push({ type: 'schedule' });
    return result;
  }

  private resetSlideTimer() {
    if (this.slideTimer) window.clearTimeout(this.slideTimer);
    const slides = this.getSlides();
    if (!slides.length || this.state.isPaused) return;

    this.slideTimer = window.setTimeout(() => {
      this.setState((state) => {
        const currentSlides = this.getSlides(state);
        if (!currentSlides.length || state.isPaused) return null;
        return {
          activeIndex: (state.activeIndex + 1) % currentSlides.length,
        };
      });
    }, this.intervalSeconds * 1000);
  }

  private resetLanguageTimer() {
    if (this.languageTimer) window.clearInterval(this.languageTimer);
    if (!this.state.autoLanguages || this.languages.length < 2) return;

    this.languageTimer = window.setInterval(() => {
      const currentIndex = this.languages.indexOf(this.state.displayLanguage);
      this.setState({
        displayLanguage:
          this.languages[
            (currentIndex + 1 + this.languages.length) % this.languages.length
          ],
      });
    }, this.intervalSeconds * 1000);
  }

  private handleKeyDown = (event: KeyboardEvent) => {
    const slides = this.getSlides();
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      if (!slides.length) return;
      this.setState((state) => ({
        activeIndex:
          event.key === 'ArrowRight'
            ? (state.activeIndex + 1) % slides.length
            : (state.activeIndex - 1 + slides.length) % slides.length,
      }));
    } else if (event.code === 'Space') {
      if (
        event.target instanceof HTMLElement &&
        event.target.closest(
          'button, input, textarea, select, [contenteditable="true"]'
        )
      ) {
        return;
      }
      event.preventDefault();
      this.setState((state) => ({ isPaused: !state.isPaused }));
    }
  };

  private showControls = () => {
    this.setState({ controlsVisible: true });
    if (this.hideControlsTimer) clearTimeout(this.hideControlsTimer);
    this.hideControlsTimer = window.setTimeout(
      () => this.setState({ controlsVisible: false }),
      3000
    );
  };

  private setAutoMode(enabled: boolean) {
    this.setState({ autoLanguages: enabled });
    if (enabled) {
      const url = new URL(window.location.href);
      url.searchParams.delete('lang');
      window.history.replaceState(
        {},
        '',
        `${url.pathname}${url.search}${url.hash}`
      );
    }
  }

  private renderSlide(slide: SignageSlide | null) {
    const { displayLanguage, location } = this.state;
    if (slide?.type === 'review') {
      return (
        <section className="tv-review-slide">
          <div className="tv-stars" aria-label="5 stars">
            ★★★★★
          </div>
          <h1>{translate('reviewHeading', displayLanguage)}</h1>
          <QRCodeSVG value={slide.url} size={250} level="H" />
          <p>{translate('reviewPrompt', displayLanguage)}</p>
        </section>
      );
    }
    if (slide?.type === 'schedule' && location) {
      return (
        <ScheduleSlideView location={location} language={displayLanguage} />
      );
    }
    if (slide?.type === 'product' && location) {
      return (
        <ProductSlideView
          key={slide.product.id}
          product={slide.product}
          location={location}
          language={displayLanguage}
          isInStock={productHasStock(slide.product, location.id)}
          menuUrl={`${window.location.origin}/?locationId=${encodeURIComponent(location.id)}#products`}
        />
      );
    }
    return (
      <div className="tv-empty-state">
        {translate(
          this.state.hasLoaded ? 'noProducts' : 'loading',
          displayLanguage
        )}
      </div>
    );
  }

  render() {
    const {
      location,
      companyName,
      activeIndex,
      isPaused,
      controlsVisible,
      autoLanguages,
      displayLanguage,
      clock,
    } = this.state;
    const slides = this.getSlides();
    const activeSlide = slides.length
      ? slides[activeIndex % slides.length]
      : null;
    const locationStatus = location
      ? getLocationStatus(location as ILocation & LocationSchedule, clock)
      : null;

    return (
      <div
        className={`tv-display${controlsVisible ? ' tv-display-controls-visible' : ''}`}
        onMouseMove={this.showControls}
        onMouseEnter={this.showControls}
      >
        <header className="tv-header">
          <div className="tv-brand">
            <img src="/assets/brand/logos/logo.png" alt="DolceForte" />
            <span>{location?.name ?? (companyName || 'DolceForte')}</span>
          </div>
          <div
            className={`tv-location-status${locationStatus?.isOpen ? ' is-open' : ' is-closed'}`}
          >
            <span className="tv-status-dot" />
            <span>
              {locationStatus?.isOpen
                ? translate('open', displayLanguage)
                : translate('closed', displayLanguage)}
            </span>
            {locationStatus?.isOpen && locationStatus.closesAt && (
              <time>
                {translate('closesAt', displayLanguage)}{' '}
                {locationStatus.closesAt.toLocaleTimeString(displayLanguage, {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </time>
            )}
            {locationStatus &&
              !locationStatus.isOpen &&
              locationStatus.opensAt && (
                <time>
                  {translate('opensAt', displayLanguage)}{' '}
                  {formatLocationStatusTime(
                    locationStatus.opensAt,
                    clock,
                    displayLanguage,
                    location?.timezone ?? 'Europe/Belgrade'
                  )}
                </time>
              )}
          </div>
        </header>

        <main className="tv-slide-stage" aria-live="polite">
          {this.renderSlide(activeSlide)}
        </main>

        <footer className="tv-footer">
          <span className="tv-slide-counter">
            {slides.length
              ? `${(activeIndex % slides.length) + 1} / ${slides.length}`
              : '0 / 0'}
          </span>
        </footer>

        <nav className="tv-controls" aria-label="Digital signage controls">
          {this.languages.map((code) => (
            <button
              key={code}
              type="button"
              className={displayLanguage === code ? 'is-selected' : ''}
              aria-pressed={displayLanguage === code}
              onClick={() => {
                this.setState({ displayLanguage: code });
                this.setAutoMode(false);
                this.showControls();
              }}
            >
              {code.toUpperCase()}
            </button>
          ))}
          <button
            type="button"
            className={autoLanguages ? 'is-selected' : ''}
            aria-pressed={autoLanguages}
            onClick={() => {
              this.setAutoMode(!autoLanguages);
              this.showControls();
            }}
          >
            {translate('autoLanguages', displayLanguage)}
          </button>
          <button
            type="button"
            onClick={() => {
              this.setState((state) => ({ isPaused: !state.isPaused }));
              this.showControls();
            }}
          >
            {isPaused ? '▶' : 'Ⅱ'}{' '}
            {translate(isPaused ? 'play' : 'pause', displayLanguage)}
          </button>
        </nav>
      </div>
    );
  }
}

function ScheduleSlideView({
  location,
  language,
}: {
  location: ILocation;
  language: string;
}) {
  const openingHours = location.openingHours;

  return (
    <section className="tv-schedule-slide">
      <h1>{translate('scheduleTitle', language)}</h1>
      {openingHours ? (
        <ul className="tv-schedule-list">
          {WEEKDAYS.map(({ key, label }) => {
            const day = openingHours[key];
            return (
              <li key={key}>
                <span>{translate(label, language)}</span>
                <strong>
                  {day?.isOpen
                    ? `${day.openTime} – ${day.closeTime}`
                    : translate('closedDay', language)}
                </strong>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="tv-schedule-unavailable">
          {translate('scheduleUnavailable', language)}
        </p>
      )}
      <p className="tv-schedule-timezone">{location.timezone}</p>
    </section>
  );
}

function ProductSlideView({
  product,
  location,
  language,
  isInStock,
  menuUrl,
}: {
  product: PublicProductData;
  location: ILocation;
  language: string;
  isInStock: boolean;
  menuUrl: string;
}) {
  const [imageLoaded, setImageLoaded] = useState(false);
  const [hideOrderQr, setHideOrderQr] = useState(false);
  const productCopyRef = useRef<HTMLDivElement>(null);
  const name = localized(product.name, language);
  const description = localized(product.description, language);
  const photo = product.photos?.[0];
  const priceVariants = product.variants
    .map((variant) => ({
      variant,
      price: variant.locationPrices?.find(
        (config) => config.locationId === location.id
      ),
    }))
    .filter(
      (
        item
      ): item is {
        variant: (typeof product.variants)[number];
        price: NonNullable<
          (typeof product.variants)[number]['locationPrices']
        >[number];
      } => Boolean(item.price)
    );
  const readyHours = isInStock ? 0 : getReadyHours(product, location);

  useLayoutEffect(() => {
    const productCopy = productCopyRef.current;
    if (!productCopy) return;

    const hideQrIfContentOverflows = () => {
      if (productCopy.scrollHeight > productCopy.clientHeight + 1) {
        setHideOrderQr(true);
      }
    };

    hideQrIfContentOverflows();
    window.addEventListener('resize', hideQrIfContentOverflows);
    const resizeObserver =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(hideQrIfContentOverflows);
    resizeObserver?.observe(productCopy);

    return () => {
      window.removeEventListener('resize', hideQrIfContentOverflows);
      resizeObserver?.disconnect();
    };
  }, []);

  return (
    <section className="tv-product-slide">
      <div className="tv-product-image">
        {photo ? (
          <img
            className={`tv-product-photo${imageLoaded ? ' is-loaded' : ''}`}
            src={getImageUrl(photo.url)}
            alt={localized(photo.caption, language) || name}
            onLoad={() => setImageLoaded(true)}
            onError={(event) => {
              event.currentTarget.src = '/assets/brand/logos/logo.png';
            }}
          />
        ) : (
          <div className="tv-image-placeholder">DolceForte</div>
        )}
        <span
          className={`tv-stock-badge${isInStock ? ' in-stock' : ' made-to-order'}`}
        >
          {translate(isInStock ? 'available' : 'madeToOrder', language)}
          {!isInStock && (
            <small>
              {translate('readyAround', language)}{' '}
              {durationLabel(readyHours, language)}
            </small>
          )}
        </span>
      </div>
      <div
        className={`tv-product-details${hideOrderQr ? ' without-order-qr' : ''}`}
      >
        <div className="tv-product-copy" ref={productCopyRef}>
          <h1>{name}</h1>
          {description && (
            <p className="tv-product-description">{description}</p>
          )}
          <ul className="tv-variant-list">
            {priceVariants.map(({ variant, price }) => {
              const promotionActive = isDirectDiscountActive(
                price.individualPrice,
                price.individualCompareAtPrice,
                price.discountEndsAt
              );
              const compareAtPrice = price.individualCompareAtPrice;
              const discountPercent = promotionActive
                ? Math.round(
                    (1 - price.individualPrice / (compareAtPrice ?? price.individualPrice)) *
                      100
                  )
                : 0;
              const formatPrice = (value: number) =>
                `${new Intl.NumberFormat(language, {
                  minimumFractionDigits: 0,
                  maximumFractionDigits: 0,
                }).format(value)} ${location.currencySymbol}`;
              return (
                <li key={variant.id ?? localized(variant.label, language)}>
                  <span className="tv-variant-label">
                    <span>{localized(variant.label, language)}</span>
                    {variant.weight > 0 && (
                      <small>
                        {new Intl.NumberFormat(language).format(variant.weight)}{' '}
                        {variant.weightUnit}
                      </small>
                    )}
                  </span>
                  <span className="tv-variant-prices">
                    {promotionActive && compareAtPrice != null && (
                      <>
                        <del>{formatPrice(compareAtPrice)}</del>
                        <span className="tv-promotion-badge">
                          {`-${discountPercent}% ${translate('promotion', language)}`}
                        </span>
                      </>
                    )}
                    <strong>{formatPrice(price.individualPrice)}</strong>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        {!hideOrderQr && (
          <div className="tv-order-qr">
            <QRCodeSVG value={menuUrl} size={176} level="H" />
            <p>{translate('scanOrder', language)}</p>
          </div>
        )}
      </div>
    </section>
  );
}
