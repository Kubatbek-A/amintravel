import {
  type CustomerNameRequest,
  CustomerNameRequestSchema,
  type CustomerNameResponse,
} from '@amin/contracts';
import { Body, Controller, NotFoundException, Param, Put } from '@nestjs/common';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth } from '../auth/auth.decorators.js';
import { announce } from '../db/change-notifications.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { conversations, customers } from '../db/schema.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { changeOf, recordChanges } from '../customers/customer-changes.js';
import { withoutCustomerData } from './data-error.js';

/**
 * `PUT /api/customers/:id/name` (stage 5, part 6c; the owner's decision of 2026-10-16: WhatsApp gives
 * no names of the phone's address book): the name a manager or an administrator gives a customer,
 * shown before every other — the name of the phone's book, the one the customer gave, the one of
 * WhatsApp; an empty one takes it away, and the automatic name is shown again. The conversations of
 * the customer change with it (`updated_at`), so the other open panels read them again (the trigger
 * of migration 0018); `customer.updated` (stage 8, part 8) tells the deals and the queue. A customer an administrator erased (stage 6, part 4) is given no name again: 404,
 * as for one that is not there. The log names who did it and whether the name was taken away — never the name.
 */
@Controller('customers')
export class CustomerNameController {
  constructor(
    @InjectDb() private readonly db: Db,
    @InjectPinoLogger(CustomerNameController.name) private readonly logger: PinoLogger,
  ) {}

  @Put(':id/name')
  async name(
    @Param('id', new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()))) id: string,
    @Body(new ZodValidationPipe(CustomerNameRequestSchema)) body: CustomerNameRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<CustomerNameResponse> {
    const manualName = body.name === '' ? null : body.name;
    // Two writes, not one transaction: holding the customer while waiting for a conversation is
    // the opposite of a reply of the AI and of a merge (part 9). The second only tells the panels.
    const found = await withoutCustomerData('name a customer', async () => {
      const named = await this.db.transaction(async (tx) => {
        const [before] = await tx
          .select({ manualName: customers.manualName })
          .from(customers)
          .where(and(eq(customers.id, id), isNull(customers.erasedAt)))
          .for('no key update');
        if (before === undefined) return false;
        await tx
          .update(customers)
          .set({ manualName, updatedAt: sql`now()` })
          .where(eq(customers.id, id));
        // The history of the customer (stage 10, part 46).
        await recordChanges(
          tx,
          id,
          auth.manager.id,
          changeOf('name', before.manualName, manualName),
        );
        await announce(tx, { type: 'customer.updated', customerId: id });
        return true;
      });
      if (named) {
        await this.db
          .update(conversations)
          .set({ updatedAt: sql`now()` })
          .where(eq(conversations.customerId, id));
      }
      return named;
    });
    if (!found) throw new NotFoundException('No such customer');
    this.logger.info(
      { customerId: id, managerId: auth.manager.id, cleared: manualName === null },
      'customer named',
    );
    return { manualName };
  }
}
