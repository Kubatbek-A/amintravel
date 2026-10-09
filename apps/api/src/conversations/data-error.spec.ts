import { describe, expect, it } from 'vitest';
import { ConversationsDataError, withoutCustomerData } from './data-error.js';

const failWith = (error: unknown) =>
  withoutCustomerData('store a message', () => {
    throw error;
  }).catch((e: unknown) => e);

describe('withoutCustomerData', () => {
  it('names the error and its Node code for a failure that is not the database’s, never its text', async () => {
    const reset = Object.assign(new Error('read ECONNRESET for 996555123456'), {
      code: 'ECONNRESET',
    });

    const error = await failWith(reset);

    expect(error).toBeInstanceOf(ConversationsDataError);
    expect((error as Error).message).toBe('could not store a message: Error ECONNRESET');
    expect(await failWith(new TypeError('Привет, 996555123456'))).toHaveProperty(
      'message',
      'could not store a message: TypeError',
    );
  });

  it('finds the code on the cause of a wrapping error', async () => {
    const wrapped = new Error('Failed query: insert ... params: 996555123456', {
      cause: Object.assign(new Error('connect refused'), { code: 'ECONNREFUSED' }),
    });

    expect(await failWith(wrapped)).toHaveProperty(
      'message',
      'could not store a message: Error ECONNREFUSED',
    );
  });

  it('ignores a code that is not an identifier and a thrown value that is not an error', async () => {
    const odd = Object.assign(new Error('x'), { code: 'has a phone 996555123456' });

    expect(await failWith(odd)).toHaveProperty('message', 'could not store a message: Error');
    expect(await failWith('996555123456')).toHaveProperty(
      'message',
      'could not store a message: unknown error',
    );
  });
});
