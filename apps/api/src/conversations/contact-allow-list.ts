import { Injectable } from '@nestjs/common';
import type { Channel, IdentityKind } from '../db/schema.js';
import { SettingsService } from '../settings/settings.service.js';

/** How a channel names a contact: `{ kind: 'phone', externalId: '996555123456' }`. */
export interface ContactIdentity {
  kind: IdentityKind;
  externalId: string;
}

/**
 * Which contacts the platform deals with at all (stage 3 plan, section 3: the owner's own WhatsApp
 * number is connected for testing). WhatsApp: a contact one of whose identities is a number of the
 * setting `whatsapp.allowedNumbers`; a LID alone is not enough — the channel resolves the LIDs of
 * the listed numbers itself (part 3) and names both. An empty list admits nobody.
 *
 * The list is read through SettingsService, so a change applies within a minute or two (its
 * cache); a database that cannot be read leaves the list read before, and before any read the
 * default — the empty list — is in force: the check fails closed.
 */
@Injectable()
export class ContactAllowList {
  constructor(private readonly settings: SettingsService) {}

  /** True when the channel may store, queue and answer anything of this contact. */
  async admits(channel: Channel, identities: readonly ContactIdentity[]): Promise<boolean> {
    switch (channel) {
      case 'whatsapp': {
        const allowed = await this.settings.get('whatsapp.allowedNumbers');
        return identities.some(
          (identity) => identity.kind === 'phone' && allowed.includes(identity.externalId),
        );
      }
    }
  }
}
