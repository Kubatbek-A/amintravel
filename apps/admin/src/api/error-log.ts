import {
  type AiFailuresResponse,
  AiFailuresResponseSchema,
  type DeadLetterJobsResponse,
  DeadLetterJobsResponseSchema,
  type DeleteDeadLetterJobResponse,
  DeleteDeadLetterJobResponseSchema,
  type DeliveryFailuresResponse,
  DeliveryFailuresResponseSchema,
  type ErrorLogSummary,
  ErrorLogSummarySchema,
  type LoggedSupplierErrorCode,
  type RedriveResponse,
  RedriveResponseSchema,
  type SupplierErrorsResponse,
  SupplierErrorsResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

export interface SupplierErrorsFilter {
  supplierId?: string;
  code?: LoggedSupplierErrorCode;
}

export interface DeadLetterJobsFilter {
  source?: string;
}

/** `?a=1&b=2` of the values that are set; empty when none is. */
function queryString(values: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined) params.set(name, value);
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

export function getErrorLogSummary(signal?: AbortSignal): Promise<ErrorLogSummary> {
  return apiRequest('/errors/summary', { schema: ErrorLogSummarySchema, signal });
}

/** A page of the failed requests, newest first; `before`: the `nextBefore` of the previous page. */
export function listSupplierErrors(
  filter: SupplierErrorsFilter,
  before: string | undefined,
  signal?: AbortSignal,
): Promise<SupplierErrorsResponse> {
  return apiRequest(`/errors/suppliers${queryString({ ...filter, before })}`, {
    schema: SupplierErrorsResponseSchema,
    signal,
  });
}

/** A page of the jobs that failed for good, newest first. */
export function listDeadLetterJobs(
  filter: DeadLetterJobsFilter,
  before: string | undefined,
  signal?: AbortSignal,
): Promise<DeadLetterJobsResponse> {
  return apiRequest(`/errors/jobs${queryString({ ...filter, before })}`, {
    schema: DeadLetterJobsResponseSchema,
    signal,
  });
}

/** A page of the messages that did not go out, newest first. */
export function listDeliveryFailures(
  before: string | undefined,
  signal?: AbortSignal,
): Promise<DeliveryFailuresResponse> {
  return apiRequest(`/errors/deliveries${queryString({ before })}`, {
    schema: DeliveryFailuresResponseSchema,
    signal,
  });
}

/** A page of the failures of the AI, newest first. */
export function listAiFailures(
  before: string | undefined,
  signal?: AbortSignal,
): Promise<AiFailuresResponse> {
  return apiRequest(`/errors/ai${queryString({ before })}`, {
    schema: AiFailuresResponseSchema,
    signal,
  });
}

export function redriveJob(id: string): Promise<RedriveResponse> {
  return apiRequest(`/errors/jobs/${encodeURIComponent(id)}/redrive`, {
    method: 'POST',
    schema: RedriveResponseSchema,
  });
}

export function deleteJob(id: string): Promise<DeleteDeadLetterJobResponse> {
  return apiRequest(`/errors/jobs/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    schema: DeleteDeadLetterJobResponseSchema,
  });
}
