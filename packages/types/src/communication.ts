import type { IMLString } from "./mlstring.js";

export const ConversationStatus = {
  OPEN: "OPEN",
  CLOSED: "CLOSED",
} as const;

export type ConversationStatus =
  (typeof ConversationStatus)[keyof typeof ConversationStatus];

export const ConversationParticipantRole = {
  CUSTOMER: "CUSTOMER",
  STAFF: "STAFF",
  COURIER: "COURIER",
} as const;

export type ConversationParticipantRole =
  (typeof ConversationParticipantRole)[keyof typeof ConversationParticipantRole];

export const BroadcastStatus = {
  DRAFT: "DRAFT",
  SENDING: "SENDING",
  SENT: "SENT",
  FAILED: "FAILED",
} as const;

export type BroadcastStatus =
  (typeof BroadcastStatus)[keyof typeof BroadcastStatus];

export const BroadcastPushStatus = {
  NOT_SENT: "NOT_SENT",
  SENT: "SENT",
  FAILED: "FAILED",
} as const;

export type BroadcastPushStatus =
  (typeof BroadcastPushStatus)[keyof typeof BroadcastPushStatus];

export interface ICommunicationUser {
  id: string;
  name: string;
  fullName: string;
}

export interface ICommunicationLocation {
  id: string;
  name: string;
}

export interface IConversationOrder {
  id: string;
  number?: string;
  status?: string;
  createdAt?: string;
  totalPrice?: number;
}

export interface IConversationProduct {
  id: string;
  name: IMLString;
}

export interface IConversationParticipant {
  user: ICommunicationUser;
  role: ConversationParticipantRole;
  lastReadAt?: string | null;
}

export interface IMessage {
  id: string;
  conversationId: string;
  sender: ICommunicationUser;
  body: string;
  createdAt: string;
}

export interface IConversation {
  id: string;
  locationId: string;
  location?: ICommunicationLocation;
  customer: ICommunicationUser;
  orderId?: string | null;
  order?: IConversationOrder | null;
  productId?: string | null;
  product?: IConversationProduct | null;
  subject: string;
  status: ConversationStatus;
  participants?: IConversationParticipant[];
  messages?: IMessage[];
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface ILocationSubscription {
  locationId: string;
  userId: string;
  marketingOptIn: boolean;
  consentedAt?: string | null;
  revokedAt?: string | null;
  updatedAt: string;
}

export interface IBroadcastCampaign {
  id: string;
  locationId: string;
  location?: ICommunicationLocation;
  createdBy: ICommunicationUser;
  title: string;
  body: string;
  status: BroadcastStatus;
  recipientsCount: number;
  sentAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IBroadcastRecipient {
  campaign: IBroadcastCampaign;
  deliveredAt: string;
  readAt?: string | null;
  pushStatus: BroadcastPushStatus;
}

export interface StartConversationInput {
  locationId: string;
  orderId?: string | null;
  productId?: string | null;
  subject: string;
  message: string;
}

export interface CreateConversationInput {
  locationId: string;
  customerUserId: string;
  orderId?: string | null;
  productId?: string | null;
  subject: string;
  message: string;
}

export interface CreateBroadcastInput {
  locationId: string;
  title: string;
  body: string;
}
