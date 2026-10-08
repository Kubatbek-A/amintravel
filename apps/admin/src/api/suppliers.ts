import {
  type SupplierListResponse,
  SupplierListResponseSchema,
  type SyncSupplierResponse,
  SyncSupplierResponseSchema,
  type UpdateSupplierRequest,
  type UpdateSupplierResponse,
  UpdateSupplierResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

export function listSuppliers(signal?: AbortSignal): Promise<SupplierListResponse> {
  return apiRequest('/suppliers', { schema: SupplierListResponseSchema, signal });
}

export function updateSupplier(
  id: string,
  body: UpdateSupplierRequest,
): Promise<UpdateSupplierResponse> {
  return apiRequest(`/suppliers/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
    schema: UpdateSupplierResponseSchema,
  });
}

/** Asks for a sync of the supplier's catalog; `queued` false: one was already in the queue. */
export function syncSupplier(id: string): Promise<SyncSupplierResponse> {
  return apiRequest(`/suppliers/${encodeURIComponent(id)}/sync`, {
    method: 'POST',
    schema: SyncSupplierResponseSchema,
  });
}
