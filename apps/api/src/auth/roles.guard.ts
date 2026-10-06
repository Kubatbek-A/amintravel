import type { ManagerRole } from '@amin/contracts';
import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { REQUIRED_ROLES } from './auth.decorators.js';

/** Enforces `@Roles(...)`. Runs after SessionGuard, so the caller is known. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<ManagerRole[] | undefined>(REQUIRED_ROLES, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (required === undefined || required.length === 0) return true;
    const { auth } = context.switchToHttp().getRequest<FastifyRequest>();
    if (auth === undefined || !required.includes(auth.manager.role)) {
      throw new ForbiddenException('This action needs another role');
    }
    return true;
  }
}
