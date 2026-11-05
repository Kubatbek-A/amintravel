import type { Provider } from '@nestjs/common';
import { type AppConfig, instagramConfigOf } from '../../config/config.js';
import { APP_CONFIG } from '../../config/config.module.js';
import { InstagramClient } from './instagram-client.js';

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
