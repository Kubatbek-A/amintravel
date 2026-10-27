import {
  type TestChatRequestInput,
  type TestChatStarted,
  TestChatStartedSchema,
  type TestChatTurn,
  TestChatTurnSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/*
 * The test chat of the «AI» section (stage 6, part 5b): administrators only. Loaded with its tab,
 * not with the frame.
 */

/** Queues a turn over the whole history of the test (202); 409 TestChatErrorCode.busy while one runs. */
export function startTestTurn(request: TestChatRequestInput): Promise<TestChatStarted> {
  return apiRequest('/test-chat/turns', {
    method: 'POST',
    body: request,
    schema: TestChatStartedSchema,
  });
}

/** The turn as it stands: asked again until it is `done` or `failed`. */
export function getTestTurn(id: string, signal?: AbortSignal): Promise<TestChatTurn> {
  return apiRequest(`/test-chat/turns/${encodeURIComponent(id)}`, {
    schema: TestChatTurnSchema,
    signal,
  });
}
