import * as z from 'zod';
import { WhatsAppAccountIdSchema } from './channels.js';
import { ErrorLogCursorSchema } from './error-log.js';
import { NOT_CUSTOMER_KINDS } from './not-customer.js';

/*
 * The «Диалоги» section (spec, section 9; stage 3, part 6): the conversations the platform stored —
 * only those of the WhatsApp allow-list, since nothing else is ever stored — their messages, a
 * manager's reply and the manager's actions (take, give back to the AI, close). Every signed-in
 * manager, of either role. The lists of values are the API's tables' own (a test checks that the
 * two agree).
 */

export const CONVERSATION_MODES = ['ai', 'human'] as const;
export type ConversationMode = (typeof CONVERSATION_MODES)[number];
export const CONVERSATION_STATUSES = ['open', 'closed'] as const;
export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number];
/**
 * Why a conversation waits for a manager: `late_message` — a message (or the AI's reply) came too
 * late for the AI; the AI's turn did not start — `ai_no_key` (no key of the model), `ai_budget` (the
 * daily limit is spent), `preexisting` (the contact had a chat from before the connection);
 * `ai_failed` — the AI's turn failed (twice in a row, or once after a lead or a request for a
 * manager) and its hand-over could not be written (stage 4, part 6); `channel_down` — the AI's
 * turn did not start: Instagram's account is not connected, or must be connected again (stage 10,
 * part 29).
 */
export const CONVERSATION_ATTENTIONS = [
  'late_message',
  'ai_no_key',
  'ai_budget',
  'preexisting',
  'ai_failed',
  'channel_down',
] as const;
export type ConversationAttention = (typeof CONVERSATION_ATTENTIONS)[number];
export const MESSAGE_DIRECTIONS = ['in', 'out'] as const;
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number];
/** The customer, the AI, a manager (in the panel, or from the phone), the platform itself. */
export const MESSAGE_AUTHORS = ['customer', 'ai', 'manager', 'system'] as const;
export type MessageAuthor = (typeof MESSAGE_AUTHORS)[number];
export const MESSAGE_TYPES = ['text', 'image', 'audio', 'video', 'document', 'other'] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];
export const MESSAGE_STATUSES = [
  'received',
  'queued',
  'sent',
  'delivered',
  'read',
  'failed',
  'cancelled',
] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];
/**
 * Why an outgoing message was cancelled, when it is not the usual reason (a manager took the
 * conversation): `stale` — an AI reply that waited for the limit of messages to a contact in an
 * hour, cancelled when the customer wrote again; the AI answers once more (stage 10, part 36).
 */
export const MESSAGE_CANCEL_REASONS = ['stale'] as const;
export type MessageCancelReason = (typeof MESSAGE_CANCEL_REASONS)[number];
/**
 * An AI reply held back by the limit of messages to a contact in an hour longer than this after it
 * was written is told to the manager (stage 10, part 36): it would go late, out of its time.
 */
export const LONG_DEFERRAL_MINUTES = 5;
/**
 * `expired` — the file went (stage 6, part 4): past the time files are kept, or with the customer's
 * data erased; the message stays.
 */
export const ATTACHMENT_STATUSES = ['pending', 'stored', 'failed', 'expired', 'linked'] as const;
export type AttachmentStatus = (typeof ATTACHMENT_STATUSES)[number];
/**
 * What became of the text the AI reads instead of a file (stage 5, parts 4 and 5): being made,
 * made, failed, not asked for.
 */
export const ATTACHMENT_EXTRACT_STATUSES = ['pending', 'done', 'failed', 'skipped'] as const;
export type AttachmentExtractStatus = (typeof ATTACHMENT_EXTRACT_STATUSES)[number];

/**
 * The lists of the section: `open` — every open conversation; `mine` — the open ones assigned to
 * the manager asking; `attention` — those that wait for a manager (a message came too late for the
 * AI); `closed` — the closed ones.
 */
/**
 * The lists of «Диалоги»: `mine` — the open conversations of the customers the manager holds;
 * `unheld` (stage 10, part 57) — the open ones of the customers nobody holds who wait for a manager
 * (a lead in work or a conversation of a manager); `not_customers` (stage 10, part 106) — every
 * conversation of the contacts marked «Не клиент», who are in no `attention` and no `unheld`.
 */
export const CONVERSATION_FILTERS = [
  'open',
  'mine',
  'unheld',
  'attention',
  'closed',
  'not_customers',
] as const;
export type ConversationFilter = (typeof CONVERSATION_FILTERS)[number];

/** Conversations on a page of a list, and messages on a page of a conversation. */
export const CONVERSATIONS_PAGE_SIZE = 50;
export const MESSAGES_PAGE_SIZE = 50;
/** The longest reply a manager sends from the panel. */
export const REPLY_MAX_LENGTH = 4096;
/** The latest message of a conversation is shown in its list cut to this many characters. */
export const PREVIEW_MAX_LENGTH = 120;
/**
 * How long after it went out a manager's message may be edited from the panel, in minutes:
 * WhatsApp's own limit for its sender.
 */
export const EDIT_WINDOW_MINUTES = 15;

const Iso = z.iso.datetime({ offset: true });

/** The longest text of the search of the conversations (stage 9, part 2). */
export const CONVERSATIONS_SEARCH_MAX = 100;

/**
 * Query of `GET /api/conversations`: newest first (by the latest message), page by page. `q` — a
 * part of the customer's name (as given, by a manager, in WhatsApp, in the owner's phone, the
 * Instagram username) or of the number; `channel` — one channel only (stage 9, part 2). Never the
 * text of the messages.
 */
export const ConversationsQuerySchema = z.object({
  filter: z.enum(CONVERSATION_FILTERS).default('open'),
  before: ErrorLogCursorSchema.optional(),
  q: z
    .string()
    .trim()
    .min(1)
    .max(CONVERSATIONS_SEARCH_MAX)
    .refine((text) => !text.includes('\0'), { message: 'NUL is not allowed' })
    .optional(),
  channel: z.enum(['whatsapp', 'instagram']).optional(),
  /** With `channel` WhatsApp: one number of the agency only (stage 10, part 54). */
  account: z.coerce.number().pipe(WhatsAppAccountIdSchema).optional(),
});
export type ConversationsQuery = z.infer<typeof ConversationsQuerySchema>;

/**
 * The channels a conversation comes through: WhatsApp, and Instagram Direct (stage 7, the quick
 * test: text only).
 */
export const CONVERSATION_CHANNELS = ['whatsapp', 'instagram'] as const;
export type ConversationChannel = (typeof CONVERSATION_CHANNELS)[number];

/** One conversation as the list and the header of the conversation show it. */
/** The number of the agency a conversation of WhatsApp is with (stage 10, part 54). */
export const ConversationNumberSchema = z.object({
  id: WhatsAppAccountIdSchema,
  /** Its name for the managers («Основной», «Второй»). */
  name: z.string(),
});
export type ConversationNumber = z.infer<typeof ConversationNumberSchema>;

/** `GET /api/conversations/numbers`: the numbers of WhatsApp with their names, for the filter. */
export const ConversationNumbersSchema = z.object({ numbers: z.array(ConversationNumberSchema) });
export type ConversationNumbers = z.infer<typeof ConversationNumbersSchema>;

export const ConversationSummarySchema = z.object({
  id: z.uuid(),
  channel: z.enum(CONVERSATION_CHANNELS),
  /** The number of WhatsApp the customer writes to; null for Instagram (stage 10, part 54). */
  whatsappNumber: ConversationNumberSchema.nullable(),
  /**
   * The customer's conversation on the other number of WhatsApp, when there is one (stage 10, part
   * 54: «Есть диалог на номере «Второй»»); null — none, or a conversation of Instagram.
   */
  otherNumber: z.object({ conversationId: z.uuid(), name: z.string() }).nullable(),
  customer: z.object({
    id: z.uuid(),
    /** As the customer gave it, or as the channel showed it; null until known. */
    name: z.string().nullable(),
    /**
     * The name a manager gave the customer (stage 5, part 6c): shown before every other; null — none.
     */
    manualName: z.string().nullable(),
    /** Digits of the international number (`formatPhoneNumber` shows them); null until known. */
    phone: z.string().nullable(),
    /** The name the owner's phone has for the contact (its address book); null until known. */
    contactName: z.string().nullable(),
    /** The name the customer gave themselves in WhatsApp; null until known. */
    whatsappName: z.string().nullable(),
    /**
     * Where the panel gets the profile picture — our own API (`/api/customers/:id/avatar?v=…`),
     * never WhatsApp's address; null when there is none.
     */
    avatarUrl: z.string().nullable(),
    /**
     * When an administrator erased the customer's data (stage 6, part 4): the conversation keeps
     * its messages without texts and files, the customer without names and number; null — never.
     */
    erasedAt: Iso.nullable(),
  }),
  mode: z.enum(CONVERSATION_MODES),
  status: z.enum(CONVERSATION_STATUSES),
  /** The contact existed in WhatsApp before the number was connected. */
  preexisting: z.boolean(),
  /**
   * The AI does not answer the customer (stage 10, part 20: «AI не отвечает этому клиенту», a
   * regular customer of the agency): «Вернуть AI» is refused until a manager clears the mark.
   */
  aiOff: z.boolean(),
  /**
   * «Не клиент» of the customer (stage 10, part 106): its kind; null — a customer. The bot does not
   * answer and «Вернуть AI» is refused while it stands. Absent from an API before the part.
   */
  notCustomer: z.enum(NOT_CUSTOMER_KINDS).nullable().optional(),
  assignedManager: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  /** The customer's messages since a manager last read the conversation. */
  unreadCount: z.int().min(0),
  attention: z.enum(CONVERSATION_ATTENTIONS).nullable(),
  attentionAt: Iso.nullable(),
  lastMessageAt: Iso,
  /** The latest message, its text cut to PREVIEW_MAX_LENGTH; null when none is stored. */
  lastMessage: z
    .object({
      author: z.enum(MESSAGE_AUTHORS),
      type: z.enum(MESSAGE_TYPES),
      text: z.string().nullable(),
      deleted: z.boolean(),
    })
    .nullable(),
  /**
   * The contact is on the allow-list as it is stored now: only then can a reply go (a number taken
   * off the list keeps its stored conversation, and gets nothing more).
   */
  listed: z.boolean(),
  /**
   * Given back to the AI now, it answers at once (stage 10, part 14): the AI is on, the contact
   * listed, the last message said is the customer's and not older than the AI answers. Read for a
   * conversation a manager holds; false for the AI's own.
   */
  aiAnswersOnReturn: z.boolean(),
  /**
   * The AI waits for a manager's answer to its note, of the last 7 days, in its own open
   * conversation (stage 10, part 103): «Снять вопрос» takes it off. Absent from an API before it.
   */
  aiQuestion: z.boolean().optional(),
});
export type ConversationSummary = z.infer<typeof ConversationSummarySchema>;

/** Response of `GET /api/conversations`. */
export const ConversationsResponseSchema = z.object({
  conversations: z.array(ConversationSummarySchema),
  /** Pass as `before` for the next, older page; null when there is none. */
  nextBefore: ErrorLogCursorSchema.nullable(),
});
export type ConversationsResponse = z.infer<typeof ConversationsResponseSchema>;

/** Query of `GET /api/conversations/:id/messages`: newest first, page by page. */
export const MessagesQuerySchema = z.object({
  before: ErrorLogCursorSchema.optional(),
});
export type MessagesQuery = z.infer<typeof MessagesQuerySchema>;

/**
 * What the AI read of a file of the customer (stage 5, parts 4 and 5): the transcript of a voice
 * message or the description of a photo (`done` only), and why there is none — a code, never the
 * customer's data (`too_long`, `series_limit`, `stt_rejected`, …).
 */
export const AttachmentExtractSchema = z.object({
  status: z.enum(ATTACHMENT_EXTRACT_STATUSES),
  text: z.string().nullable(),
  error: z.string().nullable(),
});
export type AttachmentExtract = z.infer<typeof AttachmentExtractSchema>;

/** A file of a message: what the panel shows of it; the file itself is `GET /api/attachments/:id`. */
export const AttachmentViewSchema = z.object({
  id: z.uuid(),
  mimeType: z.string().nullable(),
  fileName: z.string().nullable(),
  /** Bytes; null until known. */
  size: z.int().min(0).nullable(),
  /** Seconds of a voice message or a video. */
  duration: z.int().min(0).nullable(),
  status: z.enum(ATTACHMENT_STATUSES),
  /** What the AI read of it; null — nothing is read of this file (a file of ours, a document). */
  extract: AttachmentExtractSchema.nullable(),
  /**
   * A photo of a hotel sent to the customer (stage 6, part 5c, status `linked`): its public
   * address at kompastour.com, no file of ours. Absent for every other file.
   */
  sourceUrl: z
    .url({ protocol: /^https$/ })
    .nullable()
    .optional(),
});
export type AttachmentView = z.infer<typeof AttachmentViewSchema>;

/** The message a message answers, as the panel quotes it above it. */
export const QuotedMessageSchema = z.object({
  id: z.uuid(),
  author: z.enum(MESSAGE_AUTHORS),
  type: z.enum(MESSAGE_TYPES),
  /** Its text cut to PREVIEW_MAX_LENGTH; null for a file without a caption. */
  text: z.string().nullable(),
  deleted: z.boolean(),
});
export type QuotedMessage = z.infer<typeof QuotedMessageSchema>;

/** One message of a conversation. */
export const MessageViewSchema = z.object({
  id: z.uuid(),
  direction: z.enum(MESSAGE_DIRECTIONS),
  author: z.enum(MESSAGE_AUTHORS),
  /** The manager who wrote it in the panel; null for every other message (from the phone too). */
  managerId: z.uuid().nullable(),
  /** Their name, as the conversation shows it. */
  managerName: z.string().nullable(),
  type: z.enum(MESSAGE_TYPES),
  /** The current version of the text, or the caption of a file. */
  text: z.string().nullable(),
  /** The versions before the current one, oldest first (the message was edited). */
  editHistory: z.array(z.object({ text: z.string().nullable(), replacedAt: Iso })),
  editedAt: Iso.nullable(),
  /** The customer deleted it; its text stays for the manager. */
  deletedAt: Iso.nullable(),
  status: z.enum(MESSAGE_STATUSES),
  /** Why sending failed; never the customer's data. */
  error: z.string().nullable(),
  /** It waits for the channel (the session does not work, or WhatsApp restricts the number). */
  heldAt: Iso.nullable(),
  /**
   * A message still to go that waits for the limit of messages to a contact in an hour: when it may
   * go (stage 10, part 36). Null for any other.
   */
  deferredUntil: Iso.nullable(),
  /** A cancelled message: why, when not the usual reason (a manager took the conversation). */
  cancelReason: z.enum(MESSAGE_CANCEL_REASONS).nullable(),
  /** The customer's reaction (an emoji). */
  reaction: z.string().nullable(),
  /** When it was written, or when it goes out (an outgoing message). */
  occurredAt: Iso,
  attachments: z.array(AttachmentViewSchema),
  /** The message it answers (a quote); null for none, or one that is not stored. */
  replyTo: QuotedMessageSchema.nullable(),
});
export type MessageView = z.infer<typeof MessageViewSchema>;

/** Response of `GET /api/conversations/:id/messages`: newest first. */
export const MessagesResponseSchema = z.object({
  messages: z.array(MessageViewSchema),
  nextBefore: ErrorLogCursorSchema.nullable(),
});
export type MessagesResponse = z.infer<typeof MessagesResponseSchema>;

/** Body of `POST /api/conversations/:id/messages`: a manager's reply. */
export const ReplyRequestSchema = z.object({
  text: z.string().trim().min(1).max(REPLY_MAX_LENGTH),
  /** The message of the conversation it answers, quoted in WhatsApp. */
  replyToId: z.uuid().optional(),
});
export type ReplyRequest = z.infer<typeof ReplyRequestSchema>;

/** Response of the reply: the message is queued; it goes out at the pace of the number. */
export const ReplyResponseSchema = z.object({ messageId: z.uuid() });
export type ReplyResponse = z.infer<typeof ReplyResponseSchema>;

/**
 * Body of `PATCH /api/conversations/:id/messages/:messageId`: the new text of a manager's own
 * message, sent from the panel, within EDIT_WINDOW_MINUTES after it went out.
 */
export const EditRequestSchema = z.object({
  text: z.string().trim().min(1).max(REPLY_MAX_LENGTH),
});
export type EditRequest = z.infer<typeof EditRequestSchema>;

/** Response of the edit: WhatsApp took it, and the message shows it. */
export const EditResponseSchema = z.object({ messageId: z.uuid() });
export type EditResponse = z.infer<typeof EditResponseSchema>;

/** Response of `GET /api/conversations/unread`: the badge of «Диалоги» in the menu (stage 5, part 6c). */
export const UnreadConversationsSchema = z.object({
  /** The conversations with messages of the customer no manager read yet. */
  conversations: z.int().min(0),
});
export type UnreadConversations = z.infer<typeof UnreadConversationsSchema>;

/** The longest name a manager gives a customer. */
export const CUSTOMER_NAME_MAX = 100;

/**
 * Body of `PUT /api/customers/:id/name` (stage 5, part 6c: WhatsApp gives no names of the phone's
 * address book): the name a manager gives the customer, one line, trimmed; an empty one takes it
 * away, and the automatic name is shown again.
 */
export const CustomerNameRequestSchema = z.object({
  name: z
    .string()
    .trim()
    .max(CUSTOMER_NAME_MAX)
    .regex(/^\P{Cc}*$/u),
});
export type CustomerNameRequest = z.infer<typeof CustomerNameRequestSchema>;

/** Response of the name: as it is kept now; null — none. */
export const CustomerNameResponseSchema = z.object({ manualName: z.string().nullable() });
export type CustomerNameResponse = z.infer<typeof CustomerNameResponseSchema>;

/** The codes of the section's refusals, for the panel's messages. */
export const ConversationsErrorCode = {
  /** 409: the contact is no longer on the allow-list: no reply goes to it. */
  notListed: 'CONVERSATION_NOT_LISTED',
  /** 409: WhatsApp is not configured on the server: no reply can go. */
  channelNotConfigured: 'CONVERSATION_CHANNEL_NOT_CONFIGURED',
  /**
   * 409: the message cannot be edited — not the manager's own from the panel, not a text, not gone
   * out yet, deleted, or older than EDIT_WINDOW_MINUTES.
   */
  notEditable: 'MESSAGE_NOT_EDITABLE',
  /**
   * 409: WhatsApp (WAHA) did not take the edit; the message is as it was (a 5xx would hide the
   * code: the API answers every 5xx as INTERNAL_ERROR).
   */
  editFailed: 'MESSAGE_EDIT_FAILED',
  /**
   * 409: the message a reply quotes is not of the conversation, or WhatsApp does not have it (not
   * gone out yet, failed, cancelled).
   */
  replyTarget: 'REPLY_TARGET_NOT_FOUND',
  /**
   * 409: the AI does not answer the customer (stage 10, part 20: «AI не отвечает этому клиенту»):
   * the conversation is not given back to it.
   */
  aiOff: 'CONVERSATION_AI_OFF',
  /**
   * 409: the contact is marked «Не клиент» (stage 10, part 106): the conversation is not given back
   * to the AI until «Это клиент».
   */
  notCustomer: 'CONVERSATION_NOT_CUSTOMER',
} as const;
