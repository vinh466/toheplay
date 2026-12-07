// Every scheduled queue of the app: `migrate` installs them, the API works on them. Kept apart from app.ts so that
// `migrate` does not load the HTTP app.
import { identityQueues } from './modules/identity/index.ts';
import type { ScheduledQueue } from './platform/jobs.ts';
import { outboxQueues } from './platform/outbox.ts';

export const scheduledQueues: readonly ScheduledQueue[] = [...outboxQueues, ...identityQueues];
