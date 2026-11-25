import type { Provider } from '@nestjs/common';
import { type AppConfig, instagramConfigOf, zernioConfigOf } from '../../config/config.js';
import { APP_CONFIG } from '../../config/config.module.js';
import { InstagramAccountStore } from './instagram-account.js';
import { InstagramClient } from './instagram-client.js';
import { ZernioClient } from './zernio-client.js';

/** The client of the Graph API, or null while Instagram is not connected (INSTAGRAM_*). */
export const INSTAGRAM_CLIENT = Symbol('INSTAGRAM_CLIENT');

export const instagramClientProvider: Provider = {
  provide: INSTAGRAM_CLIENT,
  inject: [APP_CONFIG],
  useFactory: (config: AppConfig): InstagramClient | null => {
    const instagram = instagramConfigOf(config);
    return instagram === undefined
      ? null
      : new InstagramClient({
          graphUrl: instagram.graphUrl,
          accessToken: instagram.accessToken,
          accountId: instagram.accountId,
        });
  },
};

/** The client of the Zernio API, or null while Instagram does not go through it (ZERNIO_*). */
export const ZERNIO_CLIENT = Symbol('ZERNIO_CLIENT');

export const zernioClientProvider: Provider = {
  provide: ZERNIO_CLIENT,
  inject: [APP_CONFIG, InstagramAccountStore],
  useFactory: (config: AppConfig, accounts: InstagramAccountStore): ZernioClient | null => {
    const zernio = zernioConfigOf(config);
    // The sender of every message: the account of the database, read for each (stage 10, part 29).
    return zernio === undefined
      ? null
      : new ZernioClient({ apiKey: zernio.apiKey, accountId: () => accounts.accountId() });
  },
};
