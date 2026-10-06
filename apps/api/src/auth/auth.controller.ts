import type { CurrentManager } from '@amin/contracts';
import { Controller, Get } from '@nestjs/common';
import type { AuthContext } from './auth-context.js';
import { AllowPasswordChangeRequired, CurrentAuth } from './auth.decorators.js';
import { toCurrentManager } from './current-manager.js';

@Controller('auth')
export class AuthController {
  /** Who am I: the admin panel calls it on load to restore the signed-in state. */
  @Get('me')
  @AllowPasswordChangeRequired()
  me(@CurrentAuth() auth: AuthContext): CurrentManager {
    return toCurrentManager(auth.manager);
  }
}
