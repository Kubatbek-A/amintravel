import { isApiRequestError } from '../api/client.js';

/**
 * The fields a refused request names (`VALIDATION_FAILED`, the first key of each issue's path): the
 * form shows its error under each of them. Empty for any other failure.
 */
export function fieldsOfError(error: unknown): ReadonlySet<string> {
  if (!isApiRequestError(error, 'VALIDATION_FAILED')) return new Set();
  return new Set(
    (error.body?.issues ?? [])
      .map((issue) => issue.path[0])
      .filter((key): key is string => typeof key === 'string'),
  );
}
