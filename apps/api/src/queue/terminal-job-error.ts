/**
 * A failure no retry can fix (a refused token, a request the other side rejects): thrown by a
 * handler, it fails the job at once — whatever retries are left — and moves it to the dead-letter
 * queue, where an administrator sees it and can send it back (`redrive`) once the cause is fixed.
 * Its message is the cause's, which ends up in the job's output: it must hold no secrets.
 */
export class TerminalJobError extends Error {
  override readonly name = 'TerminalJobError';

  constructor(readonly reason: Error) {
    super(reason.message);
  }
}
