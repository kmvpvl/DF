import Proto, { IProtoProps, IProtoState } from '../../../proto';
import './customer.css';
import { SLIM_PRODUCT_FIELDS } from '../Products';
import { IOrder } from '../Orders';
import type { IConversation } from '@df/types/communication';
import Conversation from '../Conversation';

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
      order { id number }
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
}

export default class Customer extends Proto<ICustomerProps, ICustomerState> {
  private orderRequestId = 0;
  private conversationsRequestId = 0;

  state: Readonly<ICustomerState> = {
    chapter: this.getChapterFromProps(),
    objectId: this.props.objectId,
    order: null,
    isOrderLoading: false,
    orderError: '',
    conversations: [],
    isConversationsLoading: false,
    conversationsError: '',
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
      });
    }

    if (userChanged && !this.props.user) {
      this.orderRequestId += 1;
      this.conversationsRequestId += 1;
      this.setState({
        order: null,
        isOrderLoading: false,
        orderError: '',
        conversations: [],
        isConversationsLoading: false,
        conversationsError: '',
      });
      return;
    }

    if (userChanged || routeChanged) {
      this.loadDataForCurrentRoute();
    }
  }

  componentWillUnmount() {
    this.orderRequestId += 1;
    this.conversationsRequestId += 1;
  }

  private getChapterFromProps() {
    return this.props.chapter && CUSTOMER_CHAPTERS.includes(this.props.chapter)
      ? this.props.chapter
      : CUSTOMER_CHAPTERS[0];
  }

  private loadDataForCurrentRoute = () => {
    const chapter = this.getChapterFromProps();
    if (this.props.user && chapter === 'Orders' && this.props.objectId) {
      void this.fetchOrder(this.props.objectId);
    }
    if (
      this.props.user &&
      chapter === 'Conversations' &&
      !this.props.objectId
    ) {
      void this.fetchConversations();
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
    });
    if (chapter === 'Conversations') void this.fetchConversations();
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
    this.setState({
      objectId: undefined,
      order: null,
      isOrderLoading: false,
      orderError: '',
      conversations: [],
      isConversationsLoading: false,
      conversationsError: '',
    });
  };

  private closeConversation = () => {
    const path = '/customer/Conversations';
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    this.setState({ objectId: undefined });
    void this.fetchConversations();
  };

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
