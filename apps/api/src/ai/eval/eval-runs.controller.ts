import {
  type EvalRun,
  EvalRunErrorCode,
  type EvalRunList,
  type EvalRunStart,
  EvalRunStartSchema,
  type EvalRunStarted,
  type EvalScenarioList,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../../auth/auth-context.js';
import { CurrentAuth, Roles } from '../../auth/auth.decorators.js';
import { ZodValidationPipe } from '../../http/zod-validation.pipe.js';
import { EvalRunBusyError, EvalRuns, EvalRunScenarioError } from './eval-runs.js';

/**
 * The check of the AI from the panel (stage 10, part 10): administrators only, like the prompts and
 * the test chat. A run is queued (202) and read back by its id until it is over; a second run while
 * one is under way — 409 EvalRunErrorCode.busy; a dialogue not in the set — 400
 * EvalRunErrorCode.unknownScenario.
 */
@Controller('eval-runs')
@Roles('admin')
export class EvalRunsController {
  constructor(private readonly runs: EvalRuns) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async start(
    @Body(new ZodValidationPipe(EvalRunStartSchema)) body: EvalRunStart,
    @CurrentAuth() auth: AuthContext,
  ): Promise<EvalRunStarted> {
    try {
      return await this.runs.start(auth.manager.id, body);
    } catch (error) {
      if (error instanceof EvalRunBusyError) {
        throw new HttpException(error.message, HttpStatus.CONFLICT, {
          errorCode: EvalRunErrorCode.busy,
        });
      }
      if (error instanceof EvalRunScenarioError) {
        throw new HttpException(error.message, HttpStatus.BAD_REQUEST, {
          errorCode: EvalRunErrorCode.unknownScenario,
        });
      }
      throw error;
    }
  }

  @Get()
  list(): Promise<EvalRunList> {
    return this.runs.list();
  }

  @Get('scenarios')
  scenarios(): EvalScenarioList {
    return this.runs.scenarios();
  }

  @Get(':id')
  async get(@Param('id', new ZodValidationPipe(z.uuid())) id: string): Promise<EvalRun> {
    const found = await this.runs.get(id);
    if (found === undefined) throw new NotFoundException('No such run of the check');
    return found;
  }
}
