// The API's typed client (ADR-0006; packet K5b, B3): types generated from apps/api/openapi.json, and a thin `fetch`
// wrapper with the operations the Play app calls.
export * from './client.ts';
export type { Operations, Schemas } from './generated.ts';
