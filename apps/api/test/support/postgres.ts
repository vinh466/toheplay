// A throwaway PostgreSQL for integration tests, never the dev stack's database. The image is the one
// deploy/compose/compose.yaml pins, read from that file, so tests and the dev stack cannot drift apart.
import { readFileSync } from 'node:fs';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';

export const composeFile = new URL('../../../../deploy/compose/compose.yaml', import.meta.url);

// The `image: postgres:<tag>` line of compose.yaml. Throws unless there is exactly one.
export function postgresImageOf(composeYaml: string): string {
  const images = [...composeYaml.matchAll(/^\s*image:\s*["']?(postgres:[^\s"']+)["']?\s*$/gm)].map((m) => m[1]);
  const [image, ...rest] = images;
  if (image === undefined || rest.length > 0) {
    throw new Error(`expected one "image: postgres:<tag>" line in compose.yaml, found ${images.length}`);
  }
  return image;
}

export function composePostgresImage(): string {
  return postgresImageOf(readFileSync(composeFile, 'utf8'));
}

export async function startPostgres(): Promise<StartedPostgreSqlContainer> {
  const image = composePostgresImage();
  try {
    return await new PostgreSqlContainer(image).start();
  } catch (error) {
    throw new Error(
      `Integration tests need Docker: could not start ${image} through Testcontainers. ` +
        'Start Docker (or set DOCKER_HOST) and run the tests again. ' +
        `Cause: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}
