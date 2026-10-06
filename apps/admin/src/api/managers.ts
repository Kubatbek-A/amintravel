import {
  type CreateManagerRequest,
  type CreateManagerResponse,
  CreateManagerResponseSchema,
  type ManagerListResponse,
  ManagerListResponseSchema,
  type ResetPasswordResponse,
  ResetPasswordResponseSchema,
  type UpdateManagerRequest,
  type UpdateManagerResponse,
  UpdateManagerResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

export function listManagers(signal?: AbortSignal): Promise<ManagerListResponse> {
  return apiRequest('/managers', { schema: ManagerListResponseSchema, signal });
}

export function createManager(body: CreateManagerRequest): Promise<CreateManagerResponse> {
  return apiRequest('/managers', { method: 'POST', body, schema: CreateManagerResponseSchema });
}

export function updateManager(
  id: string,
  body: UpdateManagerRequest,
): Promise<UpdateManagerResponse> {
  return apiRequest(`/managers/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
    schema: UpdateManagerResponseSchema,
  });
}

export function resetManagerPassword(id: string): Promise<ResetPasswordResponse> {
  return apiRequest(`/managers/${encodeURIComponent(id)}/password-reset`, {
    method: 'POST',
    schema: ResetPasswordResponseSchema,
  });
}
