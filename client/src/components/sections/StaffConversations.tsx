import Proto, { type IProtoProps, type IProtoState } from '../../proto';
import type { IConversation } from '@df/types/communication';
import Conversation from './Conversation';

interface StaffConversationsProps extends IProtoProps {
  objectId?: string;
}

interface StaffConversationsState extends IProtoState {
  conversations: IConversation[];
  selectedConversationId?: string;
  loading: boolean;
  error: string | null;
}

const STAFF_CONVERSATIONS_QUERY = `
  query LocationConversations($locationId: ID!) {
    conversations(locationId: $locationId) {
      id
      locationId
      orderId
      productId
      subject
      status
      lastMessageAt
      createdAt
      updatedAt
      customer { id name fullName }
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

export default class StaffConversations extends Proto<
  StaffConversationsProps,
  StaffConversationsState
> {
  private requestId = 0;

  state: Readonly<StaffConversationsState> = {
    conversations: [],
    selectedConversationId: this.props.objectId,
    loading: false,
    error: null,
  };

  componentDidMount() {
    void this.loadConversations();
  }

  componentDidUpdate(previousProps: StaffConversationsProps) {
    if (
      previousProps.currentLocation !== this.props.currentLocation ||
      previousProps.objectId !== this.props.objectId
    ) {
      this.setState({ selectedConversationId: this.props.objectId });
      if (previousProps.currentLocation !== this.props.currentLocation) {
        void this.loadConversations();
      }
    }
  }

  componentWillUnmount() {
    this.requestId += 1;
  }

  private loadConversations = async () => {
    const locationId = this.props.currentLocation;
    if (!locationId) {
      this.setState({
        conversations: [],
        loading: false,
        error: this.ML('A location must be selected.'),
      });
      return;
    }
    const requestId = ++this.requestId;
    this.setState({ loading: true, error: null });
    try {
      const data = await this.gql<{ conversations: IConversation[] }>(
        STAFF_CONVERSATIONS_QUERY,
        { locationId }
      );
      if (requestId !== this.requestId) return;
      this.setState({
        conversations: data.conversations ?? [],
        loading: false,
      });
    } catch (error: unknown) {
      if (requestId !== this.requestId) return;
      this.setState({
        conversations: [],
        loading: false,
        error:
          error instanceof Error
            ? error.message
            : this.ML('Failed to load conversations.'),
      });
    }
  };

  private selectConversation = (conversationId?: string) => {
    const path = conversationId
      ? `/tool/Conversations/${encodeURIComponent(conversationId)}`
      : '/tool/Conversations';
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    this.setState({ selectedConversationId: conversationId });
  };

  render() {
    return (
      <section className="section tool-page">
        <div className="section-inner tool-page-inner staff-conversations-page">
          <p className="section-label">{this.ML('Staff')}</p>
          <h1 className="section-title">{this.ML('Conversations')}</h1>
          {this.state.error && (
            <div className="notice error" role="alert">
              {this.state.error}
            </div>
          )}
          {this.state.loading && (
            <p aria-live="polite">{this.ML('Loading conversations...')}</p>
          )}
          {!this.state.loading &&
            !this.state.error &&
            this.state.conversations.length === 0 && (
              <p>{this.ML('No conversations yet.')}</p>
            )}
          {(this.state.conversations.length > 0 ||
            this.state.selectedConversationId) && (
            <div className="staff-conversations-layout">
              <ul
                className="staff-conversation-list"
                aria-label={this.ML('Conversations')}
              >
                {this.state.conversations.map((conversation) => (
                  <li key={conversation.id}>
                    <button
                      type="button"
                      className={`staff-conversation-item${conversation.id === this.state.selectedConversationId ? ' is-active' : ''}`}
                      onClick={() => this.selectConversation(conversation.id)}
                    >
                      <strong>{conversation.subject}</strong>
                      <span>
                        {conversation.customer.fullName ||
                          conversation.customer.name}
                      </span>
                      <span>
                        {conversation.order?.number
                          ? `${this.ML('Order')} #${conversation.order.number}`
                          : conversation.product
                            ? this.toString(conversation.product.name)
                            : this.ML('General question')}
                      </span>
                      {conversation.messages?.[0] && (
                        <span className="staff-conversation-preview">
                          {conversation.messages[0].body}
                        </span>
                      )}
                      <time dateTime={conversation.lastMessageAt}>
                        {this.toLocalDate(conversation.lastMessageAt)}
                      </time>
                    </button>
                  </li>
                ))}
              </ul>
              <div className="staff-conversation-detail">
                {this.state.selectedConversationId ? (
                  <Conversation
                    user={this.props.user}
                    currentLocation={this.props.currentLocation}
                    conversationId={this.state.selectedConversationId}
                    mode="full"
                    onClose={() => this.selectConversation()}
                  />
                ) : (
                  <p>{this.ML('Select a conversation to view messages.')}</p>
                )}
              </div>
            </div>
          )}
        </div>
      </section>
    );
  }
}
