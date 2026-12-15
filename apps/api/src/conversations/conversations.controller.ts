import {
  type ConversationSummary,
  ConversationsErrorCode,
  type ConversationsQuery,
  ConversationsQuerySchema,
  type ConversationsResponse,
  type EditRequest,
  EditRequestSchema,
  type EditResponse,
  type MessagesQuery,
  MessagesQuerySchema,
  type MessagesResponse,
  type RefreshResponse,
  type RefreshStatus,
  type ReplyRequest,
  ReplyRequestSchema,
  type ReplyResponse,
  type UnreadConversations,
  type ConversationNumbers,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth } from '../auth/auth.decorators.js';
import { MessageEdits } from '../channels/message-edits.js';
import { OutgoingMessages } from '../channels/outgoing-messages.js';
import { type AppConfig, instagramConnected } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import type { Channel } from '../db/schema.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { ConversationModes, type ModeOutcome } from './conversation-modes.js';
import { ConversationRefreshes } from './conversation-refreshes.js';
import { ConversationsReader } from './conversations-reader.js';

/** An id that is not a UUID is a malformed request (400), not a missing conversation. */
const IdSchema = z.uuid().transform((id) => id.toLowerCase());
const idPipe = new ZodValidationPipe(IdSchema);

const missing = () => new NotFoundException('No such conversation');

/**
 * The «Диалоги» section (spec, section 9: `GET /conversations`, `GET /conversations/:id/messages`,
 * `POST /conversations/:id/messages`, `takeover`, `return-to-ai`, `close`; stage 3, part 6; the
 * edit of a manager's own message, `PATCH /conversations/:id/messages/:messageId`, live fixes;
 * «Обновить», `POST /conversations/:id/refresh`, `POST /conversations/refresh` and
 * `GET /conversations/refresh/:refreshId`, part 4c): every
 * signed-in manager, of either role. Only what the platform stored is shown — the conversations of
 * the WhatsApp allow-list; a reply goes through the queue of message.send (its pace, its lease, its
 * check of the allow-list) and only to a contact the list has now. Each action answers with the
 * conversation as it is after it; the other open panels learn of it over WebSocket.
 */
@Controller('conversations')
export class ConversationsController {
  constructor(
    private readonly reader: ConversationsReader,
    private readonly modes: ConversationModes,
    private readonly outgoing: OutgoingMessages,
    private readonly edits: MessageEdits,
    private readonly refreshes: ConversationRefreshes,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(ConversationsQuerySchema)) query: ConversationsQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ConversationsResponse> {
    return this.reader.list(query.filter, auth.manager.id, query.before, {
      q: query.q,
      channel: query.channel,
      account: query.account,
    });
  }

  /** The numbers of WhatsApp with their names (stage 10, part 54): the filter of the list. */
  @Get('numbers')
  numbers(): Promise<ConversationNumbers> {
    return this.reader.numbers();
  }

  /** The badge of «Диалоги» in the menu: how many conversations have unread messages (part 6c). */
  @Get('unread')
  unread(): Promise<UnreadConversations> {
    return this.reader.unread();
  }

  /**
   * «Обновить» for every conversation of the allow-list: the refresh runs in the background (at
   * most every 2 minutes; a press meanwhile gets the one under way).
   */
  @Post('refresh')
  @HttpCode(HttpStatus.ACCEPTED)
  async refreshAll(): Promise<RefreshResponse> {
    this.#whatsAppConfigured();
    return { refreshId: await this.refreshes.start(undefined) };
  }

  /** How a refresh went: running, done with its counts, or failed. */
  @Get('refresh/:refreshId')
  async refreshStatus(@Param('refreshId', idPipe) refreshId: string): Promise<RefreshStatus> {
    const status = await this.refreshes.status(refreshId);
    if (status === undefined) throw new NotFoundException('No such refresh');
    return status;
  }

  @Get(':id')
  async get(@Param('id', idPipe) id: string): Promise<ConversationSummary> {
    const conversation = await this.reader.get(id);
    if (conversation === undefined) throw missing();
    return conversation;
  }

  @Get(':id/messages')
  async messages(
    @Param('id', idPipe) id: string,
    @Query(new ZodValidationPipe(MessagesQuerySchema)) query: MessagesQuery,
  ): Promise<MessagesResponse> {
    const page = await this.reader.messages(id, query.before);
    if (page === undefined) throw missing();
    return page;
  }

  /**
   * «Обновить» for one conversation: only one whose contact the allow-list has now (as a reply),
   * at most every 30 s (a press meanwhile gets the refresh under way).
   */
  @Post(':id/refresh')
  @HttpCode(HttpStatus.ACCEPTED)
  async refresh(@Param('id', idPipe) id: string): Promise<RefreshResponse> {
    this.#whatsAppConfigured();
    const conversation = await this.reader.get(id);
    if (conversation === undefined) throw missing();
    if (!conversation.listed) {
      throw new HttpException('The contact is not on the allow-list', HttpStatus.CONFLICT, {
        errorCode: ConversationsErrorCode.notListed,
      });
    }
    return { refreshId: await this.refreshes.start(id) };
  }

  /**
   * A manager's reply: queued, it hands the conversation to the manager and cancels the AI's
   * replies not sent yet (spec, section 11). Refused while its channel is not configured on the
   * server (no gateway would ever send it), and for a contact the allow-list no longer has.
   */
  @Post(':id/messages')
  @HttpCode(HttpStatus.CREATED)
  async reply(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(ReplyRequestSchema)) body: ReplyRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ReplyResponse> {
    const conversation = await this.reader.get(id);
    if (conversation === undefined) throw missing();
    this.#channelConfigured(conversation.channel);
    const queued = await this.outgoing.queueReply({
      conversationId: id,
      author: 'manager',
      managerId: auth.manager.id,
      text: body.text,
      ...(body.replyToId === undefined ? {} : { replyToId: body.replyToId.toLowerCase() }),
    });
    switch (queued.outcome) {
      case 'queued':
        return { messageId: queued.messageId };
      case 'missing':
        throw missing();
      case 'refused':
        throw new HttpException('The contact is not on the allow-list', HttpStatus.CONFLICT, {
          errorCode: ConversationsErrorCode.notListed,
        });
      case 'no-target':
        throw new HttpException('The quoted message cannot be quoted', HttpStatus.CONFLICT, {
          errorCode: ConversationsErrorCode.replyTarget,
        });
      default:
        // `not-ai` and `late` refuse only the AI's replies.
        throw new Error(`a manager's reply was refused: ${queued.outcome}`);
    }
  }

  /**
   * A manager edits their own message sent from the panel, within WhatsApp's 15 minutes: it goes
   * to WAHA at once, and the message keeps its earlier text in its history. Refused (409) for a
   * message that cannot be edited, a contact off the allow-list, WhatsApp not configured, and when
   * WAHA did not take it (`MESSAGE_EDIT_FAILED`: the message is as it was).
   */
  @Patch(':id/messages/:messageId')
  async edit(
    @Param('id', idPipe) id: string,
    @Param('messageId', idPipe) messageId: string,
    @Body(new ZodValidationPipe(EditRequestSchema)) body: EditRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<EditResponse> {
    const outcome = await this.edits.edit({
      conversationId: id,
      messageId,
      managerId: auth.manager.id,
      text: body.text,
    });
    switch (outcome) {
      case 'edited':
      case 'unchanged':
        return { messageId };
      case 'missing':
        throw new NotFoundException('No such message');
      case 'not-editable':
        throw new HttpException('The message cannot be edited', HttpStatus.CONFLICT, {
          errorCode: ConversationsErrorCode.notEditable,
        });
      case 'refused':
        throw new HttpException('The contact is not on the allow-list', HttpStatus.CONFLICT, {
          errorCode: ConversationsErrorCode.notListed,
        });
      case 'not-configured':
        throw new HttpException('WhatsApp is not configured', HttpStatus.CONFLICT, {
          errorCode: ConversationsErrorCode.channelNotConfigured,
        });
      case 'failed':
        throw new HttpException('WhatsApp did not take the edit', HttpStatus.CONFLICT, {
          errorCode: ConversationsErrorCode.editFailed,
        });
    }
  }

  /** The manager takes the conversation: `human`, assigned to them, the AI's replies cancelled. */
  @Post(':id/takeover')
  @HttpCode(HttpStatus.OK)
  async takeOver(
    @Param('id', idPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ConversationSummary> {
    const { outcome } = await this.modes.takeOver(id, auth.manager.id);
    return this.#after(id, outcome);
  }

  /** The AI answers the conversation again; nobody is assigned. The note names who gave it back. */
  @Post(':id/return-to-ai')
  @HttpCode(HttpStatus.OK)
  async returnToAi(
    @Param('id', idPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ConversationSummary> {
    return this.#after(id, await this.modes.returnToAi(id, auth.manager.id));
  }

  /** The conversation is done; the customer's next message opens it again. */
  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  async close(
    @Param('id', idPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ConversationSummary> {
    return this.#after(id, await this.modes.close(id, auth.manager.id));
  }

  /**
   * «Снять вопрос» (stage 10, part 103): the AI's notes waiting for a manager need no answer — a note
   * closes them; nothing goes to the customer, the mode stays.
   */
  @Post(':id/dismiss-questions')
  @HttpCode(HttpStatus.OK)
  async dismissQuestions(
    @Param('id', idPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ConversationSummary> {
    return this.#after(id, await this.modes.dismissQuestions(id, auth.manager.id));
  }

  /** A manager read the conversation: its unread count goes to 0. */
  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  async markRead(@Param('id', idPipe) id: string): Promise<ConversationSummary> {
    return this.#after(id, await this.modes.markRead(id));
  }

  /** Refused (409) while the conversation's channel is not configured: nothing could reach it. */
  #channelConfigured(channel: Channel): void {
    if (channel === 'whatsapp') {
      this.#whatsAppConfigured();
      return;
    }
    if (!instagramConnected(this.config)) {
      throw new HttpException('Instagram is not configured', HttpStatus.CONFLICT, {
        errorCode: ConversationsErrorCode.channelNotConfigured,
      });
    }
  }

  /** Refused (409) while WhatsApp is not configured on the server: nothing could reach it. */
  #whatsAppConfigured(): void {
    if (this.config.WAHA_URL === undefined || this.config.WAHA_API_KEY === undefined) {
      throw new HttpException('WhatsApp is not configured', HttpStatus.CONFLICT, {
        errorCode: ConversationsErrorCode.channelNotConfigured,
      });
    }
  }

  async #after(id: string, outcome: ModeOutcome): Promise<ConversationSummary> {
    if (outcome === 'ai_off') {
      throw new HttpException('The AI does not answer this customer', HttpStatus.CONFLICT, {
        errorCode: ConversationsErrorCode.aiOff,
      });
    }
    if (outcome === 'not_customer') {
      throw new HttpException('The contact is marked as not a customer', HttpStatus.CONFLICT, {
        errorCode: ConversationsErrorCode.notCustomer,
      });
    }
    const conversation = outcome === 'missing' ? undefined : await this.reader.get(id);
    if (conversation === undefined) throw missing();
    return conversation;
  }
}
