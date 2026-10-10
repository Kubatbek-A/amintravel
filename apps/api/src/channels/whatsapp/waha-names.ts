/** The one WAHA session of the platform (stage 3 plan, section 3). */
export const WAHA_SESSION = 'default';

/**
 * The events the session subscribes to (stage 3 plan, section 3), the only names a count of
 * dropped events shows; any other comes as `other`.
 */
export const WAHA_EVENTS = [
  'message.any',
  'message.ack',
  'message.edited',
  'message.revoked',
  'message.reaction',
  'session.status',
] as const;
