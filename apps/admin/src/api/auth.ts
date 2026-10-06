import {
  type ChangePasswordRequest,
  type CurrentManager,
  CurrentManagerSchema,
  type LoginRequest,
  type LoginResponse,
  LoginResponseSchema,
} from '@amin/contracts';
import { apiRequest, isApiRequestError } from './client.js';

export function login(body: LoginRequest): Promise<LoginResponse> {
  return apiRequest('/auth/login', { method: 'POST', body, schema: LoginResponseSchema });
}

export function logout(): Promise<undefined> {
  return apiRequest('/auth/logout', { method: 'POST' });
}

export function changePassword(body: ChangePasswordRequest): Promise<undefined> {
  return apiRequest('/auth/password', { method: 'POST', body });
}

/** The signed-in manager, or null when there is no valid session (401). */
export async function fetchCurrentManager(signal?: AbortSignal): Promise<CurrentManager | null> {
  try {
    return await apiRequest('/auth/me', { schema: CurrentManagerSchema, signal });
  } catch (error) {
    if (isApiRequestError(error) && error.status === 401) return null;
    throw error;
  }
}
