import { type DealNoteView, type NoteUpdate, NoteUpdateSchema } from '@amin/contracts';
import { Body, Controller, Delete, HttpCode, HttpStatus, Param, Patch } from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { dealRefusal } from './deal-refusals.js';
import { DealsStore } from './deals-store.js';

/** An id that is not a UUID is a malformed request (400). Exported: see `deals.controller.ts`. */
export const noteIdPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

/**
 * `DELETE /notes/:id` (stage 8, part 4) and `PATCH /notes/:id` (stage 10, part 46): its author or an
 * administrator deletes a note or gives it a new text.
 */
@Controller('notes')
@Roles('manager', 'admin')
export class DealNotesController {
  constructor(private readonly store: DealsStore) {}

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('id', noteIdPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<void> {
    const outcome = await this.store.removeNote(id, auth.manager);
    if (outcome === 'missing') throw dealRefusal('note_missing');
    if (outcome === 'forbidden') throw dealRefusal('note_forbidden');
  }

  @Patch(':id')
  async edit(
    @Param('id', noteIdPipe) id: string,
    @Body(new ZodValidationPipe(NoteUpdateSchema)) body: NoteUpdate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DealNoteView> {
    const outcome = await this.store.editNote(id, auth.manager, body.text);
    if (outcome === 'missing') throw dealRefusal('note_missing');
    if (outcome === 'forbidden') throw dealRefusal('note_forbidden');
    if (outcome === 'customer_erased') throw dealRefusal('customer_erased');
    return outcome;
  }
}
