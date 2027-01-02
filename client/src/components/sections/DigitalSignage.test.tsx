/// <reference types="vitest/globals" />
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DigitalSignage from './DigitalSignage';
import { I18nProvider } from '../../i18n/I18nContext';

const products = Array.from({ length: 4 }, (_, index) => ({
  id: `product-${index + 1}`,
  name: { default: `Chocolate cake ${index + 1}`, ts: {} },
  description: { default: 'Freshly made', ts: {} },
  productionHours: 3,
  isPublic: true,
  chapters: ['desserts'],
  photos: index === 0 ? [{ url: '/uploads/chocolate-cake.jpg' }] : [],
  tags: [],
  variants: [
    {
      id: `variant-${index + 1}`,
      label: { default: '500 g', ts: {} },
      locationPrices: [
        {
          locationId: 'location-1',
          individualPrice: 500,
          individualCompareAtPrice: index === 0 ? 600 : null,
          individualDiscounts:
            index === 0 ? [{ threshold: 2, discount: 10 }] : [],
          isAvailable: true,
        },
      ],
      isWeightBased: false,
      weight: 0.5,
      weightUnit: 'kg',
    },
  ],
  stockBalances: [],
}));

describe('DigitalSignage', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
  });

  it('shows out-of-stock products and inserts a review slide after four products', async () => {
    window.history.replaceState({}, '', '/tv/location-1?interval=60');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          companyInfo: {
            name: 'DolceForte',
            locations: [
              {
                id: 'location-1',
                name: 'Belgrade',
                googleReviewUrl: 'https://maps.google.com/review',
                timezone: 'Europe/Belgrade',
                currencySymbol: 'din',
                openingHours: {
                  mon: { isOpen: true, openTime: '00:00', closeTime: '23:59' },
                  tue: { isOpen: true, openTime: '00:00', closeTime: '23:59' },
                  wed: { isOpen: true, openTime: '00:00', closeTime: '23:59' },
                  thu: { isOpen: true, openTime: '00:00', closeTime: '23:59' },
                  fri: { isOpen: true, openTime: '00:00', closeTime: '23:59' },
                  sat: { isOpen: true, openTime: '00:00', closeTime: '23:59' },
                  sun: { isOpen: true, openTime: '00:00', closeTime: '23:59' },
                },
                isManuallyPaused: false,
                openingBufferMinutes: 0,
                closingCutoffMinutes: 0,
              },
            ],
          },
          getPublicProductsWithStock: products,
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('localStorage', {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
    });

    render(
      <I18nProvider>
        <DigitalSignage />
      </I18nProvider>
    );

    expect(await screen.findByText('Chocolate cake 1')).toBeInTheDocument();
    const productImage = screen.getByRole('img', { name: 'Chocolate cake 1' });
    expect(productImage).not.toHaveClass('is-loaded');
    fireEvent.load(productImage);
    expect(productImage).toHaveClass('is-loaded');
    expect(screen.getByText('Available to order')).toBeInTheDocument();
    const closingTime = document.querySelector('.tv-location-status time');
    expect(closingTime).toHaveTextContent('Closes');
    expect(closingTime?.textContent).toMatch(/11:59 PM|23:59/);
    expect(screen.getByText('0.5 kg')).toBeInTheDocument();
    expect(screen.getByText('500.00 din')).toBeInTheDocument();
    expect(screen.getByText('600.00 din')).toBeInTheDocument();
    expect(screen.getByText('-17% Promotion')).toBeInTheDocument();
    expect(screen.getByText('1 / 6')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        body: expect.stringContaining('"locationId":"location-1"'),
      })
    );

    fireEvent.keyDown(window, { code: 'Space', key: ' ' });
    expect(
      screen.getByRole('button', { name: '▶ Resume' })
    ).toBeInTheDocument();
    fireEvent.keyDown(window, { code: 'Space', key: ' ' });

    for (let slide = 0; slide < 4; slide += 1) {
      fireEvent.keyDown(window, { key: 'ArrowRight' });
    }
    expect(
      screen.getByText('Enjoyed your visit? Review us on Google Maps!')
    ).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText('Working hours')).toBeInTheDocument();
  });

  it('shows a review slide even when fewer than four products are available', async () => {
    window.history.replaceState({}, '', '/tv/location-1?interval=60');
    const weekdayKeys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const todayName = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Europe/Belgrade',
      weekday: 'short',
    })
      .format(new Date())
      .toLowerCase();
    const todayIndex = [
      'sun',
      'mon',
      'tue',
      'wed',
      'thu',
      'fri',
      'sat',
    ].indexOf(todayName);
    const openingDay = weekdayKeys[(todayIndex + 2) % weekdayKeys.length];
    const openingHours = Object.fromEntries(
      weekdayKeys.map((day) => [
        day,
        {
          isOpen: day === openingDay,
          openTime: '10:00',
          closeTime: '18:00',
        },
      ])
    );
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: {
            companyInfo: {
              name: 'DolceForte',
              locations: [
                {
                  id: 'location-1',
                  name: 'Belgrade',
                  googleReviewUrl: 'https://maps.google.com/review',
                  timezone: 'Europe/Belgrade',
                  currencySymbol: 'din',
                  openingHours,
                  isManuallyPaused: false,
                  openingBufferMinutes: 0,
                  closingCutoffMinutes: 0,
                },
              ],
            },
            getPublicProductsWithStock: products.slice(0, 3),
          },
        }),
      })
    );
    vi.stubGlobal('localStorage', {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
    });

    render(
      <I18nProvider>
        <DigitalSignage />
      </I18nProvider>
    );

    expect(await screen.findByText('Chocolate cake 1')).toBeInTheDocument();
    const nextOpening = document.querySelector('.tv-location-status time');
    expect(nextOpening).toHaveTextContent('Opens');
    expect(nextOpening?.textContent).toMatch(
      /Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec/
    );
    expect(screen.getByText('1 / 5')).toBeInTheDocument();
    for (let slide = 0; slide < 3; slide += 1) {
      fireEvent.keyDown(window, { key: 'ArrowRight' });
    }
    expect(
      screen.getByText('Enjoyed your visit? Review us on Google Maps!')
    ).toBeInTheDocument();
  });

  it('shows the date when a manual pause ends more than a day from now', async () => {
    window.history.replaceState({}, '', '/tv/location-1?interval=60');
    const timezone = 'Europe/Belgrade';
    const pausedUntil = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000);
    const expectedDate = new Intl.DateTimeFormat('en', {
      day: 'numeric',
      month: 'short',
      timeZone: timezone,
    }).format(pausedUntil);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: {
            companyInfo: {
              name: 'DolceForte',
              locations: [
                {
                  id: 'location-1',
                  name: 'Belgrade',
                  timezone,
                  currencySymbol: 'din',
                  openingHours: {},
                  isManuallyPaused: true,
                  pausedUntil: pausedUntil.toISOString(),
                  openingBufferMinutes: 0,
                  closingCutoffMinutes: 0,
                },
              ],
            },
            getPublicProductsWithStock: products.slice(0, 1),
          },
        }),
      })
    );
    vi.stubGlobal('localStorage', {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
    });

    render(
      <I18nProvider>
        <DigitalSignage />
      </I18nProvider>
    );

    expect(await screen.findByText('Chocolate cake 1')).toBeInTheDocument();
    expect(
      document.querySelector('.tv-location-status time')
    ).toHaveTextContent(expectedDate);
  });
});
