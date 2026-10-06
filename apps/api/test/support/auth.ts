import { randomBytes } from 'node:crypto';
import type { ManagerRole } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { SESSION_COOKIE } from '../../src/auth/session-cookie.js';
import { SessionsService } from '../../src/auth/sessions.service.js';
import type { Db } from '../../src/db/client.js';
import { DATABASE } from '../../src/db/database.module.js';
import { type Manager, type ManagerSession, managers } from '../../src/db/schema.js';
import { ManagersService } from '../../src/managers/managers.service.js';

export interface TestManagerOptions {
  role?: ManagerRole;
  /** Defaults to false: a manager who has already chosen a password. */
  mustChangePassword?: boolean;
  active?: boolean;
  password?: string;
  email?: string;
}

export interface SignedInManager {
  manager: Manager;
  session: ManagerSession;
  /** The session token in clear, as the cookie carries it. */
  token: string;
  /** Value of the `cookie` request header that presents this session. */
  cookie: string;
  password: string;
}

/** Every test file gets its own addresses: the files share one database per run. */
const runId = randomBytes(3).toString('hex');
let counter = 0;

/** The password every test manager gets unless the test chooses one. */
export const TEST_PASSWORD = 'correct horse battery';

/** Creates a manager through the real service, with the flags a test asks for. */
export async function createTestManager(
  app: NestFastifyApplication,
  options: TestManagerOptions = {},
): Promise<{ manager: Manager; password: string }> {
  const password = options.password ?? TEST_PASSWORD;
  const created = await app.get(ManagersService).create({
    email: options.email ?? `manager-${runId}-${(counter += 1)}@example.com`,
    name: `Manager ${counter}`,
    password,
    role: options.role ?? 'manager',
  });
  const [manager] = await app
    .get<Db>(DATABASE)
    .update(managers)
    .set({
      mustChangePassword: options.mustChangePassword ?? false,
      active: options.active ?? true,
    })
    .where(eq(managers.id, created.id))
    .returning();
  return { manager: manager!, password };
}

/** A manager with an open session: pass `cookie` as the `cookie` header of a request. */
export async function signIn(
  app: NestFastifyApplication,
  options: TestManagerOptions = {},
): Promise<SignedInManager> {
  const { manager, password } = await createTestManager(app, options);
  const { token, session } = await app.get(SessionsService).create(manager.id, {});
  return { manager, session, token, cookie: `${SESSION_COOKIE}=${token}`, password };
}
