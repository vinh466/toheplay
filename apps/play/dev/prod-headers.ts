// The headers prod gives the players' host (packet dev-form, V4), read from the image's own Caddyfile, so that a page
// that breaks its Content Security Policy breaks it here first.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The block `(players_headers)` of web.Caddyfile, with the games' origins put in. */
export function playersHeaders(caddyfile: string, gameOrigins: readonly string[]): Record<string, string> {
  const block = /^\(players_headers\) \{\n\theader \{\n([\s\S]*?)\n\t\}\n\}/m.exec(caddyfile)?.[1];
  if (block === undefined) throw new Error('dev: web.Caddyfile has no block (players_headers) any more');
  const headers: Record<string, string> = {};
  for (const line of block.split('\n')) {
    // `-Server` takes one away that this server does not send.
    const [, name, quoted, plain] = /^\s*([A-Za-z][\w-]*) (?:"(.*)"|(\S+))$/.exec(line) ?? [];
    if (name) headers[name] = (quoted ?? plain ?? '').replaceAll('{$TOHE_GAME_ORIGINS}', gameOrigins.join(' '));
  }
  if (!headers['Content-Security-Policy']?.includes('frame-src'))
    throw new Error('dev: web.Caddyfile gives the players no Content-Security-Policy that this can read');
  return headers;
}

export const readPlayersHeaders = (root: string, gameOrigins: readonly string[]): Record<string, string> =>
  playersHeaders(readFileSync(join(root, 'deploy/docker/web.Caddyfile'), 'utf8'), gameOrigins);
