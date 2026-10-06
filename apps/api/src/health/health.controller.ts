import type { HealthResponse, ReadinessResponse } from '@amin/contracts';
import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Public } from '../auth/auth.decorators.js';
import { ReadinessService } from './readiness.service.js';

/** Both checks are public: the container runtime and the proxy call them without a session. */
@Controller('health')
@Public()
export class HealthController {
  constructor(private readonly readiness: ReadinessService) {}

  /** Liveness: the process is up and serving HTTP. Checks no dependency. */
  @Get()
  check(): HealthResponse {
    return { status: 'ok' };
  }

  /**
   * Readiness: the process can serve requests. Answers 503 with the same body shape when it
   * cannot — by status code, not by exception, so an outage is not logged as an error per probe.
   */
  @Get('ready')
  async ready(@Res({ passthrough: true }) reply: FastifyReply): Promise<ReadinessResponse> {
    const result = await this.readiness.check();
    if (result.status !== 'ok') reply.status(HttpStatus.SERVICE_UNAVAILABLE);
    return result;
  }
}
