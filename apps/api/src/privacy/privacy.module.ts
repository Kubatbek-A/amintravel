import { Module } from '@nestjs/common';
import { PrivacyController } from './privacy.controller.js';

/** The page of the privacy policy, in the web role (stage 6, part 4); the settings are global. */
@Module({ controllers: [PrivacyController] })
export class PrivacyModule {}
