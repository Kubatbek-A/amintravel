import type { Secret } from '../../config/secret.js';
import type { WahaSessionConfig } from './waha-client.js';
import { WAHA_EVENTS } from './waha-intake.js';

/**
 * How the linked device shows in the owner's WhatsApp («Связанные устройства»): `Chrome (Amin)`
 * instead of GOWS's own `Firefox (Ubuntu)`, so the owner knows which device is the platform.
 */
export const WAHA_DEVICE_NAME = 'Amin';

/**
 * The configuration of the session, written by the platform every time the «Каналы» section
 * starts it — never set by hand in WAHA's dashboard (stage 3 plan, section 3):
 *
 * - `ignore`: statuses, groups, channels and broadcast lists never reach the webhook — the first
 *   filter; the intake drops them itself as well (it does not rely on this one);
 * - `gows.storage`: GOWS keeps the messages and chats it needs for a file asked for later
 *   (automatic downloads are off), the history of a listed chat (`preexisting`) and the
 *   reconciliation (part 5). The address book (`contacts`), groups and labels are not kept: no
 *   code path of this part reads them (LIDs come from `lids/pn`; part 4 checks that it still
 *   answers with contacts off, and if it does not, turns `contacts` back on and records why);
 * - `webhooks`: one, to the web service over the internal network, with the events the intake
 *   reads, signed with WAHA_WEBHOOK_HMAC_KEY, retried by WAHA a few times (what is lost after them
 *   the reconciliation of part 5 brings back).
 */
export function wahaSessionConfig(webhook: { url: string; hmacKey: Secret }): WahaSessionConfig {
  return {
    client: { deviceName: WAHA_DEVICE_NAME, browserName: 'Chrome' },
    ignore: { status: true, groups: true, channels: true, broadcast: true },
    gows: {
      storage: { messages: true, chats: true, contacts: false, groups: false, labels: false },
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
