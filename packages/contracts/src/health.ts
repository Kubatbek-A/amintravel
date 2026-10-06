import * as z from 'zod';

/** Response of `GET /api/health`: the process is up. */
export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

const Availability = z.enum(['ok', 'unavailable']);

/** Response of `GET /api/health/ready`: whether the process can serve requests (HTTP 200 or 503). */
export const ReadinessResponseSchema = z.object({
  status: Availability,
  database: Availability,
});
export type ReadinessResponse = z.infer<typeof ReadinessResponseSchema>;
