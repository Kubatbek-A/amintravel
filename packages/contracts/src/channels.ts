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

export const WhatsAppChannelSchema = z.object({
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

/** The codes of the section's refusals, for the panel's messages. */
export const ChannelsErrorCode = {
  /** 409: WAHA is not configured on the server. */
  notConfigured: 'CHANNEL_NOT_CONFIGURED',
  /** 424: WAHA did not answer, or refused. */
  unavailable: 'CHANNEL_UNAVAILABLE',
  /** 409: the session is not waiting for a QR code to be scanned. */
  noQr: 'CHANNEL_NO_QR',
} as const;
