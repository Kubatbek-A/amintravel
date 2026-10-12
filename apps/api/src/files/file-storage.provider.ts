import type { Provider } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { FILE_STORAGE, type FileStorage } from './file-storage.js';
import { LocalFileStorage } from './local-file-storage.js';

/**
 * The file storage of the web role: the directory of `MEDIA_DIR` (the same volume the worker
 * writes to), or none. The web role only reads it: the files of messages for the «Диалоги» section.
 */
export const fileStorageProvider: Provider = {
  provide: FILE_STORAGE,
  inject: [APP_CONFIG],
  useFactory: (config: AppConfig): FileStorage | null =>
    config.MEDIA_DIR === undefined ? null : new LocalFileStorage(config.MEDIA_DIR),
};
