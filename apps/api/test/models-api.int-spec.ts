import { AI_MODEL_IDS, AiModelListResponseSchema, ApiErrorSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signIn } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

describe('GET /api/models', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  const list = (cookie?: string) =>
    app.inject({
      method: 'GET',
      url: '/api/models',
      headers: cookie === undefined ? {} : { cookie },
    });

  it('needs a session', async () => {
    expect((await list()).statusCode).toBe(401);
  });

  it('is refused to a manager without the admin role', async () => {
    const manager = await signIn(app, { role: 'manager' });

    const res = await list(manager.cookie);

    expect(res.statusCode).toBe(403);
    expect(ApiErrorSchema.parse(res.json()).code).toBe('FORBIDDEN');
  });

  it('lists the models of the code with their prices, the default first', async () => {
    const admin = await signIn(app, { role: 'admin' });

    const res = await list(admin.cookie);

    expect(res.statusCode).toBe(200);
    const body = AiModelListResponseSchema.parse(res.json());
    expect(body.defaultModel).toBe('gpt-6-luna');
    expect(body.models.map((model) => model.id)).toEqual(AI_MODEL_IDS);
    expect(body.models[0]).toMatchObject({
      name: 'GPT-6 Luna',
      prices: { input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5 },
      defaultEffort: 'medium',
    });
    // gpt-6.1-terra takes `none`; the Sols and Astra do not (stage 10, part 48).
    expect(body.models.map((model) => model.efforts.includes('none'))).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(body.models.find((model) => model.id === 'gpt-6.2-sol')).toMatchObject({
      prices: { input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10 },
      longContextPrices: { input: 4, cachedInput: 0.2, cacheWrite: 5, output: 15 },
      defaultEffort: 'medium',
    });
  });
});
