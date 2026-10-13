import type { AiTrace } from '@amin/contracts';
import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import * as z from 'zod';
import { Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { AiTraces } from './ai-trace.js';

/**
 * An id that is not a UUID is a malformed request (400), not a missing trace. Exported: ESLint's
 * `no-useless-assignment` does not see a use in the only parameter decorator of a file.
 */
export const IdSchema = z.uuid().transform((id) => id.toLowerCase());

/**
 * `GET /api/messages/:id/trace` (spec, section 9): the trace of the AI's turn behind its reply.
 * Every signed-in manager, of either role: the trace belongs to the conversation, which they all
 * read (stage 4 plan, section 6). A message no pass of the AI queued — a customer's, a manager's, a
 * note — has none: 404.
 */
@Controller('messages')
@Roles('manager', 'admin')
export class AiTraceController {
  constructor(private readonly traces: AiTraces) {}

  @Get(':id/trace')
  async trace(@Param('id', new ZodValidationPipe(IdSchema)) id: string): Promise<AiTrace> {
    const trace = await this.traces.ofReply(id);
    if (trace === undefined) throw new NotFoundException('No trace of the AI for this message');
    return trace;
  }
}
