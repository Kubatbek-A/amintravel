import { AI_MODELS, type AiModelListResponse, DEFAULT_AI_MODEL } from '@amin/contracts';
import { Controller, Get } from '@nestjs/common';
import { Roles } from '../auth/auth.decorators.js';

/**
 * `GET /api/models`: the models the AI may use, with their prices (spec, section 9: the «AI»
 * section, administrators only). The list is code (`AI_MODELS`); nothing is read from OpenAI.
 */
@Controller('models')
@Roles('admin')
export class ModelsController {
  @Get()
  list(): AiModelListResponse {
    return {
      models: AI_MODELS.map((model) => ({ ...model, efforts: [...model.efforts] })),
      defaultModel: DEFAULT_AI_MODEL,
    };
  }
}
