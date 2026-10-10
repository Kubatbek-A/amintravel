import type { Provider } from '@nestjs/common';
import type { AppConfig } from '../../config/config.js';
import { APP_CONFIG } from '../../config/config.module.js';
import { WahaClient } from './waha-client.js';

/** The client of WAHA's API, or null while WAHA is not configured (WAHA_URL, WAHA_API_KEY). */
export const WAHA_CLIENT = Symbol('WAHA_CLIENT');

export const wahaClientProvider: Provider = {
  provide: WAHA_CLIENT,
  inject: [APP_CONFIG],
  useFactory: (config: AppConfig): WahaClient | null =>
    config.WAHA_URL === undefined || config.WAHA_API_KEY === undefined
      ? null
      : new WahaClient({ baseUrl: config.WAHA_URL, apiKey: config.WAHA_API_KEY }),
};
