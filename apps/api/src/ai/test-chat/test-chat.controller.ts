import {
  type TestChatRequest,
  TestChatRequestSchema,
  type TestChatStarted,
  type TestChatTurn,
  TestChatErrorCode,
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
import { TestChatBusyError, TestChatTurns } from './test-chat-turns.js';

/**
 * The test chat of the «AI» section (stage 6, part 5b): administrators only, like the prompts and
 * the costs. A turn is queued (202) and read back by its id until it is over; a second turn while
 * one is under way — 409 TestChatErrorCode.busy.
 */
@Controller('test-chat')
@Roles('admin')
export class TestChatController {
  constructor(private readonly turns: TestChatTurns) {}

  @Post('turns')
  @HttpCode(HttpStatus.ACCEPTED)
  async start(
    @Body(new ZodValidationPipe(TestChatRequestSchema)) body: TestChatRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<TestChatStarted> {
    try {
      return await this.turns.start(auth.manager.id, body);
    } catch (error) {
      if (error instanceof TestChatBusyError) {
        throw new HttpException(error.message, HttpStatus.CONFLICT, {
          errorCode: TestChatErrorCode.busy,
        });
      }
      throw error;
    }
  }

  @Get('turns/:id')
  async get(
    @Param('id', new ZodValidationPipe(z.uuid())) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<TestChatTurn> {
    const found = await this.turns.get(auth.manager.id, id);
    if (found === undefined) throw new NotFoundException('No such turn of the test chat');
    return found;
  }
}
