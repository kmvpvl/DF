import Proto, { type IProtoProps, type IProtoState } from '../../proto';
import type { ICourier, ICourierOrder } from '@df/types/courier';
import type { IConversation } from '@df/types/communication';
import Conversation from './Conversation';

interface CourierProps extends IProtoProps {
  chapter?: string;
  objectId?: string;
}

interface CourierState extends IProtoState {
  courier: ICourier | null;
  orders: ICourierOrder[];
  conversations: IConversation[];
  loading: boolean;
  saving: boolean;
  error: string | null;
  recipient: 'customer' | 'staff';
  selectedOrderId?: string;
  selectedConversationId?: string;
}

const COURIER_QUERY = `
  query CourierData {
    courier {
      id
      userId
      baseLocation
      maxDeliveryRadiusKm
      isAvailable
    }
    courierOrders {
      id
      number
      status
      courierId
      customerName
      customerPhone
      deliveryAddress
      deliveryLocation
      locationId
      location { id name location }
      createdAt
      updatedAt
    }
  }
`;

const SET_AVAILABILITY_MUTATION = `
  mutation SetCourierAvailability($isAvailable: Boolean!) {
    setCourierAvailability(isAvailable: $isAvailable) {
      id
      isAvailable
    }
  }
`;

const CLAIM_ORDER_MUTATION = `
  mutation ClaimCourierOrder($orderId: ID!) {
    claimCourierOrder(orderId: $orderId) {
      id
      courierId
      status
    }
  }
`;

const CONVERSATIONS_QUERY = `
  query CourierConversations {
    conversations {
      id
      orderId
      subject
      status
      lastMessageAt
      customer { id name fullName }
      order { id number }
    }
  }
`;

export default class Courier extends Proto<CourierProps, CourierState> {
  state: Readonly<CourierState> = {
    courier: this.props.user?.courier as ICourier | null ?? null,
    orders: [],
    conversations: [],
    loading: true,
    saving: false,
    error: null,
    recipient: 'customer',
    selectedOrderId:
      this.props.chapter === 'Orders' ? this.props.objectId : undefined,
    selectedConversationId:
      this.props.chapter === 'Conversations' ? this.props.objectId : undefined,
  };

  componentDidMount() {
    void this.load();
  }

  componentDidUpdate(previousProps: CourierProps) {
    if (
      previousProps.chapter !== this.props.chapter ||
      previousProps.objectId !== this.props.objectId
    ) {
      this.setState({
        selectedOrderId:
          this.props.chapter === 'Orders' ? this.props.objectId : undefined,
        selectedConversationId:
          this.props.chapter === 'Conversations'
            ? this.props.objectId
            : undefined,
      });
    }
  }

  private load = async () => {
    this.setState({ loading: true, error: null });
    try {
      const data = await this.gql<{
        courier: ICourier;
        courierOrders: ICourierOrder[];
      }>(COURIER_QUERY);
      const conversations = await this.gql<{ conversations: IConversation[] }>(
        CONVERSATIONS_QUERY
      );
      this.setState({
        courier: data.courier,
        orders: data.courierOrders ?? [],
        conversations: conversations.conversations ?? [],
        loading: false,
      });
    } catch (error: unknown) {
      this.setState({
        loading: false,
        error:
          error instanceof Error
            ? error.message
            : this.ML('Failed to load courier data'),
      });
    }
  };

  private setAvailable = async (isAvailable: boolean) => {
    this.setState({ saving: true, error: null });
    try {
      const data = await this.gql<{ setCourierAvailability: ICourier }>(
        SET_AVAILABILITY_MUTATION,
        { isAvailable }
      );
      this.setState((previous) => ({
        courier: previous.courier
          ? { ...previous.courier, isAvailable: data.setCourierAvailability.isAvailable }
          : previous.courier,
        saving: false,
      }));
    } catch (error: unknown) {
      this.setState({
        saving: false,
        error:
          error instanceof Error
            ? error.message
            : this.ML('Failed to update courier status'),
      });
    }
  };

  private claim = async (orderId: string) => {
    this.setState({ saving: true, error: null });
    try {
      await this.gql(CLAIM_ORDER_MUTATION, { orderId });
      await this.load();
      const path = `/courier/Orders/${encodeURIComponent(orderId)}`;
      window.history.pushState({}, '', path);
      this.setState({ selectedOrderId: orderId, saving: false });
    } catch (error: unknown) {
      this.setState({
        saving: false,
        error:
          error instanceof Error
            ? error.message
            : this.ML('Failed to take the order'),
      });
    }
  };

  private openOrder = (orderId: string) => {
    const conversation = this.state.conversations.find(
      (item) => item.orderId === orderId
    );
    window.history.pushState({}, '', `/courier/Orders/${encodeURIComponent(orderId)}`);
    this.setState({
      selectedOrderId: orderId,
      selectedConversationId: conversation?.id,
    });
  };

  private navigate = (chapter: 'Orders' | 'Conversations') => {
    window.history.pushState({}, '', `/courier/${chapter}`);
    this.setState({
      selectedOrderId: undefined,
      selectedConversationId: undefined,
    });
  };

  render() {
    const courier = this.state.courier;
    const chapter = this.props.chapter === 'Conversations'
      ? 'Conversations'
      : 'Orders';
    const selectedOrder = this.state.orders.find(
      (order) => order.id === this.state.selectedOrderId
    );

    return (
      <section className="section tool-page courier-page">
        <div className="section-inner tool-page-inner">
          <div className="courier-header">
            <div>
              <p className="section-label">{this.ML('Courier')}</p>
              <h1 className="section-title">{this.ML(chapter)}</h1>
            </div>
            {courier && (
              <label className="courier-availability">
                <input
                  type="checkbox"
                  checked={courier.isAvailable}
                  disabled={this.state.saving}
                  onChange={(event) => void this.setAvailable(event.target.checked)}
                />
                {this.ML('Ready for orders')}
              </label>
            )}
          </div>

          {this.state.error && (
            <div className="notice error" role="alert">{this.state.error}</div>
          )}
          {this.state.loading && (
            <p aria-live="polite">{this.ML('Loading...')}</p>
          )}

          {!this.state.loading && chapter === 'Orders' && (
            selectedOrder ? (
              <article className="courier-order-details">
                <button type="button" onClick={() => this.navigate('Orders')}>
                  {this.ML('Back')}
                </button>
                <h2>{this.ML('Order')} {selectedOrder.number}</h2>
                <p>{this.ML('Pickup location')}: {selectedOrder.location?.name}</p>
                <p>{this.ML('Delivery address')}: {selectedOrder.deliveryAddress}</p>
                {!selectedOrder.courierId && (
                  <button
                    type="button"
                    disabled={this.state.saving}
                    onClick={() => this.claim(selectedOrder.id!)}
                  >
                    {this.ML('Take order')}
                  </button>
                )}
                <div className="courier-recipient-tabs">
                  <button
                    type="button"
                    onClick={() => this.setState({ recipient: 'staff' })}
                  >
                    {this.ML('Write to staff')}
                  </button>
                  <button
                    type="button"
                    onClick={() => this.setState({ recipient: 'customer' })}
                  >
                    {this.ML('Write to customer')}
                  </button>
                </div>
                {this.state.selectedConversationId ? (
                  <Conversation
                    conversationId={this.state.selectedConversationId}
                    mode="compact"
                    user={this.props.user}
                  />
                ) : (
                  <p>{this.ML('No conversation for this order yet.')}</p>
                )}
              </article>
            ) : (
              <ul className="courier-orders-list">
                {this.state.orders.map((order) => (
                  <li key={order.id}>
                    <button type="button" onClick={() => this.openOrder(order.id!)}>
                      {this.ML('Order')} {order.number}
                    </button>
                    <span>{this.ML(order.status)}</span>
                    {order.courierId === courier?.id ? (
                      <span>{this.ML('Current')}</span>
                    ) : (
                      <button
                        type="button"
                        disabled={this.state.saving}
                        onClick={() => this.claim(order.id!)}
                      >
                        {this.ML('Take order')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )
          )}

          {!this.state.loading && chapter === 'Conversations' && (
            <ul className="courier-conversations-list">
              {this.state.conversations.map((conversation) => (
                <li key={conversation.id}>
                  <button
                    type="button"
                    onClick={() => {
                      window.history.pushState(
                        {},
                        '',
                        `/courier/Conversations/${encodeURIComponent(conversation.id)}`
                      );
                      this.setState({ selectedConversationId: conversation.id });
                    }}
                  >
                    {conversation.subject}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {chapter === 'Conversations' && this.state.selectedConversationId && (
            <Conversation
              conversationId={this.state.selectedConversationId}
              mode="compact"
              user={this.props.user}
            />
          )}
        </div>
      </section>
    );
  }
}
