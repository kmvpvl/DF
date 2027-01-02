import Navbar from './components/Navbar';
import AuthModal from './components/AuthModal';
import BasketDrawer, { type OrderPayload } from './components/BasketDrawer';
import Home from './components/sections/Home';
import Products, {
  PUBLIC_PRODUCT_FIELDS,
  SLIM_PRODUCT_FIELDS,
} from './components/sections/Products';
import Conversation from './components/sections/Conversation';
import Delivery from './components/sections/Delivery';
import Contacts from './components/sections/Contacts';
import Tool from './components/sections/Tool.tsx';
//import About from './components/sections/About';
import { I18nContext, type I18nContextValue } from './i18n/I18nContext';
import './App.css';
import Proto, {
  IProtoProps,
  IProtoState,
  LOCATION_STORAGE_KEY,
  User,
} from './proto';
import Instructions from './components/sections/instructions.tsx';
import {
  IOrder,
  IOrderProduct,
  OrderStatus,
} from './components/sections/Orders.tsx';
import { ICompany, ILocation } from '@df/types/company';
import { PublicProductData } from '@df/types/product';
import { IChapter } from '@df/types/chapter';
import { MLSTRING_FIELDS } from './types/gql';
import Customer from './components/sections/customer/customer.tsx';
import { DeliveryRules } from './components/deliveryRules/deliveryRules.tsx';
import { UsingRules } from './components/usingRules/usingRules.tsx';
import { PrivacyRules } from './components/privacyRules/privacyRules.tsx';
import Courier from './components/sections/Courier';
import DigitalSignage from './components/sections/DigitalSignage';

const API_URL = `${import.meta.env.VITE_API_BASE_URL}/graphql`;
//console.log('Using API URL:', API_URL);
const SESSION_DURATION_MINUTES = Number.parseInt(
  import.meta.env.VITE_SESSION_DURATION_MINUTES ?? '15',
  10
);
const SESSION_SYNC_INTERVAL_MS =
  (Number.isFinite(SESSION_DURATION_MINUTES) && SESSION_DURATION_MINUTES > 0
    ? SESSION_DURATION_MINUTES
    : 15) *
  60 *
  1000;
const SESSION_USER_QUERY = `
  query SessionUser {
    sessionUser {
      id
      name
      fullName
      staffAccess
      entityType
      email
      phone
      pib
      mbr
      account
      bank
      deliveryAddress
      pushSubscription
      courier {
        id
        baseLocation
        maxDeliveryRadiusKm
        isAvailable
      }
    }
  }
`;

const SAVE_PUSH_SUBSCRIPTION_MUTATION = `
  mutation SavePushSubscription($subscription: JSON!) {
    savePushSubscription(subscription: $subscription) {
      id
      pushSubscription
    }
  }
`;

const REMOVE_PUSH_SUBSCRIPTION_MUTATION = `
  mutation RemovePushSubscription($endpoint: String!) {
    removePushSubscription(endpoint: $endpoint) {
      id
      pushSubscription
    }
  }
`;

const getPushSubscriptionEndpoints = (
  value: User['pushSubscription']
): string[] => {
  const subscriptions = Array.isArray(value) ? value : value ? [value] : [];
  return subscriptions.flatMap((subscription) => {
    if (
      typeof subscription !== 'object' ||
      subscription === null ||
      !('endpoint' in subscription) ||
      typeof subscription.endpoint !== 'string'
    ) {
      return [];
    }
    return [subscription.endpoint];
  });
};

const SEND_ORDER_BY_EMAIL_MUTATION = `
  mutation SendOrderByEmail($input: SendOrderInput!) {
    sendOrderByEmail(input: $input)
  }
`;

const QUERY_COMPANY_INFO = `
query {
  companyInfo {
    id
    name
    locations {
      id
      name
      timezone
      currencyCode
      currencySymbol
      openingHours
      isManuallyPaused
      pausedUntil
      openingBufferMinutes
      closingCutoffMinutes
      availablePaymentMethods
      availableShippingMethods
      createdAt
      updatedAt
    }
    createdAt
    updatedAt
  }
  chapters {
    id
    name ${MLSTRING_FIELDS}
    description ${MLSTRING_FIELDS}
    sortOrder
  }
}`;

const QUERY_PUBLIC_STOCKS = `
query {
  getPublicProductsWithStock {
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
}`;

//interface AppProps extends Record<string, never>;
interface AppProps extends IProtoProps {}

interface ConversationTarget {
  orderId?: string;
  productId?: string;
  subject: string;
}

interface AppState extends IProtoState {
  currentPage: string;
  activeChapter: string;
  basket?: IOrder;
  isLoadingBasket: boolean;
  basketOpen: boolean;
  authOpen: boolean;
  authInitialTab: 'login' | 'signup';
  authInitialSignupEntityType: 'INDIVIDUAL' | 'LEGAL_ENTITY';
  authEditingUser: User | null;
  pendingProduct: IOrderProduct | null;
  pendingConversation: ConversationTarget | null;
  conversationTarget: ConversationTarget | null;
  products: PublicProductData[];
  chapters: IChapter[];
  isPushSubscribedOnCurrentDevice: boolean;
  objectId?: string;
  showDeliveryRules?: boolean;
  showPrivacyPolicy?: boolean;
  showTermsOfUse?: boolean;
  locationPickerOpen: boolean;
}

interface SessionUserQueryData {
  sessionUser: User | null;
  companyInfo: ICompany | null;
}

class App extends Proto<AppProps, AppState> {
  static contextType = I18nContext;
  declare context: I18nContextValue | null;
  private sessionSyncTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private sessionRestoreRequestId = 0;

  state: AppState = {
    user: null,
    companyInfo: null,
    currentLocation: null,
    currentPage:
      typeof window !== 'undefined' && window.location.pathname.split('/')[1]
        ? window.location.pathname.split('/')[1]
        : 'home',
    activeChapter:
      typeof window !== 'undefined' && window.location.pathname.split('/')[2]
        ? window.location.pathname.split('/')[2]
        : 'Orders',
    objectId:
      typeof window !== 'undefined' && window.location.pathname.split('/')[3]
        ? window.location.pathname.split('/')[3]
        : undefined,
    isLoadingBasket: false,
    basketOpen: false,
    authOpen:
      typeof window !== 'undefined' &&
      Boolean(new URLSearchParams(window.location.search).get('resetPassword')),
    authInitialTab: 'login',
    authInitialSignupEntityType: 'INDIVIDUAL',
    authEditingUser: null,
    pendingProduct: null,
    pendingConversation: null,
    conversationTarget: null,
    products: [],
    chapters: [],
    isPushSubscribedOnCurrentDevice: false,
    locationPickerOpen: false,
  };

  async fetchCompanyInfo() {
    try {
      const data = await this.gql<{
        companyInfo: ICompany | null;
        chapters: IChapter[];
      }>(QUERY_COMPANY_INFO);
      const { companyInfo, chapters } = data;
      const locations = companyInfo?.locations ?? [];
      const requestedLocationId = new URLSearchParams(
        window.location.search
      ).get('locationId');
      const requestedLocation = locations.find(
        (location) => location.id === requestedLocationId
      );
      const savedLocationId = localStorage.getItem(LOCATION_STORAGE_KEY);
      const savedLocationIsValid = locations.some(
        (location) => location.id === savedLocationId
      );
      let currentLocation =
        requestedLocation?.id ??
        (savedLocationIsValid ? savedLocationId : null);
      if (savedLocationId && !savedLocationIsValid) {
        localStorage.removeItem(LOCATION_STORAGE_KEY);
      }
      if (requestedLocation) {
        localStorage.setItem(LOCATION_STORAGE_KEY, requestedLocation.id);
      }
      if (locations.length === 1) {
        currentLocation = locations[0].id;
        localStorage.setItem(LOCATION_STORAGE_KEY, currentLocation);
      }
      this.setState(
        {
          companyInfo,
          currentLocation,
          locationPickerOpen: locations.length > 1 && !currentLocation,
          chapters: Array.isArray(chapters) ? chapters : [],
        },
        () => {
          if (currentLocation) {
            void this.fetchProducts();
            if (this.state.user) {
              void this.getReserves();
            }
          }
        }
      );
    } catch (error) {
      console.error('Failed to load company information:', error);
    }
  }

  async fetchProducts() {
    if (!this.state.currentLocation) return;

    try {
      const data = await this.gql<{
        getPublicProductsWithStock: PublicProductData[];
      }>(QUERY_PUBLIC_STOCKS);
      const { getPublicProductsWithStock } = data;
      if (!Array.isArray(getPublicProductsWithStock)) {
        throw new Error('Products response does not contain a product list.');
      }
      this.setState({ products: getPublicProductsWithStock });
    } catch (error) {
      console.error('Failed to load public products:', error);
    }
  }

  componentDidMount() {
    if (window.location.pathname.startsWith('/tv/')) return;
    void this.restoreSessionFromServer();
    this.scheduleSessionSync();
    void this.fetchCompanyInfo();
    window.addEventListener('popstate', this.syncPageFromLocation);
  }

  componentWillUnmount() {
    this.clearSessionSync();
    window.removeEventListener('popstate', this.syncPageFromLocation);
  }

  private refreshPushSubscriptionState = async (
    user: User | null | undefined = this.state.user
  ) => {
    if (
      !user ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    ) {
      this.setState({ isPushSubscribedOnCurrentDevice: false });
      return;
    }

    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (this.state.user?.id !== user.id) return;
      this.setState({
        isPushSubscribedOnCurrentDevice: Boolean(
          subscription &&
          getPushSubscriptionEndpoints(user.pushSubscription).includes(
            subscription.endpoint
          )
        ),
      });
    } catch (error) {
      console.error('Failed to check this device push subscription:', error);
      this.setState({ isPushSubscribedOnCurrentDevice: false });
    }
  };

  private syncPageFromLocation = () => {
    this.setState({
      currentPage:
        typeof window !== 'undefined' && window.location.pathname.split('/')[1]
          ? window.location.pathname.split('/')[1]
          : 'home',
      activeChapter:
        typeof window !== 'undefined' && window.location.pathname.split('/')[2]
          ? window.location.pathname.split('/')[2]
          : 'Orders',
      objectId:
        typeof window !== 'undefined' && window.location.pathname.split('/')[3]
          ? window.location.pathname.split('/')[3]
          : undefined,
    });
  };

  private navigateTo = (
    path:
      | '/'
      | '/tool'
      | '/customer'
      | '/customer/Conversations'
      | '/courier'
      | '/courier/Orders'
      | '/courier/Conversations'
  ) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    this.syncPageFromLocation();
  };

  private isStaffUser = (user: User | null): boolean => {
    return user?.staffAccess === true;
  };

  private openLocationPicker = () => {
    this.setState({ locationPickerOpen: true });
  };

  private pauseLocation = async (pausedUntil: Date | null) => {
    await this.gql<{ pauseLocation: ILocation }>(
      `mutation PauseLocation($pausedUntil: DateTime) {
        pauseLocation(pausedUntil: $pausedUntil) { id isManuallyPaused pausedUntil }
      }`,
      { pausedUntil: pausedUntil?.toISOString() ?? null }
    );
    await this.fetchCompanyInfo();
  };

  private resumeLocation = async () => {
    await this.gql<{ resumeLocation: ILocation }>(
      `mutation ResumeLocation {
        resumeLocation { id isManuallyPaused pausedUntil }
      }`
    );
    await this.fetchCompanyInfo();
  };

  private selectLocation = (locationId: string) => {
    const location = this.state.companyInfo?.locations.find(
      (companyLocation) => companyLocation.id === locationId
    );
    if (!location) {
      console.error(`Cannot select unknown location '${locationId}'.`);
      return;
    }

    localStorage.setItem(LOCATION_STORAGE_KEY, location.id);
    this.setState(
      {
        currentLocation: location.id,
        locationPickerOpen: false,
      },
      () => {
        void this.fetchProducts();
        if (this.state.user) {
          void this.getReserves();
        }
      }
    );
  };

  private closeLocationPicker = () => {
    if (this.state.currentLocation) {
      this.setState({ locationPickerOpen: false });
    }
  };

  private clearSessionSync = () => {
    if (this.sessionSyncTimeoutId) {
      clearTimeout(this.sessionSyncTimeoutId);
      this.sessionSyncTimeoutId = null;
    }
  };

  private scheduleSessionSync = () => {
    this.clearSessionSync();
    this.sessionSyncTimeoutId = setTimeout(() => {
      void this.restoreSessionFromServer();
      this.scheduleSessionSync();
    }, SESSION_SYNC_INTERVAL_MS);
  };

  private restoreSessionFromServer = async () => {
    const requestId = ++this.sessionRestoreRequestId;
    try {
      const response = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ query: SESSION_USER_QUERY, variables: {} }),
      });

      if (response.ok === false) {
        throw new Error(`Session request failed with HTTP ${response.status}`);
      }

      const json = (await response.json()) as {
        data?: SessionUserQueryData;
        errors?: { message: string }[];
      };
      if (requestId !== this.sessionRestoreRequestId) return;
      if (json.errors?.length) {
        console.error(
          'Failed to restore session:',
          json.errors.map(({ message }) => message).join('; ')
        );
        return;
      }

      if (!json.data || !('sessionUser' in json.data)) {
        console.error('Session response does not contain sessionUser.');
        return;
      }

      const user = json.data?.sessionUser;
      if (user && (!user.id || !user.email)) {
        console.error('Session response contains an invalid user object.');
        return;
      }

      this.setState({ user: user ?? null }, () => {
        if (!user && this.state.currentPage === 'courier') {
          this.setState({
            authOpen: true,
            authInitialTab: 'login',
            authEditingUser: null,
          });
        }
        void this.refreshPushSubscriptionState(user ?? null);
        if (user && this.state.currentLocation) void this.getReserves();
      });
    } catch (error) {
      if (requestId !== this.sessionRestoreRequestId) return;
      console.error('Failed to restore session:', error);
    }
  };

  private async getReserves(): Promise<IOrder | null> {
    const GET_RESERVES_BY_USER = `
    query Reserves {
      getDraft { 
        id
        number
        numberInt
        customerName
        customerUserId
        orderDate
        orderDateReady
        status
        totalPrice
        deliveryFee
        isPaid
        paymentMethod
        deliveryAddress
        shippingMethod
        trackingNumber
        managerId
        notes
        createdAt
        updatedAt
        locationId
        products {
          id
          orderId
          productId
          variantId
          quantity
          dateReady
          createdAt
          updatedAt
          sortOrder
          variantLabel
          price
          product {
            ${SLIM_PRODUCT_FIELDS}
          }
        }
      }
    }`;
    const data = await this.gql(GET_RESERVES_BY_USER, { state: 'DRAFT' });
    const order: IOrder = (data as any).getDraft;
    if (!order) return null;
    this.setState(
      (prevState) => ({
        ...prevState,
        isLoadingBasket: true,
        basket: order,
      }),
      () => {
        this.setState({ isLoadingBasket: false });
      }
    );
    return order;
  }

  private async reserveBasket(basket: IOrder) {
    const RESERVE_MUTATION = `
      mutation Reserve($input: CreateOrderInput!) {
        draft(input: $input) {
          id
          number
          numberInt
          customerName
          customerUserId
          orderDate
          orderDateReady
          status
          totalPrice
          deliveryFee
          isPaid
          paymentMethod
          deliveryAddress
          shippingMethod
          trackingNumber
          managerId
          notes
          createdAt
          updatedAt
          locationId
          products {
            id
            orderId
            productId
            variantId
            quantity
            dateReady
            createdAt
            updatedAt
            sortOrder
            variantLabel
            price
            product {
              ${SLIM_PRODUCT_FIELDS}
            }
          }
        }
      }
    `;

    // Если корзина пустая, возможно, нужно очистить бронь на сервере или просто выйти
    //if (basket.products.length === 0) return null;
    // Если запрос уже выполняется, выходим, чтобы не плодить фантомы
    if (this.state.isLoadingBasket) return null;

    // Включаем блокировку
    //this.setState({ isLoadingBasket: true });
    try {
      const dataPromise = this.gql(RESERVE_MUTATION, {
        input: {
          ...basket,
          customerName: this.state.user?.fullName,
          products: basket.products.map((p) => ({
            productId: p.productId,
            variantId: p.variantId,
            quantity: p.quantity,
            sortOrder: p.sortOrder,
            variantLabel: p.variantLabel,
          })),
        },
      });
      this.setState({ isLoadingBasket: true });
      dataPromise
        .finally(() => {
          //this.setState({ ...this.state, isLoadingBasket: false });
          this.fetchProducts();
        })
        .then((data) => {
          const order: IOrder = (data as any).draft;
          this.setState(
            {
              basket: order,
              isLoadingBasket: true,
            },
            () => {
              this.setState({ isLoadingBasket: false });
            }
          );
        })
        .catch((error) => {
          console.error('Ошибка при резервировании корзины:', error);
          return null;
        });
    } catch (error) {
      console.error('Ошибка при резервировании корзины:', error);
      debugger;
      this.setState({ isLoadingBasket: false });
    }
  }

  componentDidUpdate(_: Readonly<{}>, prevState: Readonly<AppState>) {
    if (prevState.basket !== this.state.basket) {
      if (this.state.basket && !this.state.isLoadingBasket)
        this.reserveBasket(this.state.basket);
    }
  }

  addToBasket = (product: IOrderProduct) => {
    let updatedBasket: IOrder;
    if (this.state.basket) {
      updatedBasket = { ...this.state.basket };
    } else {
      updatedBasket = {
        status: OrderStatus.DRAFT,
        orderDate: new Date(),
        products: [],
      };
    }
    if (
      !updatedBasket.products.some((el) => {
        if (
          el.productId === product.productId &&
          (product.variantId
            ? el.variantId === product.variantId
            : el.variantLabel === product.variantLabel)
        ) {
          el.quantity += 1;
          return true;
        } else return false;
      })
    ) {
      updatedBasket.products.push({
        productId: product.productId!,
        variantId: product.variantId,
        quantity: 1,
        sortOrder: updatedBasket.products.length,
        variantLabel: product.variantLabel,
      });
    }

    this.setState({ basket: updatedBasket });
  };

  handleAddToBasket = (product: IOrderProduct) => {
    if (!this.state.user) {
      this.setState({
        pendingProduct: product,
        pendingConversation: null,
        authOpen: true,
        authInitialTab: 'login',
        authInitialSignupEntityType: 'INDIVIDUAL',
        authEditingUser: null,
      });
      return;
    }

    this.addToBasket(product);
  };

  private openConversation = (target: ConversationTarget) => {
    if (!this.state.currentLocation) {
      console.error('Cannot open a conversation without a selected location.');
      return;
    }
    if (!this.state.user) {
      this.setState({
        pendingConversation: target,
        authOpen: true,
        authInitialTab: 'login',
        authInitialSignupEntityType: 'INDIVIDUAL',
        authEditingUser: null,
        basketOpen: false,
      });
      return;
    }
    this.setState({ conversationTarget: target, basketOpen: false });
  };

  handleAskAboutProduct = (product: PublicProductData) => {
    if (!product.id) {
      console.error(
        'Cannot start a product conversation without a product id.'
      );
      return;
    }
    const productName = this.toString(product.name);
    this.openConversation({
      productId: product.id,
      subject: `${this.ML('Question about')} ${productName}`,
    });
  };

  handleOpenOrderConversation = (orderId: string) => {
    this.openConversation({
      orderId,
      subject:
        `${this.ML('Question about order')} ${this.state.basket?.number ?? ''}`.trim(),
    });
  };

  handleLegalEntityCtaClick = () => {
    this.setState(
      {
        authOpen: true,
        basketOpen: false,
        pendingProduct: null,
        pendingConversation: null,
        authInitialTab: 'signup',
        authInitialSignupEntityType: 'LEGAL_ENTITY',
        authEditingUser: null,
      },
      () => {
        this.getReserves();
      }
    );
  };

  handleCtaClick = () => {
    this.setState(
      {
        authOpen: true,
        basketOpen: false,
        pendingProduct: null,
        pendingConversation: null,
        authInitialTab: 'signup',
        authInitialSignupEntityType: 'INDIVIDUAL',
        authEditingUser: null,
      },
      () => {
        this.getReserves();
      }
    );
  };

  handleUserEditClick = () => {
    if (!this.state.user) {
      return;
    }

    this.setState({
      authOpen: true,
      basketOpen: false,
      pendingProduct: null,
      pendingConversation: null,
      authInitialTab: 'signup',
      authInitialSignupEntityType: this.state.user.entityType,
      authEditingUser: this.state.user,
    });
  };

  handleAuthSuccess = (loggedInUser: User) => {
    this.sessionRestoreRequestId += 1;
    const pendingConversation = this.state.pendingConversation;
    this.setState(
      () => ({
        user: loggedInUser,
        authOpen: false,
        authInitialTab: 'login',
        authInitialSignupEntityType: 'INDIVIDUAL',
        authEditingUser: null,
      }),
      () => {
        void this.refreshPushSubscriptionState(loggedInUser);
        const reservesPromise = this.getReserves().catch((error: unknown) => {
          console.error(
            'Failed to restore the draft after authentication:',
            error
          );
          return null;
        });
        if (pendingConversation?.orderId) {
          void reservesPromise.then((draft) => {
            this.setState({
              conversationTarget: {
                ...pendingConversation,
                ...(pendingConversation.orderId && draft?.id
                  ? { orderId: draft.id }
                  : {}),
              },
              pendingConversation: null,
            });
          });
        } else if (pendingConversation) {
          this.setState({
            conversationTarget: pendingConversation,
            pendingConversation: null,
          });
        }
        if (this.state.pendingProduct) {
          const product = this.state.pendingProduct;
          this.addToBasket({
            productId: product.productId,
            variantId: product.variantId,
            quantity: 1,
            variantLabel: product.variantLabel,
          });

          this.setState({ pendingProduct: null });
        }
      }
    );
  };

  handleCloseAuth = () => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('resetPassword');
      window.history.replaceState(
        {},
        '',
        `${url.pathname}${url.search}${url.hash}`
      );
    }
    this.setState({
      authOpen: false,
      pendingProduct: null,
      pendingConversation: null,
      authInitialTab: 'login',
      authInitialSignupEntityType: 'INDIVIDUAL',
      authEditingUser: null,
    });
  };

  handleOpenBasket = () => {
    this.setState({ basketOpen: true });
  };

  handleCloseBasket = () => {
    this.setState({ basketOpen: false });
  };

  handleOpenToolPage = () => {
    this.navigateTo('/tool');
  };

  handleOpenHomePage = () => {
    this.navigateTo('/');
  };

  handleOpenCustomerConversations = () => {
    this.navigateTo('/customer/Conversations');
  };

  handleOpenCourierPage = () => {
    this.navigateTo('/courier/Orders');
  };

  handleCourierChapterChange = (chapter: string) => {
    if (chapter !== 'Orders' && chapter !== 'Conversations') return;
    this.navigateTo(`/courier/${chapter}`);
  };

  handleToolChapterChange = (chapter: string) => {
    this.setState({ activeChapter: chapter });
  };

  handleOpenLogin = () => {
    this.setState({
      authOpen: true,
      authInitialTab: 'login',
      authInitialSignupEntityType: 'INDIVIDUAL',
      authEditingUser: null,
    });
  };

  handleIncreaseBasketItemQty = (
    id: string,
    variantId?: string | null,
    variantLabel?: string
  ) => {
    this.setState((prevState) => {
      return {
        ...prevState,
        basket: {
          ...prevState.basket,
          status: prevState.basket!.status!,
          products: prevState.basket?.products.map((el) => ({
            ...el,
            quantity:
              el.productId === id &&
              (variantId
                ? el.variantId === variantId
                : el.variantLabel === variantLabel)
                ? el.quantity + 1
                : el.quantity,
          }))!,
        },
      };
    });
  };

  handleDecreaseBasketItemQty = (
    id: string,
    variantId?: string | null,
    variantLabel?: string
  ) => {
    this.setState((prevState) => {
      return {
        ...prevState,
        basket: {
          ...prevState.basket,
          status: prevState.basket!.status!,
          products: prevState
            .basket!.products.map((el) => ({
              ...el,
              quantity:
                el.productId === id &&
                (variantId
                  ? el.variantId === variantId
                  : el.variantLabel === variantLabel)
                  ? el.quantity - 1
                  : el.quantity,
            }))
            .filter((el) => el.quantity > 0)!,
        },
      };
    });
  };

  handleRemoveBasketItem = (
    id: string,
    variantId?: string | null,
    variantLabel?: string
  ) => {
    this.setState((prevState) => {
      return {
        ...prevState,

        basket: {
          ...prevState.basket,
          status: prevState.basket!.status!,
          products: prevState.basket?.products
            .map((el) => ({
              ...el,
              quantity:
                el.productId === id &&
                (variantId
                  ? el.variantId === variantId
                  : el.variantLabel === variantLabel)
                  ? 0
                  : el.quantity,
            }))
            .filter((el) => el.quantity > 0)!,
        },
      };
    });
  };

  handleSubmitOrder = async (payload: OrderPayload) => {
    const data = await this.gql<{ sendOrderByEmail: boolean }>(
      SEND_ORDER_BY_EMAIL_MUTATION,
      {
        input: payload,
      }
    );
    if (data.sendOrderByEmail !== true) {
      throw new Error(this.ML('Failed to place order.'));
    }

    this.setState((prevState) => ({
      basket: undefined,
      user: prevState.user
        ? { ...prevState.user, phone: payload.customerPhone }
        : prevState.user,
    }));
  };

  async subscribeUserToPush() {
    function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
      const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
      const base64 = (base64String + padding)
        .replace(/-/g, '+')
        .replace(/_/g, '/');
      const rawData = window.atob(base64);
      const outputArray = new Uint8Array(rawData.length);
      for (let i = 0; i < rawData.length; ++i) {
        outputArray[i] = rawData.charCodeAt(i);
      }
      // Возвращаем чистый ArrayBuffer
      return outputArray.buffer as ArrayBuffer;
    }

    const isIOS =
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' &&
        typeof navigator.maxTouchPoints === 'number' &&
        navigator.maxTouchPoints > 1);
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as typeof window.navigator & { standalone?: boolean })
        .standalone === true;

    // iOS exposes Web Push only while the PWA is launched in standalone mode.
    // Android Chrome supports subscriptions in both installed PWA and browser mode.
    if (isIOS && !isStandalone) {
      alert(
        this.ML(
          'To receive push notifications on iOS, please install the app to your home screen and open it from there.'
        )
      );
      return;
    }

    if (
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window
    ) {
      try {
        const registration = await navigator.serviceWorker.register('/sw.js');
        await navigator.serviceWorker.ready;

        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          console.error('Права на уведомления не получены');
          return;
        }

        const VAPID_PUBLIC_KEY = import.meta.env.VITE_PUBLIC_VAPID_KEY;
        if (!VAPID_PUBLIC_KEY) {
          throw new Error('VITE_PUBLIC_VAPID_KEY is not configured');
        }

        let subscription = await registration.pushManager.getSubscription();
        const currentApplicationServerKey =
          subscription?.options.applicationServerKey;
        const expectedApplicationServerKey =
          urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
        let subscriptionMatchesVapidKey = false;
        if (currentApplicationServerKey) {
          const currentKey = new Uint8Array(currentApplicationServerKey);
          const expectedKey = new Uint8Array(expectedApplicationServerKey);
          subscriptionMatchesVapidKey =
            currentKey.length === expectedKey.length &&
            currentKey.every((byte, index) => byte === expectedKey[index]);
        }
        if (subscription && !subscriptionMatchesVapidKey) {
          await subscription.unsubscribe();
          subscription = null;
        }
        if (!subscription) {
          subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
          });
        }
        //console.log(subscription);

        const newData = await this.gql<{
          savePushSubscription: Pick<User, 'id' | 'pushSubscription'>;
        }>(SAVE_PUSH_SUBSCRIPTION_MUTATION, {
          subscription: subscription.toJSON(),
        });

        this.sessionRestoreRequestId += 1;
        this.setState(
          (state) => ({
            user: state.user
              ? {
                  ...state.user,
                  pushSubscription:
                    newData.savePushSubscription.pushSubscription,
                }
              : state.user,
          }),
          () => void this.refreshPushSubscriptionState()
        );
      } catch (error) {
        console.error('Ошибка подписки:', error);
      }
    }
  }

  async unsubscribeUserFromPush() {
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (!subscription) {
        await this.refreshPushSubscriptionState();
        return;
      }

      const data = await this.gql<{
        removePushSubscription: Pick<User, 'id' | 'pushSubscription'>;
      }>(REMOVE_PUSH_SUBSCRIPTION_MUTATION, {
        endpoint: subscription.endpoint,
      });
      this.sessionRestoreRequestId += 1;
      this.setState((state) => ({
        user: state.user
          ? {
              ...state.user,
              pushSubscription: data.removePushSubscription.pushSubscription,
            }
          : state.user,
        isPushSubscribedOnCurrentDevice: false,
      }));
      await subscription.unsubscribe();
    } catch (error) {
      console.error('Failed to unsubscribe this device from push:', error);
      alert(
        this.ML(
          'Could not unsubscribe this device from push notifications. Please try again.'
        ).toString()
      );
    }
  }

  render() {
    if (window.location.pathname.startsWith('/tv/')) {
      return <DigitalSignage />;
    }

    const i18n = this.context;
    if (!i18n) {
      throw new Error('App must be used within I18nProvider');
    }

    const passwordResetToken =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('resetPassword')
        : null;
    const {
      user,
      currentPage,
      activeChapter: activeToolChapter,
      basket,
      basketOpen,
      authOpen,
      authInitialTab,
      authInitialSignupEntityType,
      authEditingUser,
      companyInfo,
    } = this.state;
    const basketCount =
      basket?.products?.reduce((sum, i) => sum + i.quantity, 0) ?? 0;
    const isStaffUser = user ? this.isStaffUser(user) : false;
    const isToolPage = currentPage === 'tool';
    const canAccessTool = isToolPage && isStaffUser;
    const isCourierUser = Boolean(user?.courier);
    const isCourierPage = currentPage === 'courier';

    const locationPicker =
      this.state.locationPickerOpen && companyInfo && !isCourierPage ? (
        <div className="modal-overlay location-picker-overlay">
          <section
            className="modal location-picker"
            role="dialog"
            aria-modal="true"
            aria-labelledby="location-picker-title"
          >
            <header className="modal-header">
              <div className="modal-header-text">
                <h2 id="location-picker-title">
                  {this.ML('Choose your location').toString()}
                </h2>
                <p>
                  {this.ML('Select the location you want to use.').toString()}
                </p>
              </div>
              {this.state.currentLocation && (
                <button
                  className="modal-close"
                  type="button"
                  aria-label={this.ML('Close location selector').toString()}
                  onClick={this.closeLocationPicker}
                >
                  ×
                </button>
              )}
            </header>
            <div className="location-options">
              {companyInfo.locations.map((location) => (
                <button
                  className={`location-option${location.id === this.state.currentLocation ? ' selected' : ''}`}
                  key={location.id}
                  type="button"
                  onClick={() => this.selectLocation(location.id)}
                >
                  <span>{location.name}</span>
                  {location.id === this.state.currentLocation && (
                    <span aria-hidden="true">✓</span>
                  )}
                </button>
              ))}
            </div>
          </section>
        </div>
      ) : null;

    return this.state.currentPage === 'customer' ? (
      <>
        <Customer
          user={this.state.user}
          companyInfo={this.state.companyInfo}
          currentLocation={this.state.currentLocation}
          chapter={this.state.activeChapter}
          objectId={this.state.objectId}
          onHome={this.handleOpenHomePage}
          onLoginRequired={this.handleOpenLogin}
          onCloseAuth={this.handleCloseAuth}
          onLocationClick={this.openLocationPicker}
        />
        {authOpen && (
          <AuthModal
            onSuccess={this.handleAuthSuccess}
            onClose={this.handleCloseAuth}
            pendingProductName={null}
            initialTab={authInitialTab}
            initialSignupEntityType={authInitialSignupEntityType}
            editingUser={authEditingUser}
            passwordResetToken={passwordResetToken}
            language={this.getLanguage()}
          />
        )}
        {locationPicker}
      </>
    ) : (
      <div className="app">
        <Navbar
          user={user}
          companyInfo={companyInfo}
          currentLocation={this.state.currentLocation}
          isToolPage={isToolPage}
          isStaffUser={isStaffUser}
          isCourierUser={isCourierUser}
          isCourierPage={isCourierPage}
          basketCount={basketCount}
          onUserClick={this.handleUserEditClick}
          onBasketClick={this.handleOpenBasket}
          onCustomerClick={this.handleOpenCustomerConversations}
          onToolClick={this.handleOpenToolPage}
          onCourierClick={this.handleOpenCourierPage}
          onCourierChapterChange={this.handleCourierChapterChange}
          onHomeClick={this.handleOpenHomePage}
          activeToolChapter={activeToolChapter}
          onToolChapterChange={this.handleToolChapterChange}
          onLocationClick={this.openLocationPicker}
          onPauseLocation={this.pauseLocation}
          onResumeLocation={this.resumeLocation}
          onLanguageChanged={(lang) =>
            this.gql(
              `mutation setUserLanguage($lang: String!){
            setUserLanguage(lang: $lang) {
              id
            }
          }`,
              { lang }
            )
          }
        />
        <main
          className={isToolPage || isCourierPage ? 'staff-main' : undefined}
        >
          {isCourierPage ? (
            isCourierUser ? (
              <Courier
                user={user}
                companyInfo={companyInfo}
                currentLocation={this.state.currentLocation}
                chapter={activeToolChapter}
                objectId={this.state.objectId}
              />
            ) : (
              <section className="tool-access-denied" aria-live="polite">
                <h1 className="section-title">{this.ML('Restricted')}</h1>
              </section>
            )
          ) : isToolPage ? (
            canAccessTool ? (
              <Tool
                activeChapter={activeToolChapter}
                objectId={this.state.objectId}
                user={user}
                companyInfo={companyInfo}
                currentLocation={this.state.currentLocation}
              />
            ) : (
              <section className="tool-access-denied" aria-live="polite">
                <div className="tool-access-denied-inner">
                  <p className="section-label">Restricted</p>
                  <h1 className="section-title">
                    {this.ML('Tool').toString()} {this.ML('page').toString()}
                  </h1>
                  <p className="section-desc">
                    This page is available only to authorized staff members.
                  </p>
                  <div className="tool-access-actions">
                    {!user ? (
                      <button
                        className="btn-primary"
                        onClick={this.handleOpenLogin}
                      >
                        {this.ML('Login').toString()}
                      </button>
                    ) : null}
                    <button
                      className="btn-primary"
                      onClick={this.handleOpenHomePage}
                    >
                      {this.ML('Home').toString()}
                    </button>
                  </div>
                </div>
              </section>
            )
          ) : (
            <>
              <Home
                user={this.state.user}
                onLegalEntityCtaClick={this.handleLegalEntityCtaClick}
                onCtaClick={this.handleCtaClick}
                userEntityType={user?.entityType ?? null}
                isLoggedIn={Boolean(user)}
                isPushSubscribed={this.state.isPushSubscribedOnCurrentDevice}
                onPushSubscribe={this.subscribeUserToPush.bind(this)}
                onPushUnsubscribe={this.unsubscribeUserFromPush.bind(this)}
              />
              <Products
                user={this.state.user}
                currentLocation={this.state.currentLocation}
                companyInfo={this.state.companyInfo}
                onAddToBasket={this.handleAddToBasket}
                onAskAboutProduct={this.handleAskAboutProduct}
                onLegalEntityCtaClick={this.handleLegalEntityCtaClick}
                products={this.state.products}
                chapters={this.state.chapters}
              />
              <Delivery />
              <Contacts />
              <Instructions />
            </>
          )}
        </main>
        <footer className="footer">
          <strong>DolceForte</strong> &copy; {new Date().getFullYear()} -{' '}
          {this.ML(
            'Production of Italian and Russian desserts, cheese and cottage cheese'
          ).toString()}
          <div>
            <span
              onClick={() =>
                this.setState({ showTermsOfUse: !this.state.showTermsOfUse })
              }
            >
              {this.ML(
                'Terms of use, payment methods, and refund procedures'
              ).toString()}
            </span>
            <span
              onClick={() =>
                this.setState({
                  showPrivacyPolicy: !this.state.showPrivacyPolicy,
                })
              }
            >
              {this.ML('Privacy Policy').toString()}
            </span>
            <span
              onClick={() =>
                this.setState({
                  showDeliveryRules: !this.state.showDeliveryRules,
                })
              }
            >
              {this.ML('Review the delivery terms and conditions').toString()}
            </span>
          </div>
          <div
            className="using-rules-payment-logos"
            aria-label="Podržane kartice i banke"
          >
            <img src="/assets/brand/payments/dinacard.png" alt="DinaCard" />
            <img src="/assets/brand/payments/visa.svg" alt="Visa" />
            <img src="/assets/brand/payments/ma_symbol.svg" alt="Mastercard" />
            <img
              src="/assets/brand/payments/verified-by-visa_mastercard_securecode-copy.png"
              alt="Verified by Mastercard, Visa Secure, Dinacard Secure"
            />
            <img
              src="/assets/brand/payments/postanska-stedionica.svg"
              alt="Banka Poštanska štedionica"
              style={{ backgroundColor: 'navy' }}
            />
            <img
              src="/assets/brand/payments/narodna-banka-srbije.svg"
              alt="Narodna banka Srbije"
            />
            <img src="/assets/brand/payments/ips_logo.svg" alt="IPS" />
          </div>
        </footer>
        {authOpen && (
          <AuthModal
            onSuccess={this.handleAuthSuccess}
            onClose={this.handleCloseAuth}
            pendingProductName={null}
            initialTab={authInitialTab}
            initialSignupEntityType={authInitialSignupEntityType}
            editingUser={authEditingUser}
            passwordResetToken={passwordResetToken}
            language={this.getLanguage()}
          />
        )}
        <BasketDrawer
          companyInfo={this.state.companyInfo}
          currentLocation={this.state.currentLocation}
          isOpen={basketOpen}
          user={user}
          order={basket}
          onClose={this.handleCloseBasket}
          onIncreaseQty={this.handleIncreaseBasketItemQty}
          onDecreaseQty={this.handleDecreaseBasketItemQty}
          onRemoveItem={this.handleRemoveBasketItem}
          onSubmitOrder={this.handleSubmitOrder}
          onOpenOrderConversation={this.handleOpenOrderConversation}
          isPushSubscribedOnCurrentDevice={
            this.state.isPushSubscribedOnCurrentDevice
          }
          onPushSubscribe={this.subscribeUserToPush.bind(this)}
          onPushUnsubscribe={this.unsubscribeUserFromPush.bind(this)}
          onOpenUsingRules={() => this.setState({ showTermsOfUse: true })}
          onOpenDeliveryRules={() => this.setState({ showDeliveryRules: true })}
          disableConrols={this.state.isLoadingBasket}
        />
        {this.state.conversationTarget && (
          <Conversation
            user={user}
            currentLocation={this.state.currentLocation}
            orderId={this.state.conversationTarget.orderId}
            productId={this.state.conversationTarget.productId}
            initialSubject={this.state.conversationTarget.subject}
            mode="modal"
            onClose={() => this.setState({ conversationTarget: null })}
          />
        )}
        {this.state.showDeliveryRules && (
          <DeliveryRules
            onClose={() => this.setState({ showDeliveryRules: false })}
          />
        )}
        {this.state.showPrivacyPolicy && (
          <PrivacyRules
            onClose={() => this.setState({ showPrivacyPolicy: false })}
          />
        )}
        {this.state.showTermsOfUse && (
          <UsingRules
            onClose={() => this.setState({ showTermsOfUse: false })}
          />
        )}
        {locationPicker}
      </div>
    );
  }
}

export default App;
