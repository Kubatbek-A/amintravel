import type { HealthResponse } from '@amin/contracts';
import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  /** Liveness: the process is up and serving HTTP. Checks no dependency. */
  @Get()
  check(): HealthResponse {
    return { status: 'ok' };
  }
}
