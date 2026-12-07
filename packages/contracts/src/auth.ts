import * as z from 'zod';

/** Roles a manager account can have. The database enforces the same list (`managers_role_check`). */
export const ManagerRoleSchema = z.enum(['manager', 'admin']);
export type ManagerRole = z.infer<typeof ManagerRoleSchema>;

/**
 * The name to sign in with (stage 10, part 56 — the owner, 2026-12-07: «для логина и создания
 * менеджера или админа не нужна почта. Давай только уникальный username»): Latin letters, digits,
 * `.`, `-`, `_`; USERNAME_MIN_LENGTH to USERNAME_MAX_LENGTH characters; a letter or a digit first.
 * Stored in lower case (the database checks the same rule, `managers_username_check`).
 */
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 30;
export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;
/** What a sign-in accepts as a username before it is looked up; longer input is not a username. */
export const LOGIN_USERNAME_MAX_LENGTH = 254;
/**
 * Length is the only password rule (NIST SP 800-63B: no composition rules, no periodic
 * change). The cap bounds the work of hashing: scrypt on a megabyte of input is a cheap
 * way to keep a CPU busy. The minimum is 6 — решение владельца 2026-11-23 («слишком длинные
 * пароли нужны для менеджеров. давай минимум 6»); the passwords set before stay as they are, the
 * rule holds at the next change. Against guessing the limit of the attempts holds
 * (LoginAttemptsService: 5 failures a username, 20 an IP, in 15 minutes).
 */
export const PASSWORD_MIN_LENGTH = 6;
export const PASSWORD_MAX_LENGTH = 128;

/** A username as an account is given one: trimmed and lower-cased, then held to the rule. */
export const UsernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(USERNAME_MIN_LENGTH)
  .max(USERNAME_MAX_LENGTH)
  .regex(USERNAME_PATTERN);
/**
 * A username as typed at sign-in: trimmed and lower-cased, any case and spaces at the ends accepted.
 * Not held to the rule: a name that cannot exist gets the same «wrong username or password» as a
 * wrong password, not a different answer.
 */
const LoginUsernameSchema = z.string().trim().toLowerCase().min(1).max(LOGIN_USERNAME_MAX_LENGTH);
/** A password as typed: never trimmed, so a password with spaces at the ends stays valid. */
const TypedPasswordSchema = z.string().min(1).max(PASSWORD_MAX_LENGTH);
const NewPasswordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);

/** Body of `POST /api/auth/login`. */
export const LoginRequestSchema = z.object({
  username: LoginUsernameSchema,
  password: TypedPasswordSchema,
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

/** Body of `POST /api/auth/password`. */
export const ChangePasswordRequestSchema = z.object({
  currentPassword: TypedPasswordSchema,
  newPassword: NewPasswordSchema,
});
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;

/** The signed-in manager as `GET /api/auth/me` and a successful login return them. */
export const CurrentManagerSchema = z.object({
  id: z.uuid(),
  username: z.string(),
  name: z.string(),
  role: ManagerRoleSchema,
  /** True until the manager replaces the password an administrator issued. */
  mustChangePassword: z.boolean(),
});
export type CurrentManager = z.infer<typeof CurrentManagerSchema>;

/** Response of `POST /api/auth/login`. The session itself travels in an HttpOnly cookie. */
export const LoginResponseSchema = z.object({
  manager: CurrentManagerSchema,
});
export type LoginResponse = z.infer<typeof LoginResponseSchema>;

/** `code` values of ApiError the authentication routes answer with. The admin panel translates by code. */
export const AuthErrorCode = {
  /** Unknown username, wrong password or a deactivated account: the same answer for all three. */
  invalidCredentials: 'INVALID_CREDENTIALS',
  /** Too many failed logins for this username or from this address; `Retry-After` says when to try again. */
  tooManyAttempts: 'TOO_MANY_ATTEMPTS',
  /** The session is valid, but the issued password must be replaced before anything else. */
  passwordChangeRequired: 'PASSWORD_CHANGE_REQUIRED',
  /** `POST /api/auth/password` with a wrong current password. */
  invalidCurrentPassword: 'INVALID_CURRENT_PASSWORD',
  /** `POST /api/auth/password` whose new password is the current one. */
  passwordUnchanged: 'PASSWORD_UNCHANGED',
  /** A state-changing request whose `Origin` is another site. */
  crossSiteRequest: 'CROSS_SITE_REQUEST',
} as const;
