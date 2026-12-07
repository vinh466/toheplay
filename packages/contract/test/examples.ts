// Reads the examples out of the contract doc, so the doc and the schemas cannot drift apart. An example is a fenced
// block whose info string is `json manifest`, `json game-to-hub` or `json hub-to-game`.
import { readFileSync } from 'node:fs';

export type ExampleKind = 'manifest' | 'game-to-hub' | 'hub-to-game';

const doc = new URL('../../../docs/architecture/contracts/game-contract.md', import.meta.url);

export function docExamples(kind: ExampleKind): unknown[] {
  const text = readFileSync(doc, 'utf8');
  const examples: unknown[] = [];
  for (const match of text.matchAll(/^```json ([a-z-]+)\n([\s\S]*?)^```$/gm)) {
    if (match[1] === kind) examples.push(JSON.parse(match[2] ?? ''));
  }
  return examples;
}
