import { parseArgs } from 'node:util';
import { ManagerNameSchema, UsernameSchema } from '@amin/contracts';
import * as z from 'zod';
import { generatePassword } from '../auth/password.js';
import type { Db } from '../db/client.js';
import type { Manager } from '../db/schema.js';
import { ManagersService } from './managers.service.js';

export const CREATE_ADMIN_USAGE = 'usage: create-admin --username <username> --name <name>';

const CreateAdminInputSchema = z.object({
  username: UsernameSchema,
  name: ManagerNameSchema,
});
export type CreateAdminInput = z.infer<typeof CreateAdminInputSchema>;

export type ParsedArgs = { ok: true; input: CreateAdminInput } | { ok: false; message: string };

/** `--username <username> --name <name>`, validated the way the API validates them. */
export function parseCreateAdminArgs(argv: string[]): ParsedArgs {
  let values: { username?: string; name?: string };
  try {
    ({ values } = parseArgs({
      args: argv,
      options: { username: { type: 'string' }, name: { type: 'string' } },
      strict: true,
      allowPositionals: false,
    }));
  } catch (error) {
    return { ok: false, message: `${(error as Error).message}\n${CREATE_ADMIN_USAGE}` };
  }
  const result = CreateAdminInputSchema.safeParse(values);
  if (!result.success) {
    return { ok: false, message: `${z.prettifyError(result.error)}\n${CREATE_ADMIN_USAGE}` };
  }
  return { ok: true, input: result.data };
}

/**
 * The first administrator cannot be created from the admin panel (nobody can sign in yet), so
 * a command does it. The password is generated, shown once by the command and never stored in
 * clear; the administrator replaces it at first login.
 */
export async function createAdmin(
  db: Db,
  input: CreateAdminInput,
): Promise<{ manager: Manager; password: string }> {
  const password = generatePassword();
  const manager = await new ManagersService(db).create({ ...input, password, role: 'admin' });
  return { manager, password };
}
