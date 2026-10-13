import { type AiTrace, AiTraceSchema } from '@amin/contracts';
import { apiRequest } from './client.js';

/** The trace of the AI's turn behind one of its replies; 404 when no turn queued it. */
export function getAiTrace(messageId: string, signal?: AbortSignal): Promise<AiTrace> {
  return apiRequest(`/messages/${encodeURIComponent(messageId)}/trace`, {
    schema: AiTraceSchema,
    signal,
  });
}
