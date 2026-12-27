import Proto, { IProtoProps, IProtoState } from '../../../proto';
import './customer.css';
import { SLIM_PRODUCT_FIELDS } from '../Products';
import { IOrder } from '../Orders';
import type { IConversation } from '@df/types/communication';
import Conversation from '../Conversation';
import type { IMLString } from '@df/types/mlstring';

const CUSTOMER_CHAPTERS = ['Orders', 'Conversations'];
const ORDER_QUERY_BY_ID = `
  query order ($orderId: String!) {
    order (orderId: $orderId) {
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

const CUSTOMER_ORDER_TEXT: Record<string, IMLString> = {
  previousOrders: {
    default: 'Previous orders',
    ts: { ru: 'Предыдущие заказы', sr: 'Prethodne porudžbine', en: 'Previous orders' },
  },
  noOrders: {
    default: 'You have no previous orders yet.',
    ts: { ru: 'У вас пока нет предыдущих заказов.', sr: 'Još nemate prethodne porudžbine.', en: 'You have no previous orders yet.' },
  },
  startConversation: {
    default: 'Start conversation',
    ts: { ru: 'Начать переписку', sr: 'Započni razgovor', en: 'Start conversation' },
  },
  subject: {
    default: 'Question about order',
    ts: { ru: 'Вопрос по заказу', sr: 'Pitanje o porudžbini', en: 'Question about order' },
  },
  orderDate: {
    default: 'Order date',
    ts: { ru: 'Дата заказа', sr: 'Datum porudžbine', en: 'Order date' },
  },
  changeLocation: {
    default: 'Change location',
    ts: { ru: 'Выбрать локацию', sr: 'Izaberi lokaciju', en: 'Change location' },
  },
};

const CUSTOMER_ORDERS_QUERY = `
  query MyOrders {
    orders {
      id
      number
      numberInt
      status
      totalPrice
      createdAt
      updatedAt
      locationId
    }
  }
`;

const CUSTOMER_CONVERSATIONS_QUERY = `
  query MyConversations {
    conversations {
      id
      locationId
      orderId
      subject
      status
      lastMessageAt
      createdAt
      updatedAt
      location { id name }
      order { id number status createdAt totalPrice }
      product { id name { default ts } }
      messages(first: 1) {
        id
        conversationId
        body
        createdAt
        sender { id name fullName }
      }
    }
  }
`;

export interface ICustomerProps extends IProtoProps {
  chapter?: string;
  objectId?: string;
  onLoginRequired: () => void;
  onCloseAuth: () => void;
  onHome: () => void;
  onLocationClick?: () => void;
}

export interface ICustomerState extends IProtoState {
  chapter: string;
  objectId?: string;
  order: IOrder | null;
  isOrderLoading: boolean;
  orderError: string;
  conversations: IConversation[];
  isConversationsLoading: boolean;
  conversationsError: string;
  orders: IOrder[];
  isOrdersLoading: boolean;
  ordersError: string;
  newOrderConversation: { id: string; number?: string } | null;
}

export default class Customer extends Proto<ICustomerProps, ICustomerState> {
  private orderRequestId = 0;
  private conversationsRequestId = 0;
  private ordersRequestId = 0;

  state: Readonly<ICustomerState> = {
    chapter: this.getChapterFromProps(),
    objectId: this.props.objectId,
    order: null,
    isOrderLoading: false,
    orderError: '',
    conversations: [],
    isConversationsLoading: false,
    conversationsError: '',
    orders: [],
    isOrdersLoading: false,
    ordersError: '',
    newOrderConversation: null,
  };

  componentDidMount() {
    if (!this.props.user) {
      this.props.onLoginRequired();
      return;
    }
    this.loadDataForCurrentRoute();
  }

  componentDidUpdate(prevProps: Readonly<ICustomerProps>) {
    const userChanged = prevProps.user?.id !== this.props.user?.id;
    const locationChanged =
      prevProps.currentLocation !== this.props.currentLocation;
    const routeChanged =
      prevProps.chapter !== this.props.chapter ||
      prevProps.objectId !== this.props.objectId;

    if (!prevProps.user && this.props.user) {
      this.props.onCloseAuth();
    }

    if (routeChanged) {
      this.orderRequestId += 1;
      this.setState({
        chapter: this.getChapterFromProps(),
        objectId: this.props.objectId,
        order: null,
        isOrderLoading: false,
        orderError: '',
        conversations: [],
        isConversationsLoading: false,
        conversationsError: '',
        orders: [],
        isOrdersLoading: false,
        ordersError: '',
      });
    }

    if (userChanged && !this.props.user) {
      this.orderRequestId += 1;
      this.conversationsRequestId += 1;
      this.ordersRequestId += 1;
      this.ordersRequestId += 1;
      this.setState({
        order: null,
        isOrderLoading: false,
        orderError: '',
        conversations: [],
        isConversationsLoading: false,
        conversationsError: '',
        orders: [],
        isOrdersLoading: false,
        ordersError: '',
      });
      return;
    }

    if (userChanged || routeChanged || locationChanged) {
      this.loadDataForCurrentRoute();
    }
  }

  componentWillUnmount() {
    this.orderRequestId += 1;
    this.conversationsRequestId += 1;
    this.ordersRequestId += 1;
  }

  private getChapterFromProps() {
    return this.props.chapter && CUSTOMER_CHAPTERS.includes(this.props.chapter)
      ? this.props.chapter
      : CUSTOMER_CHAPTERS[0];
  }

  private loadDataForCurrentRoute = () => {
    const chapter = this.getChapterFromProps();
    if (this.props.user && chapter === 'Orders' && !this.props.objectId) {
      void this.fetchOrders();
    }
    if (this.props.user && chapter === 'Orders' && this.props.objectId) {
      void this.fetchOrder(this.props.objectId);
      void this.fetchOrders();
    }
    if (
      this.props.user &&
      chapter === 'Conversations' &&
      !this.props.objectId
    ) {
      void this.fetchConversations();
    }
  };

  private fetchOrders = async () => {
    const requestId = ++this.ordersRequestId;
    this.setState({ isOrdersLoading: true, ordersError: '' });
    try {
      const data = await this.gql<{ orders: IOrder[] }>(
        CUSTOMER_ORDERS_QUERY
      );
      if (requestId !== this.ordersRequestId) return;
      this.setState({
        orders: data.orders ?? [],
        isOrdersLoading: false,
      });
    } catch (error: unknown) {
      if (requestId !== this.ordersRequestId) return;
      this.setState({
        orders: [],
        isOrdersLoading: false,
        ordersError:
          error instanceof Error
            ? error.message
            : this.ML('Failed to load orders'),
      });
    }
  };

  private fetchConversations = async () => {
    const requestId = ++this.conversationsRequestId;
    this.setState({ isConversationsLoading: true, conversationsError: '' });
    try {
      const data = await this.gql<{ conversations: IConversation[] }>(
        CUSTOMER_CONVERSATIONS_QUERY
      );
      if (requestId !== this.conversationsRequestId) return;
      this.setState({
        conversations: data.conversations ?? [],
        isConversationsLoading: false,
      });
    } catch (error: unknown) {
      if (requestId !== this.conversationsRequestId) return;
      this.setState({
        conversations: [],
        isConversationsLoading: false,
        conversationsError:
          error instanceof Error
            ? error.message
            : this.ML('Failed to load conversations.'),
      });
    }
  };

  private navigateToChapter = (chapter: string) => {
    const path = `/customer/${chapter}`;
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    this.orderRequestId += 1;
    this.conversationsRequestId += 1;
    this.setState({
      chapter,
      objectId: undefined,
      order: null,
      isOrderLoading: false,
      orderError: '',
      conversations: [],
      isConversationsLoading: false,
      conversationsError: '',
      orders: [],
      isOrdersLoading: false,
      ordersError: '',
    });
    this.setState({ newOrderConversation: null });
    if (chapter === 'Conversations') {
      void this.fetchConversations();
    }
    if (chapter === 'Orders') {
      void this.fetchOrders();
    }
  };

  private openConversation = (conversationId: string) => {
    const path = `/customer/Conversations/${conversationId}`;
    window.history.pushState({}, '', path);
    this.setState({ chapter: 'Conversations', objectId: conversationId });
  };

  private fetchOrder = async (orderId: string) => {
    const requestId = ++this.orderRequestId;
    this.setState({
      order: null,
      isOrderLoading: true,
      orderError: '',
    });

    try {
      const data = await this.gql<{ order: IOrder | null }>(ORDER_QUERY_BY_ID, {
        orderId,
      });
      if (requestId !== this.orderRequestId) return;
      this.setState({
        order: data.order ?? null,
        isOrderLoading: false,
      });
    } catch (error: unknown) {
      if (requestId !== this.orderRequestId) return;
      this.setState({
        order: null,
        isOrderLoading: false,
        orderError:
          error instanceof Error
            ? error.message
            : this.ML('Failed to load order'),
      });
    }
  };

  private closeOrderDetails = () => {
    const path = `/customer/${this.state.chapter}`;
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    this.orderRequestId += 1;
    this.conversationsRequestId += 1;
    this.ordersRequestId += 1;
    this.setState({
      objectId: undefined,
      order: null,
      isOrderLoading: false,
      orderError: '',
      conversations: [],
      isConversationsLoading: false,
      conversationsError: '',
      orders: [],
      isOrdersLoading: false,
      ordersError: '',
    });
    void this.fetchOrders();
  };

  private closeConversation = () => {
    const path = '/customer/Conversations';
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    this.setState({ objectId: undefined });
    void this.fetchConversations();
  };

  private openOrderConversation = (order: {
    id: string;
    number?: string;
  }) => {
    this.setState({
      newOrderConversation: {
        id: order.id,
        number: order.number,
      },
    });
  };

  private renderPreviousOrders() {
    if (this.state.isOrdersLoading) {
      return (
        <p className="customer-order-message" aria-live="polite">
          {this.ML('Loading orders...')}
        </p>
      );
    }
    if (this.state.ordersError) {
      return (
        <p className="customer-order-message customer-order-error" role="alert">
          {this.state.ordersError}
        </p>
      );
    }
    if (this.state.orders.length === 0) {
      return (
        <p className="customer-order-message">
          {this.ML(CUSTOMER_ORDER_TEXT.noOrders)}
        </p>
      );
    }

    return (
      <ul className="customer-orders-list">
        {this.state.orders.map((order) => {
          if (!order.id) return null;
          const orderId = order.id;
          const orderDate = order.createdAt ? new Date(order.createdAt) : null;
          return (
            <li key={order.id} className="customer-order-card">
              <button
                type="button"
                className="customer-order-card-main"
                onClick={() => {
                  const path = `/customer/Orders/${orderId}`;
                  window.history.pushState({}, '', path);
                  this.setState({ objectId: orderId });
                  void this.fetchOrder(orderId);
                }}
              >
                <span>
                  <strong>
                    {this.ML('Order')} {order.number && `#${order.number}`}
                  </strong>
                  {orderDate && !Number.isNaN(orderDate.getTime()) && (
                    <span className="customer-order-card-date">
                      {this.ML(CUSTOMER_ORDER_TEXT.orderDate)}:{' '}
                      <time dateTime={orderDate.toISOString()}>
                        {orderDate.toLocaleDateString(this.getLanguage())}
                      </time>
                    </span>
                  )}
                </span>
                {order.status && (
                  <span
                    className={`customer-order-status customer-order-status--${order.status.toLowerCase()}`}
                  >
                    {this.ML(order.status)}
                  </span>
                )}
              </button>
              {order.totalPrice !== undefined && (
                <strong className="customer-order-card-total">
                  {this.toCurrency(order.totalPrice)}
                </strong>
              )}
              <button
                type="button"
                className="btn-primary customer-order-conversation-button"
                onClick={() =>
                  this.openOrderConversation({
                    id: orderId,
                    number: order.number,
                  })
                }
              >
                {this.ML(CUSTOMER_ORDER_TEXT.startConversation)}
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  private renderConversations() {
    if (this.state.isConversationsLoading) {
      return (
        <p className="customer-order-message" aria-live="polite">
          {this.ML('Loading conversations...')}
        </p>
      );
    }
    if (this.state.conversationsError) {
      return (
        <p className="customer-order-message customer-order-error" role="alert">
          {this.state.conversationsError}
        </p>
      );
    }
    if (this.state.conversations.length === 0) {
      return (
        <p className="customer-order-message">
          {this.ML('You have no conversations yet.')}
        </p>
      );
    }
    return (
      <ul className="customer-conversations-list">
        {this.state.conversations.map((conversation) => (
          <li key={conversation.id}>
            <button
              type="button"
              className="customer-conversation-item"
              onClick={() => this.openConversation(conversation.id)}
            >
              <span className="customer-conversation-item-main">
                <strong>{conversation.subject}</strong>
                <span>
                  {conversation.order?.number
                    ? `${this.ML('Order')} #${conversation.order.number}`
                    : conversation.product
                      ? this.toString(conversation.product.name)
                      : conversation.location?.name}
                </span>
                {conversation.messages?.[0] && (
                  <span className="customer-conversation-preview">
                    {conversation.messages[0].body}
                  </span>
                )}
              </span>
              <time dateTime={conversation.lastMessageAt}>
                {this.toLocalDate(conversation.lastMessageAt)}
              </time>
            </button>
          </li>
        ))}
      </ul>
    );
  }

  private renderOrderDetails() {
    const order = this.state.order;
    const orderNumber = order?.number ?? String(order?.numberInt ?? '');
    const orderDate = order?.createdAt ? new Date(order.createdAt) : null;
    const sortedProducts = [...(order?.products ?? [])].sort(
      (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
    );

    return (
      <section
        className="customer-order-popup-container"
        aria-label={this.ML('Order details')}
      >
        <header className="customer-order-header">
          <div>
            <p className="customer-order-eyebrow">{this.ML('Order details')}</p>
            {order && (
              <h1 className="customer-order-title">
                {this.ML('Order')} {orderNumber && `#${orderNumber}`}
              </h1>
            )}
            {orderDate && !Number.isNaN(orderDate.getTime()) && (
              <p className="customer-order-date">
                {this.ML('Order date')}:{' '}
                <time dateTime={orderDate.toISOString()}>
                  {orderDate.toLocaleDateString(this.getLanguage())}
                </time>
              </p>
            )}
          </div>
          <button
            type="button"
            className="customer-order-popup-close-button"
            aria-label={this.ML('Close order details')}
            onClick={this.closeOrderDetails}
          >
            ×
          </button>
        </header>

        {this.state.isOrderLoading ? (
          <p className="customer-order-message" aria-live="polite">
            {this.ML('Loading order...')}
          </p>
        ) : this.state.orderError ? (
          <p
            className="customer-order-message customer-order-error"
            role="alert"
          >
            {this.state.orderError}
          </p>
        ) : !order ? (
          <p className="customer-order-message">{this.ML('Order not found')}</p>
        ) : (
          <>
            <div className="customer-order-meta">
              <span
                className={`customer-order-status customer-order-status--${order.status.toLowerCase()}`}
              >
                {this.ML(order.status)}
              </span>
            </div>

            <ul className="basket-items customer-order-items">
              {sortedProducts.map((item) => {
                const variant = item.product?.variants.find((productVariant) =>
                  typeof productVariant.label === 'string'
                    ? productVariant.label === item.variantLabel
                    : productVariant.label.default === item.variantLabel
                );
                const variantLabel = variant?.label
                  ? this.toString(variant.label)
                  : item.variantLabel;
                const unitPrice =
                  item.price !== undefined && item.quantity > 0
                    ? item.price / item.quantity
                    : null;

                return (
                  <li
                    className="basket-item customer-order-item"
                    key={item.id ?? `${item.productId}-${item.variantLabel}`}
                  >
                    <div className="basket-item-main">
                      <div className="customer-order-product-name">
                        <strong>
                          {this.toString(
                            item.product?.name ?? this.ML('Product unavailable')
                          )}
                        </strong>
                        {variantLabel && (
                          <span>{this.toString(variantLabel)}</span>
                        )}
                      </div>
                      <strong>{this.toCurrency(item.price)}</strong>
                    </div>
                    <div className="customer-order-item-meta">
                      <span>
                        {this.ML('Quantity')}: <strong>{item.quantity}</strong>
                      </span>
                      {unitPrice !== null && (
                        <span>
                          {this.ML('Unit price')}:{' '}
                          <strong>{this.toCurrency(unitPrice)}</strong>
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="basket-total customer-order-total">
              <span>{this.ML('Total')}</span>
              <strong>{this.toCurrency(order.totalPrice)}</strong>
            </div>

            <dl className="customer-order-info">
              <div>
                <dt>{this.ML('Delivery')}</dt>
                <dd>{this.toCurrency(order.deliveryFee)}</dd>
              </div>
              <div>
                <dt>{this.ML('Delivery address')}</dt>
                <dd>{order.deliveryAddress || '—'}</dd>
              </div>
              {order.shippingMethod && (
                <div>
                  <dt>{this.ML('Shipping method')}</dt>
                  <dd>{order.shippingMethod}</dd>
                </div>
              )}
              {order.paymentMethod && (
                <div>
                  <dt>{this.ML('Payment method')}</dt>
                  <dd>{order.paymentMethod}</dd>
                </div>
              )}
              {order.trackingNumber && (
                <div>
                  <dt>{this.ML('Tracking number')}</dt>
                  <dd>{order.trackingNumber}</dd>
                </div>
              )}
            </dl>
          </>
        )}
      </section>
    );
  }

  render() {
    const selectedLocation = this.props.companyInfo?.locations.find(
      (location) => location.id === this.props.currentLocation
    );
    return (
      <div className="customer-container">
        <div className="customer-toolbar">
          <span className="navbar-brand-logo">
            <img
              className="navbar-brand-logo"
              src="/assets/brand/logos/logo.png"
              alt="DolceForte"
            />
          </span>
          {CUSTOMER_CHAPTERS.map((chapter) => (
            <button
              type="button"
              key={chapter}
              className={`customer-toolbar-chapter ${chapter === this.state.chapter ? 'is-active' : ''}`}
              aria-current={chapter === this.state.chapter ? 'page' : undefined}
              onClick={() => this.navigateToChapter(chapter)}
            >
              {this.ML(chapter)}
            </button>
          ))}
          {this.props.companyInfo &&
            this.props.companyInfo.locations.length > 1 && (
              <button
                type="button"
                className="customer-location-button"
                aria-label={this.ML(CUSTOMER_ORDER_TEXT.changeLocation)}
                title={this.ML(CUSTOMER_ORDER_TEXT.changeLocation)}
                onClick={this.props.onLocationClick}
              >
                <span aria-hidden="true">📍</span>
                <span className="customer-location-name">
                  {selectedLocation?.name ??
                    this.ML(CUSTOMER_ORDER_TEXT.changeLocation)}
                </span>
              </button>
            )}
          <button
            type="button"
            className="nav-link nav-home-btn"
            onClick={this.props.onHome}
          >
            {this.ML('Home')}
          </button>
          <span>{this.props.user?.name}</span>
        </div>
        <main className="customer-content-container">
          {this.props.user &&
            this.state.chapter === 'Orders' &&
            !this.state.objectId &&
            (this.state.newOrderConversation ? (
              <section className="customer-orders-section">
                <Conversation
                  user={this.props.user}
                  currentLocation={this.props.currentLocation}
                  orderId={this.state.newOrderConversation.id}
                  initialSubject={`${this.ML(CUSTOMER_ORDER_TEXT.subject)} ${this.state.newOrderConversation.number ? `#${this.state.newOrderConversation.number}` : ''}`.trim()}
                  mode="full"
                  onClose={() => this.setState({ newOrderConversation: null })}
                />
              </section>
            ) : (
              <section className="customer-orders-section">
                <h1>{this.ML(CUSTOMER_ORDER_TEXT.previousOrders)}</h1>
                {this.renderPreviousOrders()}
              </section>
            ))}
          {this.props.user &&
            this.state.chapter === 'Orders' &&
            this.state.objectId &&
            this.renderOrderDetails()}
          {this.props.user &&
            this.state.chapter === 'Conversations' &&
            (this.state.objectId ? (
              <Conversation
                user={this.props.user}
                currentLocation={this.props.currentLocation}
                conversationId={this.state.objectId}
                mode="full"
                onClose={this.closeConversation}
              />
            ) : (
              <section className="customer-conversations">
                <h1>{this.ML('Conversations')}</h1>
                {this.renderConversations()}
              </section>
            ))}
        </main>
      </div>
    );
  }
}
