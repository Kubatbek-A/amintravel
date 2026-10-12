import { describe, expect, it } from 'vitest';
import { AiTurnModule } from '../src/ai/ai-turn.module.js';
import { AiTurn } from '../src/ai/ai-turn.js';
import { MODEL_CLIENT, NoKeyModelClient } from '../src/ai/model-client.js';
import { OpenAiModelClient } from '../src/ai/openai-model-client.js';
import { createTestApp } from './support/create-test-app.js';
import { createWorkerTestModule } from './support/worker-test-module.js';

/** Made up: no request is made here. */
const KEY = 'sk-proj-TESTONLY-ai-turn-module-0123456789';

/** Who gets the model: the worker alone, built from the configuration's key and nothing else. */
describe('the client of the model', () => {
  it('is OpenAI with the key of the configuration, in the worker', async () => {
    const moduleRef = await createWorkerTestModule({
      imports: [AiTurnModule.forRoot()],
      env: { OPENAI_API_KEY: KEY },
    });
    try {
      expect(moduleRef.get(MODEL_CLIENT)).toBeInstanceOf(OpenAiModelClient);
      expect(moduleRef.get(AiTurn)).toBeInstanceOf(AiTurn);
    } finally {
      await moduleRef.close();
    }
  });

  it('fails every request with no_key when the server has no key', async () => {
    const moduleRef = await createWorkerTestModule({ imports: [AiTurnModule.forRoot()] });
    try {
      const client = moduleRef.get<NoKeyModelClient>(MODEL_CLIENT);
      expect(client).toBeInstanceOf(NoKeyModelClient);
      await expect(client.respond()).rejects.toMatchObject({ code: 'no_key' });
    } finally {
      await moduleRef.close();
    }
  });

  it('is not in the web role, even with a key', async () => {
    const app = await createTestApp({ env: { OPENAI_API_KEY: KEY } });
    try {
      expect(() => app.get<unknown>(MODEL_CLIENT)).toThrow();
      expect(() => app.get(AiTurn)).toThrow();
    } finally {
      await app.close();
    }
  });
});
