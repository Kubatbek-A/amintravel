import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ManagersService } from '../managers/managers.service.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { LoginAttemptsService } from './login-attempts.service.js';
import { RolesGuard } from './roles.guard.js';
import { SameOriginGuard } from './same-origin.guard.js';
import { SessionGuard } from './session.guard.js';
import { SessionsService } from './sessions.service.js';

/**
 * Sign-in, sessions and the guards every route of the web role passes through, in this order:
 * requests from other sites are refused first (nothing is looked up for them), then the session
 * is checked, then the role.
 */
@Module({
  controllers: [AuthController],
  providers: [
    ManagersService,
    SessionsService,
    LoginAttemptsService,
    AuthService,
    { provide: APP_GUARD, useClass: SameOriginGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
  exports: [ManagersService, SessionsService, LoginAttemptsService],
})
export class AuthModule {}
