import type { Secret } from '../../config/secret.js';
import { type AccountId, FIRST_ACCOUNT } from '../../db/schema.js';
import type { WahaSessionConfig } from './waha-client.js';
import { WAHA_EVENTS } from './waha-intake.js';

/**
 * How the linked device shows in the owner's WhatsApp («Связанные устройства»): `Chrome (Amin)`
 * instead of GOWS's own `Firefox (Ubuntu)`, so the owner knows which device is the platform.
 */
export const WAHA_DEVICE_NAME = 'Amin';
/**
 * The device of the second number (stage 10, part 54): `Amin 2`. The first keeps `Amin` — its
 * configuration is the one of its linked session, unchanged.
 */
export const WAHA_SECOND_DEVICE_NAME = 'Amin 2';

/**
 * The configuration of the session, written by the platform every time the «Каналы» section
 * starts it — never set by hand in WAHA's dashboard (stage 3 plan, section 3):
 *
 * - `ignore`: statuses, groups, channels and broadcast lists never reach the webhook — the first
 *   filter; the intake drops them itself as well (it does not rely on this one);
 * - `gows.storage`: GOWS keeps the messages and chats it needs for a file asked for later
 *   (automatic downloads are off), the history of a listed chat (`preexisting`) and the
 *   reconciliation (part 5), and the address book (`contacts`; the owner's decision of
 *   2026-10-12: without it WAHA gives no contact's name nor push name) — kept inside WAHA only;
 *   the platform reads from it the names of the listed numbers alone (WhatsAppProfiles). Groups
 *   and labels are not kept. A change here takes effect on «Перезапустить» (it writes this
 *   configuration; WAHA stops and starts the session with it, the number stays linked);
 * - `webhooks`: one, to the web service over the internal network, with the events the intake
 *   reads, signed with WAHA_WEBHOOK_HMAC_KEY, retried by WAHA a few times (what is lost after them
 *   the reconciliation of part 5 brings back).
 */
export function wahaSessionConfig(
  webhook: { url: string; hmacKey: Secret },
  account: AccountId = FIRST_ACCOUNT,
): WahaSessionConfig {
  return {
    client: {
      deviceName: account === FIRST_ACCOUNT ? WAHA_DEVICE_NAME : WAHA_SECOND_DEVICE_NAME,
      browserName: 'Chrome',
    },
    ignore: { status: true, groups: true, channels: true, broadcast: true },
    gows: {
      storage: { messages: true, chats: true, contacts: true, groups: false, labels: false },
    },
    webhooks: [
      {
        url: webhook.url,
        events: [...WAHA_EVENTS],
        hmac: { key: webhook.hmacKey.reveal() },
        retries: { policy: 'exponential', delaySeconds: 2, attempts: 5 },
      },
    ],
  };
}
