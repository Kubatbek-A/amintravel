import { HealthResponseSchema, ReadinessResponseSchema } from '@amin/contracts';
import { Controller, Get, Injectable, Req, Res } from '@nestjs/common';
import { Public } from '../src/auth/auth.decorators.js';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { REQUEST_TIMEOUT_MS } from '../src/http/create-http-app.js';
import { createTestApp } from './support/create-test-app.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

@Injectable()
class GreetingService {
  greet(): string {
    return 'hello';
  }
}

/** Test-only routes: what the server believes about the caller, and a class-typed injection. */
@Controller('probe')
@Public()
class ProbeController {
  // Injected by class type only (no @Inject token): proves decorator metadata is emitted.
  constructor(private readonly greetings: GreetingService) {}

  @Get('ip')
  ip(@Req() request: FastifyRequest): { ip: string } {
    return { ip: request.ip };
  }

  @Get('greeting')
  greeting(): { greeting: string } {
    return { greeting: this.greetings.greet() };
  }

  @Get('cacheable')
  cacheable(@Res({ passthrough: true }) reply: FastifyReply): { ok: true } {
    reply.header('cache-control', 'public, max-age=60');
    return { ok: true };
  }
}

describe('web application', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp({ controllers: [ProbeController], providers: [GreetingService] });
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /api/health', () => {
    it('answers 200 with {status:"ok"} as JSON', async () => {
      const res = await app.inject({ method: 'GET', url: '/api/health' });

      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toContain('application/json');
      expect(HealthResponseSchema.parse(res.json())).toEqual({ status: 'ok' });
    });

    it('sends security headers', async () => {
      const res = await app.inject({ method: 'GET', url: '/api/health' });

      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
      expect(res.headers['content-security-policy']).toContain("default-src 'self'");
      expect(res.headers['x-powered-by']).toBeUndefined();
    });

    it('does not allow other origins to read the API (no CORS headers)', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/health',
        headers: { origin: 'https://other-site.example' },
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('forbids caching of API responses', async () => {
      const res = await app.inject({ method: 'GET', url: '/api/health' });

      expect(res.headers['cache-control']).toBe('no-store');
    });

    it('forbids caching when the prefix is percent-encoded', async () => {
      const res = await app.inject({ method: 'GET', url: '/%61pi/health' });

      expect(res.statusCode).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
    });
  });

  it('lets a route choose its own caching', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/probe/cacheable' });

    expect(res.headers['cache-control']).toBe('public, max-age=60');
  });

  it('leaves caching of paths outside /api alone', async () => {
    const res = await app.inject({ method: 'GET', url: '/favicon.ico' });

    expect(res.statusCode).toBe(404);
    expect(res.headers['cache-control']).toBeUndefined();
  });

  it('limits how long a client may take to send one whole request', () => {
    const server = app.getHttpServer();

    expect(REQUEST_TIMEOUT_MS).toBe(60_000);
    expect(server.requestTimeout).toBe(REQUEST_TIMEOUT_MS);
    // A larger headers limit would become the limit of the whole request.
    expect(server.headersTimeout).toBe(REQUEST_TIMEOUT_MS);
  });

  describe('GET /api/health/ready', () => {
    it('answers 200 with every check ok while the database is reachable', async () => {
      const res = await app.inject({ method: 'GET', url: '/api/health/ready' });

      expect(res.statusCode).toBe(200);
      expect(ReadinessResponseSchema.parse(res.json())).toEqual({ status: 'ok', database: 'ok' });
    });
  });

  describe('request id', () => {
    it('generates a UUID when the caller sends none', async () => {
      const res = await app.inject({ method: 'GET', url: '/api/health' });

      expect(res.headers['x-request-id']).toMatch(UUID);
    });

    it('keeps a well-formed id sent by the caller', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/health',
        headers: { 'x-request-id': 'trace-123_ABC' },
      });

      expect(res.headers['x-request-id']).toBe('trace-123_ABC');
    });

    it.each(['has space', 'semi;colon', 'a'.repeat(129)])(
      'replaces a malformed id (%s) with a UUID',
      async (incoming) => {
        const res = await app.inject({
          method: 'GET',
          url: '/api/health',
          headers: { 'x-request-id': incoming },
        });

        expect(res.headers['x-request-id']).toMatch(UUID);
      },
    );
  });

  describe('client address behind a proxy', () => {
    it('trusts X-Forwarded-For from a peer on a private network', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/probe/ip',
        remoteAddress: '172.18.0.5',
        headers: { 'x-forwarded-for': '203.0.113.7' },
      });

      expect(res.json()).toEqual({ ip: '203.0.113.7' });
    });

    it('ignores X-Forwarded-For from a peer on a public address', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/probe/ip',
        remoteAddress: '198.51.100.20',
        headers: { 'x-forwarded-for': '203.0.113.7' },
      });

      expect(res.json()).toEqual({ ip: '198.51.100.20' });
    });
  });

  it('injects providers by class type (decorator metadata is emitted)', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/probe/greeting' });

    expect(res.json()).toEqual({ greeting: 'hello' });
  });
});
