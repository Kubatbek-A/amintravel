import { inspect } from 'node:util';

const REDACTED = '[redacted]';

/**
 * A credential held in memory. Whatever prints it — a log line (JSON), a template string,
 * `console.log`, an assertion message — shows `[redacted]`; only `reveal()` gives the value, and
 * only the code that sends it to its owner calls that.
 */
export class Secret {
  readonly #value: string;

  constructor(value: string) {
    this.#value = value;
  }

  reveal(): string {
    return this.#value;
  }

  toString(): string {
    return REDACTED;
  }

  toJSON(): string {
    return REDACTED;
  }

  [inspect.custom](): string {
    return `Secret(${REDACTED})`;
  }
}
