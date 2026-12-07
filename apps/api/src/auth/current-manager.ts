import type { CurrentManager } from '@amin/contracts';
import type { Manager } from '../db/schema.js';

/** The fields of a manager the API shows to the manager themselves. Never the password hash. */
export function toCurrentManager(manager: Manager): CurrentManager {
  return {
    id: manager.id,
    username: manager.username,
    name: manager.name,
    role: manager.role,
    mustChangePassword: manager.mustChangePassword,
  };
}
