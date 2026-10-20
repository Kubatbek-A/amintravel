import {
  type SettingKey,
  type SettingsHistoryResponse,
  type SettingView,
  SETTING_KEYS,
  settingDefinition,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Manager } from '../db/schema.js';
import { ActorNotAdminError } from '../managers/manager-accounts.service.js';
import { QueueService } from '../queue/queue.module.js';
import { WHATSAPP_CONTACTS_KEY, whatsappContactsQueue } from '../queue/queues.js';
import { SettingsStore, type StoredSettingDetail } from './settings-store.js';
import { SettingsService } from './settings.service.js';

/**
 * The settings of the rule of WhatsApp's contacts (ContactPolicy, stage 6, part 5): a change of any
 * of them has `whatsapp.contacts` learn the LIDs of the numbers the rule now names at once.
 */
export const CONTACT_RULE_KEYS: readonly SettingKey[] = [
  'whatsapp.allowedNumbers',
  'whatsapp.answerAll',
  'whatsapp.excludedNumbers',
];

/** The setting as the section shows it, from its description and what is stored for it. */
export function toSettingView(
  key: SettingKey,
  stored: StoredSettingDetail | undefined,
): SettingView {
  const definition = settingDefinition(key);
  const parsed = stored === undefined ? undefined : definition.schema.safeParse(stored.value);
  const overridden = parsed?.success === true;
  return {
    key,
    group: definition.group,
    value: overridden ? parsed.data : definition.default,
    default: definition.default,
    overridden,
    storedValueIgnored: stored !== undefined && !overridden,
    input: definition.input,
    updatedAt: stored?.updatedAt.toISOString() ?? null,
    updatedBy: stored?.updatedByName ?? null,
  };
}

/**
 * What an administrator does in the «Настройки» section. It reads the database directly, not the
 * cache of SettingsService: the section shows what is stored now. A change made here applies in this
 * process at once (the cache is invalidated), in the others within their cache period — or at once
 * where the code reads the stored value (`current`: the allow-list of WhatsApp). Every change and
 * every refusal is logged with the administrator's id and the key; the values are in the history.
 */
@Injectable()
export class SettingsAdmin {
  constructor(
    private readonly store: SettingsStore,
    private readonly settings: SettingsService,
    private readonly queue: QueueService,
    @InjectPinoLogger(SettingsAdmin.name) private readonly logger: PinoLogger,
  ) {}

  /** Every setting, in the order of SETTINGS. */
  async list(): Promise<SettingView[]> {
    const stored = new Map((await this.store.loadDetailed()).map((row) => [row.key, row]));
    return SETTING_KEYS.map((key) => toSettingView(key, stored.get(key)));
  }

  /** Stores `value`, already checked against the setting's schema. */
  async update(
    actor: Manager,
    key: SettingKey,
    value: unknown,
  ): Promise<{ setting: SettingView; changed: boolean }> {
    return this.#change(actor, key, value, 'update');
  }

  /** Removes the stored value: the default is in force again. */
  async reset(
    actor: Manager,
    key: SettingKey,
  ): Promise<{ setting: SettingView; changed: boolean }> {
    return this.#change(actor, key, undefined, 'reset');
  }

  /** A page of the history, newest first. */
  async history(options: { before?: string; limit: number }): Promise<SettingsHistoryResponse> {
    const page = await this.store.history(options);
    return {
      entries: page.entries.map((entry) => ({
        ...entry,
        createdAt: entry.createdAt.toISOString(),
      })),
      nextBefore: page.nextBefore,
    };
  }

  /**
   * The LIDs of a new number — allowed, or excluded while «Отвечать всем» is on — are learnt at
   * once, not at the next run of `whatsapp.contacts`: until then a chat by LID of an allowed number
   * is dropped, and one of an excluded number is told only when the worker reads it. The change is
   * stored either way; a job that cannot be queued now waits for the schedule (ten minutes).
   */
  async #resolveContacts(): Promise<void> {
    try {
      await this.queue.enqueue(whatsappContactsQueue, {}, { singletonKey: WHATSAPP_CONTACTS_KEY });
    } catch (error) {
      this.logger.warn({ err: error }, 'whatsapp contacts not queued; the schedule will run them');
    }
  }

  async #change(
    actor: Manager,
    key: SettingKey,
    value: unknown,
    action: 'update' | 'reset',
  ): Promise<{ setting: SettingView; changed: boolean }> {
    let changed: boolean;
    try {
      changed = await this.store.write(actor.id, {
        key,
        value,
        defaultValue: settingDefinition(key).default,
      });
    } catch (error) {
      if (error instanceof ActorNotAdminError) {
        this.logger.warn(
          { actorId: actor.id, key, action, reason: error.name },
          'setting change refused',
        );
      }
      throw error;
    }
    if (changed) {
      this.settings.invalidate();
      this.logger.info({ actorId: actor.id, key, action }, 'setting changed');
      if (CONTACT_RULE_KEYS.includes(key)) await this.#resolveContacts();
    }
    return { setting: toSettingView(key, await this.store.findDetailed(key)), changed };
  }
}
