import type { Manager, ManagerSession } from '../db/schema.js';

/** Who is calling: set on the request by SessionGuard, read through `@CurrentAuth()`. */
export interface AuthContext {
  manager: Manager;
  session: ManagerSession;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AuthContext;
  }
}
