import * as z from 'zod';

/*
 * The «Каналы» section (spec, section 9; stage 3, part 3): the state of WhatsApp, its QR code to
 * pair the number, and the restart and the unlinking of the session. Administrators only. Nothing
 * of the connected account is shown: not its number, not its name.
 */

/**
 * The state of the WhatsApp session: WAHA's own statuses, `none` — WAHA has no session yet (the
 * button «Подключить» creates it), `unavailable` — WAHA did not answer. PASSKEY_* — pairing by a
 * passkey, which the platform does not use.
 */
export const WHATSAPP_SESSION_STATES = [
  'none',
  'unavailable',
  'STOPPED',
  'STARTING',
  'SCAN_QR_CODE',
  'PASSKEY_REQUIRED',
  'PASSKEY_CONFIRMATION_REQUIRED',
  'WORKING',
  'FAILED',
] as const;
export type WhatsAppSessionState = (typeof WHATSAPP_SESSION_STATES)[number];

/**
 * The numbers of WhatsApp of the agency (stage 10, part 54; the owner's decision of 2026-12-07:
 * two): 1 — the number connected before (its session `default`), 2 — the second.
 */
export const WHATSAPP_ACCOUNT_IDS = [1, 2] as const;
export type WhatsAppAccountId = (typeof WHATSAPP_ACCOUNT_IDS)[number];
export const WhatsAppAccountIdSchema = z.union([z.literal(1), z.literal(2)]);
/** The longest name of a number the managers see («Основной», «Второй»). */
export const WHATSAPP_ACCOUNT_NAME_MAX = 40;

export const WhatsAppChannelSchema = z.object({
  /** Which number of the agency (stage 10, part 54). */
  account: WhatsAppAccountIdSchema,
  /** Its name for the managers: the label of its conversations, the text of its alerts. */
  name: z.string().min(1).max(WHATSAPP_ACCOUNT_NAME_MAX),
  /** «AI отвечает на этом номере». */
  aiEnabled: z.boolean(),
  /**
   * WAHA's address and key and the key of its webhooks are set on the server: without them there
   * is no session to show and no button works.
   */
  configured: z.boolean(),
  session: z.enum(WHATSAPP_SESSION_STATES),
  /** When the session first worked with the number linked now; null before. ISO 8601. */
  connectedAt: z.iso.datetime({ offset: true }).nullable(),
});
export type WhatsAppChannel = z.infer<typeof WhatsAppChannelSchema>;

/** `GET /api/channels/whatsapp/accounts` (stage 10, part 54): both numbers, the first first. */
export const WhatsAppChannelsSchema = z.object({ accounts: z.array(WhatsAppChannelSchema) });
export type WhatsAppChannels = z.infer<typeof WhatsAppChannelsSchema>;

/**
 * Body of `PATCH /api/channels/whatsapp/accounts/:account`: a new name, the AI on or off on the
 * number; at least one of them.
 */
export const WhatsAppAccountChangeSchema = z
  .object({
    name: z.string().trim().min(1).max(WHATSAPP_ACCOUNT_NAME_MAX).optional(),
    aiEnabled: z.boolean().optional(),
  })
  .refine((change) => change.name !== undefined || change.aiEnabled !== undefined, {
    message: 'Nothing to change',
  });
export type WhatsAppAccountChange = z.infer<typeof WhatsAppAccountChangeSchema>;

/**
 * `GET /api/channels/whatsapp/losses` (stage 3, part 4c): how many messages of the listed chats
 * were lost within the last day — WAHA's event came and was processed, no message came of it. More
 * than none: «Обновить» in the «Диалоги» section brings them back.
 */
export const WhatsAppLossesSchema = z.object({ lostMessages: z.int().min(0) });
export type WhatsAppLosses = z.infer<typeof WhatsAppLossesSchema>;

/** The largest QR image the panel takes: WAHA's are ~5 KB. */
export const QR_IMAGE_MAX_LENGTH = 200_000;

/** The QR code to scan in WhatsApp («Связанные устройства»): a PNG as a `data:` URL. */
export const WhatsAppQrSchema = z.object({
  image: z
    .string()
    .max(QR_IMAGE_MAX_LENGTH)
    .regex(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/),
});
export type WhatsAppQr = z.infer<typeof WhatsAppQrSchema>;

/**
 * The word an administrator types to confirm «Отвязать и стереть данные WAHA» (stage 6, part 5):
 * WAHA's copy of the number's messages, chats and contacts on the server cannot be brought back, so
 * the server asks for it too, not only the panel.
 */
export const WHATSAPP_ERASE_WORD = 'стереть';

/** Body of `POST /api/channels/whatsapp/erase`: the word, in any case, spaces around it allowed. */
export const WhatsAppEraseRequestSchema = z.object({
  confirm: z.string().refine((typed) => typed.trim().toLowerCase() === WHATSAPP_ERASE_WORD, {
    message: `Type «${WHATSAPP_ERASE_WORD}» to confirm`,
  }),
});
export type WhatsAppEraseRequest = z.infer<typeof WhatsAppEraseRequestSchema>;

/*
 * Instagram in the «Каналы» section (stage 10, part 29): the account the channel goes through in
 * Zernio, connected from the panel through Instagram's page of consent and back. Administrators
 * only. The key of Zernio and the secret of its webhook are never in an answer.
 */

/**
 * The state of the account: `none` — none is connected; `working`; `warning` — it works, Zernio has
 * remarks (`reason`); `reconnect` — it must be connected again (its token is dead, it was
 * disconnected, Zernio has it no more); `error` — Zernio reports an error (`reason`);
 * `unavailable` — Zernio did not answer.
 */
export const INSTAGRAM_ACCOUNT_STATES = [
  'none',
  'working',
  'warning',
  'reconnect',
  'error',
  'unavailable',
] as const;
export type InstagramAccountState = (typeof INSTAGRAM_ACCOUNT_STATES)[number];

export const InstagramChannelSchema = z.object({
  /** ZERNIO_API_KEY and ZERNIO_WEBHOOK_SECRET are set on the server: without them no button works. */
  configured: z.boolean(),
  state: z.enum(INSTAGRAM_ACCOUNT_STATES),
  /** The account's username in Instagram, without `@`; null — none, or not known yet. */
  username: z.string().max(100).nullable(),
  /** When it was connected; null — none, or not known. ISO 8601. */
  connectedAt: z.iso.datetime({ offset: true }).nullable(),
  /** The name of the administrator who connected it; null — none, or not known. */
  connectedBy: z.string().max(500).nullable(),
  /** Zernio's reason while the account is not healthy; null otherwise. */
  reason: z.string().max(300).nullable(),
  /**
   * «AI отвечает в Instagram» (stage 10, part 85): the setting `instagram.aiEnabled` as stored now.
   * Off — the AI does not answer Instagram, as «AI отвечает на этом номере» of WhatsApp.
   */
  aiEnabled: z.boolean(),
});
export type InstagramChannel = z.infer<typeof InstagramChannelSchema>;

/** Body of `PATCH /api/channels/instagram` (stage 10, part 85): «AI отвечает в Instagram». */
export const InstagramChannelChangeSchema = z.object({ aiEnabled: z.boolean() });
export type InstagramChannelChange = z.infer<typeof InstagramChannelChangeSchema>;

/**
 * `POST /api/channels/instagram/connect` and `/reconnect`: Instagram's page of consent to go to;
 * null — Zernio connected the account at once.
 */
export const InstagramConnectSchema = z.object({
  authUrl: z.url({ protocol: /^https$/ }).nullable(),
});
export type InstagramConnect = z.infer<typeof InstagramConnectSchema>;

/** The parameter of the address of the return («Каналы») the mark goes in. */
export const INSTAGRAM_RETURN_PARAM = 'igconnect';

/**
 * Body of `POST /api/channels/instagram/return`: the mark of the address of the return, and what
 * Zernio added to it — `accountId` on success, `error` on failure.
 */
export const InstagramReturnRequestSchema = z.object({
  mark: z.string().regex(/^[A-Za-z0-9_-]{20,100}$/),
  accountId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,100}$/)
    .optional(),
  error: z.string().max(200).optional(),
});
export type InstagramReturnRequest = z.infer<typeof InstagramReturnRequestSchema>;

/** The codes of the section's refusals, for the panel's messages. */
export const ChannelsErrorCode = {
  /** 409: WAHA (or Zernio, for Instagram) is not configured on the server. */
  notConfigured: 'CHANNEL_NOT_CONFIGURED',
  /** 424: WAHA (or Zernio) did not answer, or refused. */
  unavailable: 'CHANNEL_UNAVAILABLE',
  /** 409: the session is not waiting for a QR code to be scanned. */
  noQr: 'CHANNEL_NO_QR',
  /** 409: no Instagram account is connected (stage 10, part 29). */
  noAccount: 'CHANNEL_NO_ACCOUNT',
  /** 409: an Instagram account is connected already: disconnect it before connecting another. */
  alreadyConnected: 'CHANNEL_ALREADY_CONNECTED',
  /** 409: the mark of the return is another administrator's, has expired, or was used. */
  connectExpired: 'CHANNEL_CONNECT_EXPIRED',
  /** 409: the account did not come back connected, or Zernio did not confirm it. */
  connectRefused: 'CHANNEL_CONNECT_REFUSED',
} as const;
