import React from 'react';
import Proto, { type IProtoProps, type IProtoState } from '../../proto';
import type {
  IConversation,
  IMessage,
  StartConversationInput,
} from '@df/types/communication';
import './Conversation.css';

type ConversationMode = 'full' | 'compact' | 'modal';

interface ConversationProps extends IProtoProps {
  conversationId?: string;
  orderId?: string;
  productId?: string;
  initialSubject?: string;
  mode?: ConversationMode;
  onClose?: () => void;
}

interface ConversationState extends IProtoState {
  conversation: IConversation | null;
  messages: IMessage[];
  subject: string;
  message: string;
  loading: boolean;
  sending: boolean;
  error: string | null;
}

const CONVERSATION_FIELDS = `
  id
  locationId
  orderId
  subject
  status
  lastMessageAt
  createdAt
  updatedAt
  customer { id name fullName }
  location { id name }
  order { id number }
  product { id name { default ts } }
  participants {
    role
    lastReadAt
    user { id name fullName }
  }
  messages(first: 100) {
    id
    conversationId
    body
    createdAt
    sender { id name fullName }
  }
`;

const CONVERSATION_QUERY = `
  query Conversation($id: ID!) {
    conversation(id: $id) {
      ${CONVERSATION_FIELDS}
    }
  }
`;

const START_CONVERSATION_MUTATION = `
  mutation StartConversation($input: StartConversationInput!) {
    startConversation(input: $input) {
      ${CONVERSATION_FIELDS}
    }
  }
`;

const SEND_MESSAGE_MUTATION = `
  mutation SendMessage($conversationId: ID!, $body: String!) {
    sendMessage(conversationId: $conversationId, body: $body) {
      id
      conversationId
      body
      createdAt
      sender { id name fullName }
    }
  }
`;

export default class Conversation extends Proto<
  ConversationProps,
  ConversationState
> {
  private refreshIntervalId: ReturnType<typeof setInterval> | null = null;
  private requestId = 0;

  state: Readonly<ConversationState> = {
    conversation: null,
    messages: [],
    subject: this.props.initialSubject ?? '',
    message: '',
    loading: Boolean(this.props.conversationId),
    sending: false,
    error: null,
  };

  componentDidMount() {
    if (this.props.conversationId) {
      void this.loadConversation(this.props.conversationId);
    }
    this.refreshIntervalId = setInterval(
      () => void this.refreshConversation(),
      5000
    );
  }

  componentDidUpdate(previousProps: ConversationProps) {
    if (previousProps.conversationId !== this.props.conversationId) {
      this.requestId += 1;
      this.setState(
        {
          conversation: null,
          messages: [],
          subject: this.props.initialSubject ?? '',
          loading: Boolean(this.props.conversationId),
          error: null,
        },
        () => {
          if (this.props.conversationId) {
            void this.loadConversation(this.props.conversationId);
          }
        }
      );
    }
  }

  componentWillUnmount() {
    this.requestId += 1;
    if (this.refreshIntervalId) clearInterval(this.refreshIntervalId);
  }

  private loadConversation = async (
    conversationId: string,
    markRead = true
  ) => {
    const requestId = ++this.requestId;
    if (markRead) this.setState({ loading: true, error: null });
    else this.setState({ error: null });
    try {
      const data = await this.gql<{ conversation: IConversation | null }>(
        CONVERSATION_QUERY,
        { id: conversationId }
      );
      if (requestId !== this.requestId) return;
      if (!data.conversation) {
        throw new Error(this.ML('Conversation not found.'));
      }
      const messages = data.conversation.messages ?? [];
      const previousLastMessageId =
        this.state.messages[this.state.messages.length - 1]?.id;
      const latestMessageId = messages[messages.length - 1]?.id;
      const shouldMarkRead =
        markRead ||
        (latestMessageId !== undefined &&
          latestMessageId !== previousLastMessageId);
      this.setState({
        conversation: data.conversation,
        messages,
        subject: data.conversation.subject,
        loading: false,
      });
      if (shouldMarkRead) {
        void this.gql(
          `mutation MarkConversationRead($id: ID!) {
            markConversationRead(conversationId: $id)
          }`,
          { id: conversationId }
        ).catch((error: unknown) =>
          console.error('Failed to mark conversation as read:', error)
        );
      }
    } catch (error: unknown) {
      if (requestId !== this.requestId) return;
      this.setState({
        loading: false,
        error:
          error instanceof Error
            ? error.message
            : this.ML('Failed to load conversation.'),
      });
    }
  };

  private refreshConversation = () => {
    const conversationId =
      this.state.conversation?.id ?? this.props.conversationId;
    if (conversationId && !this.state.sending) {
      void this.loadConversation(conversationId, false);
    }
  };

  private handleSend = async (event: React.FormEvent) => {
    event.preventDefault();
    const message = this.state.message.trim();
    if (!message || this.state.sending) return;
    if (!this.props.user) {
      this.setState({ error: this.ML('Please sign in to send a message.') });
      return;
    }

    this.setState({ sending: true, error: null });
    try {
      if (this.state.conversation) {
        const data = await this.gql<{ sendMessage: IMessage }>(
          SEND_MESSAGE_MUTATION,
          {
            conversationId: this.state.conversation.id,
            body: message,
          }
        );
        this.setState((previousState) => ({
          messages: [...previousState.messages, data.sendMessage],
          message: '',
          sending: false,
        }));
        return;
      }

      const input: StartConversationInput = {
        locationId: this.props.currentLocation ?? '',
        orderId: this.props.orderId,
        productId: this.props.productId,
        subject: this.state.subject.trim() || this.ML('Question'),
        message,
      };
      if (!input.locationId) {
        throw new Error(this.ML('A location must be selected.'));
      }
      const data = await this.gql<{ startConversation: IConversation }>(
        START_CONVERSATION_MUTATION,
        { input }
      );
      const conversation = data.startConversation;
      this.setState({
        conversation,
        messages: conversation.messages ?? [],
        subject: conversation.subject,
        message: '',
        sending: false,
      });
    } catch (error: unknown) {
      this.setState({
        sending: false,
        error:
          error instanceof Error
            ? error.message
            : this.ML('Failed to send message.'),
      });
    }
  };

  private formatMessageDate(value: string) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
  }

  render() {
    const mode = this.props.mode ?? 'full';
    const conversation = this.state.conversation;
    const title = conversation?.subject ?? this.state.subject;
    const panel = (
      <section
        className={`conversation-panel conversation-panel--${mode}`}
        aria-label={this.ML('Conversation')}
      >
        <header className="conversation-header">
          <div>
            <p className="conversation-eyebrow">
              {conversation?.order?.number
                ? `${this.ML('Order')} #${conversation.order.number}`
                : conversation?.product
                  ? this.toString(conversation.product.name)
                  : this.ML('Customer support')}
            </p>
            <h2>{title || this.ML('New conversation')}</h2>
          </div>
          {this.props.onClose && (
            <button
              type="button"
              className="conversation-close"
              aria-label={this.ML('Close conversation')}
              onClick={this.props.onClose}
            >
              ×
            </button>
          )}
        </header>

        {this.state.loading && (
          <p className="conversation-status" aria-live="polite">
            {this.ML('Loading conversation...')}
          </p>
        )}
        {this.state.error && (
          <p className="conversation-error" role="alert">
            {this.state.error}
          </p>
        )}

        {!conversation && !this.props.conversationId && (
          <label className="conversation-subject">
            <span>{this.ML('Subject')}</span>
            <input
              className="form-input"
              value={this.state.subject}
              onChange={(event) =>
                this.setState({ subject: event.target.value })
              }
              maxLength={191}
              required
            />
          </label>
        )}

        <div className="conversation-messages" aria-live="polite">
          {this.state.messages.map((message) => (
            <article
              key={message.id}
              className={`conversation-message${message.sender.id === this.props.user?.id ? ' conversation-message--mine' : ''}`}
            >
              <p className="conversation-message-author">
                {message.sender.id === this.props.user?.id
                  ? this.ML('You')
                  : message.sender.name}
              </p>
              <p className="conversation-message-body">{message.body}</p>
              <time dateTime={message.createdAt}>
                {this.formatMessageDate(message.createdAt)}
              </time>
            </article>
          ))}
          {!this.state.loading && this.state.messages.length === 0 && (
            <p className="conversation-empty">
              {this.ML('Send a message to start the conversation.')}
            </p>
          )}
        </div>

        {conversation?.status === 'CLOSED' ? (
          <p className="conversation-status">
            {this.ML('Conversation closed')}
          </p>
        ) : (!this.props.conversationId || conversation) ? (
          <form className="conversation-compose" onSubmit={this.handleSend}>
            <textarea
              className="form-input"
              value={this.state.message}
              onChange={(event) =>
                this.setState({ message: event.target.value })
              }
              placeholder={this.ML('Write a message...')}
              maxLength={10_000}
              required
            />
            <button
              type="submit"
              className="btn-primary"
              disabled={
                this.state.sending ||
                !this.state.message.trim() ||
                (this.state.loading && !conversation)
              }
            >
              {this.state.sending
                ? this.ML('Sending...')
                : this.ML('Send message')}
            </button>
          </form>
        ) : null}
      </section>
    );

    if (mode === 'modal') {
      return (
        <div
          className="conversation-overlay"
          onClick={(event) =>
            event.target === event.currentTarget && this.props.onClose?.()
          }
        >
          {panel}
        </div>
      );
    }
    return panel;
  }
}
