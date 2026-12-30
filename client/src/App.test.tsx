/// <reference types="vitest/globals" />
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { I18nProvider } from './i18n/I18nContext';

describe('App', () => {
  const mockFetch = vi.fn();

  beforeEach(() => {
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);
    vi.stubGlobal('localStorage', {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
    });
  });

  afterEach(() => {
    cleanup();
    window.history.replaceState({}, '', '/');
    vi.unstubAllGlobals();
  });

  it('uses the location selected by a public menu link', async () => {
    window.history.replaceState({}, '', '/?locationId=location-2');
    const storedValues = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((key: string) => storedValues.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) =>
        storedValues.set(key, value)
      ),
      removeItem: vi.fn((key: string) => storedValues.delete(key)),
    });
    mockFetch.mockImplementation(async (_url: string, init: RequestInit) => {
      const { query } = JSON.parse(String(init.body)) as { query: string };
      return {
        json: async () =>
          query.includes('SessionUser')
            ? { data: { sessionUser: null } }
            : query.includes('companyInfo')
              ? {
                  data: {
                    companyInfo: {
                      id: 'company-1',
                      name: 'DolceForte',
                      locations: [
                        {
                          id: 'location-1',
                          name: 'Belgrade',
                          currencySymbol: 'din',
                        },
                        {
                          id: 'location-2',
                          name: 'Novi Sad',
                          currencySymbol: 'din',
                        },
                      ],
                    },
                    chapters: [],
                  },
                }
              : { data: { getPublicProductsWithStock: [] } },
      };
    });

    render(
      <I18nProvider>
        <App />
      </I18nProvider>
    );

    await waitFor(() => {
      expect(storedValues.get('dolceforte.locationId')).toBe('location-2');
    });
    await waitFor(() => {
      const productRequest = mockFetch.mock.calls
        .map(([, init]) => init as RequestInit)
        .find((init) => {
          const { query } = JSON.parse(String(init.body)) as { query: string };
          return query.includes('getPublicProductsWithStock');
        });
      expect(productRequest?.headers).toMatchObject({
        'df-location-id': 'location-2',
      });
    });
  });

  it('renders the app brand', () => {
    mockFetch.mockResolvedValue({
      json: async () => ({ data: { sessionUser: null } }),
    });

    render(
      <I18nProvider>
        <App />
      </I18nProvider>
    );
    expect(screen.getAllByText('DolceForte').length).toBeGreaterThan(0);
  });

  it('requires an unauthenticated user to choose and persist a location', async () => {
    const storedValues = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((key: string) => storedValues.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) =>
        storedValues.set(key, value)
      ),
      removeItem: vi.fn((key: string) => storedValues.delete(key)),
    });
    mockFetch.mockImplementation(async (_url: string, init: RequestInit) => {
      const { query } = JSON.parse(String(init.body)) as { query: string };
      return {
        json: async () =>
          query.includes('SessionUser')
            ? { data: { sessionUser: null } }
            : query.includes('companyInfo')
              ? {
                  data: {
                    companyInfo: {
                      id: 'company-1',
                      name: 'DolceForte',
                      locations: [
                        {
                          id: 'location-1',
                          name: 'Belgrade',
                          currencySymbol: 'din',
                        },
                        {
                          id: 'location-2',
                          name: 'Novi Sad',
                          currencySymbol: 'din',
                        },
                      ],
                    },
                    chapters: [],
                  },
                }
              : { data: { getPublicProductsWithStock: [] } },
      };
    });

    render(
      <I18nProvider>
        <App />
      </I18nProvider>
    );

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(
      mockFetch.mock.calls.some(([, init]) => {
        const { query } = JSON.parse(String(init.body)) as { query: string };
        return query.includes('getPublicProductsWithStock');
      })
    ).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Belgrade' }));

    await waitFor(() => {
      expect(storedValues.get('dolceforte.locationId')).toBe('location-1');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      const productRequests = mockFetch.mock.calls
        .map(([, init]) => init as RequestInit)
        .filter((init) => {
          const { query } = JSON.parse(String(init.body)) as { query: string };
          return query.includes('getPublicProductsWithStock');
        });
      const productRequest = productRequests[productRequests.length - 1];
      expect(productRequest?.headers).toMatchObject({
        'df-location-id': 'location-1',
      });
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'Change location: Belgrade' })
    );
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Novi Sad' }));
    await waitFor(() => {
      expect(storedValues.get('dolceforte.locationId')).toBe('location-2');
    });
  });

  it('clears a saved location that is not in the company location list', async () => {
    const storedValues = new Map<string, string>([
      ['dolceforte.locationId', 'removed-location'],
    ]);
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((key: string) => storedValues.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) =>
        storedValues.set(key, value)
      ),
      removeItem: vi.fn((key: string) => storedValues.delete(key)),
    });
    mockFetch.mockImplementation(async (_url: string, init: RequestInit) => {
      const { query } = JSON.parse(String(init.body)) as { query: string };
      return {
        json: async () =>
          query.includes('SessionUser')
            ? { data: { sessionUser: null } }
            : query.includes('companyInfo')
              ? {
                  data: {
                    companyInfo: {
                      id: 'company-1',
                      name: 'DolceForte',
                      locations: [
                        {
                          id: 'location-1',
                          name: 'Belgrade',
                          currencySymbol: 'din',
                        },
                        {
                          id: 'location-2',
                          name: 'Novi Sad',
                          currencySymbol: 'din',
                        },
                      ],
                    },
                    chapters: [],
                  },
                }
              : { data: { getPublicProductsWithStock: [] } },
      };
    });

    render(
      <I18nProvider>
        <App />
      </I18nProvider>
    );

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(storedValues.has('dolceforte.locationId')).toBe(false);
  });

  it('auto logs in a user on app visit when server session is valid', async () => {
    mockFetch.mockResolvedValue({
      json: async () => ({
        data: {
          sessionUser: {
            id: '1',
            name: 'Marco',
            fullName: 'Marco Rossi',
            email: 'marco@example.com',
            phone: null,
          },
        },
      }),
    });

    render(
      <I18nProvider>
        <App />
      </I18nProvider>
    );

    expect(await screen.findByText('Hi, Marco')).toBeInTheDocument();
  });

  it('keeps restored user when concurrent company information arrives', async () => {
    let resolveSessionResponse!: (value: {
      data: { sessionUser: object };
    }) => void;
    let resolveCompanyResponse!: (value: {
      data: { companyInfo: null; chapters: [] };
    }) => void;
    mockFetch.mockImplementation(async (_url: string, init: RequestInit) => {
      const request = JSON.parse(String(init.body)) as { query: string };
      if (
        !request.query.includes('SessionUser') &&
        !request.query.includes('companyInfo')
      ) {
        return { json: async () => ({ data: { getDraft: null } }) };
      }
      return {
        json: () =>
          new Promise((resolve) => {
            if (request.query.includes('SessionUser')) {
              resolveSessionResponse = resolve;
            } else {
              resolveCompanyResponse = resolve;
            }
          }),
      };
    });

    render(
      <I18nProvider>
        <App />
      </I18nProvider>
    );

    const restoredUser = {
      id: '1',
      name: 'Marco',
      fullName: 'Marco Rossi',
      entityType: 'INDIVIDUAL',
      email: 'marco@example.com',
      phone: null,
    };

    await waitFor(() => {
      expect(resolveSessionResponse).toBeTypeOf('function');
      expect(resolveCompanyResponse).toBeTypeOf('function');
    });

    await act(async () => {
      resolveSessionResponse({ data: { sessionUser: restoredUser } });
      resolveCompanyResponse({
        data: { companyInfo: null, chapters: [] },
      });
    });

    expect(await screen.findByText('Hi, Marco')).toBeInTheDocument();
  });

  it('does not auto login when server session is missing or expired', async () => {
    mockFetch.mockResolvedValue({
      json: async () => ({ data: { sessionUser: null } }),
    });

    render(
      <I18nProvider>
        <App />
      </I18nProvider>
    );

    expect((await screen.findAllByText('DolceForte')).length).toBeGreaterThan(
      0
    );
    expect(screen.queryByText('Hi, Marco')).not.toBeInTheDocument();
  });

  it('renders localized price variations for the milk chocolate cheesecake', () => {
    mockFetch.mockResolvedValue({
      json: async () => ({ data: { sessionUser: null } }),
    });

    render(
      <I18nProvider>
        <App />
      </I18nProvider>
    );

    expect(screen.getAllByText('50 din').length).toBeGreaterThan(0);
    expect(screen.getAllByText('60 din').length).toBeGreaterThan(0);
    expect(screen.getAllByText('209 din').length).toBeGreaterThan(0);
  });

  it('updates the add-to-basket price when a cheesecake option is selected', () => {
    mockFetch.mockResolvedValue({
      json: async () => ({ data: { sessionUser: null } }),
    });

    render(
      <I18nProvider>
        <App />
      </I18nProvider>
    );

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Select Cube option for Cheesecake glazed in milk chocolate',
      })
    );

    expect(screen.getByTestId('product-price-15')).toHaveTextContent('50 din');

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Select Star option for Cheesecake glazed in milk chocolate',
      })
    );

    expect(screen.getByTestId('product-price-15')).toHaveTextContent('60 din');
  }, 10000);

  it('opens profile editing when the logged-in user name is clicked', async () => {
    mockFetch.mockResolvedValue({
      json: async () => ({
        data: {
          sessionUser: {
            id: '1',
            name: 'Marco',
            fullName: 'Marco Rossi',
            entityType: 'INDIVIDUAL',
            email: 'marco@example.com',
            phone: '+381600000000',
            pib: null,
            mbr: null,
            account: null,
            bank: null,
          },
        },
      }),
    });

    render(
      <I18nProvider>
        <App />
      </I18nProvider>
    );

    fireEvent.click((await screen.findAllByRole('button', { name: /marco/i } ))[0]);

    expect(await screen.findByText('Edit profile')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Marco')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Marco Rossi')).toBeInTheDocument();
  });
});
