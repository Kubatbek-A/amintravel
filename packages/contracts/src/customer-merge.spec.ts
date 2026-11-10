import { describe, expect, it } from 'vitest';
import {
  CUSTOMER_MERGE_REFUSALS,
  CUSTOMER_MERGE_WORD,
  CustomerMergeCandidatesQuerySchema,
  CustomerMergeErrorCode,
  CustomerMergePreviewQuerySchema,
  CustomerMergeRequestSchema,
} from './customer-merge.js';

const ID = '01923D4E-0000-7000-8000-000000000000';

describe('the merge of two customers', () => {
  it('takes the word in any case, with spaces around it, and an id in lower case', () => {
    expect(
      CustomerMergeRequestSchema.parse({
        otherId: ID,
        confirm: `  ${CUSTOMER_MERGE_WORD.toUpperCase()} `,
      }),
    ).toEqual({ otherId: ID.toLowerCase(), confirm: `  ${CUSTOMER_MERGE_WORD.toUpperCase()} ` });
  });

  it('refuses another word and an id that is not one', () => {
    expect(CustomerMergeRequestSchema.safeParse({ otherId: ID, confirm: 'да' }).success).toBe(
      false,
    );
    expect(
      CustomerMergeRequestSchema.safeParse({ otherId: 'x', confirm: CUSTOMER_MERGE_WORD }).success,
    ).toBe(false);
  });

  it('asks for at least two characters of a search, and no NUL', () => {
    expect(CustomerMergeCandidatesQuerySchema.safeParse({ q: ' а ' }).success).toBe(false);
    expect(CustomerMergeCandidatesQuerySchema.safeParse({ q: 'а\0б' }).success).toBe(false);
    expect(CustomerMergeCandidatesQuerySchema.parse({ q: ' Айгуль ' })).toEqual({ q: 'Айгуль' });
  });

  it('wants the id of the other customer in the preview', () => {
    expect(CustomerMergePreviewQuerySchema.safeParse({}).success).toBe(false);
  });

  it('has a code for every refusal', () => {
    for (const refusal of CUSTOMER_MERGE_REFUSALS) {
      expect(CustomerMergeErrorCode[refusal]).toMatch(/^CUSTOMER_MERGE_[A-Z]+$/);
    }
  });
});
