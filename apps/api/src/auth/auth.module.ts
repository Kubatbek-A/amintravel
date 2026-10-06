import { Module } from '@nestjs/common';
import { ManagersService } from '../managers/managers.service.js';
import { LoginAttemptsService } from './login-attempts.service.js';
import { SessionsService } from './sessions.service.js';

/** Sign-in, sessions and the guards that check them (the guards and routes arrive in later tasks). */
@Module({
  providers: [ManagersService, SessionsService, LoginAttemptsService],
  exports: [ManagersService, SessionsService, LoginAttemptsService],
})
export class AuthModule {}
