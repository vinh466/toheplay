// The application clock. Every rule that compares a stored time with "now" (retention, the 24 h touch, the outbox's
// back-off) reads this clock and passes the value to SQL, so tests move time with a fake clock instead of rewriting
// rows. In production it is the host's clock.
export type Clock = () => Date;

export const systemClock: Clock = () => new Date();
