// Makes the page of roaming.ts, whole in one file.
import { readFileSync } from 'node:fs';
import { BAKED } from '../tools/bake.ts';
import { oneFile } from '../tools/one-file.ts';
import { withoutSketches } from '../vite.config.ts';
import { sketches } from './sketches.ts';

export async function roamingPage(): Promise<string> {
  const { script, style } = await oneFile('../test/roaming.ts', 'roamingPage', [withoutSketches()]);
  const drawings = sketches().map(({ name, map }) => ({ name, map }));
  const data = { drawings, models: readFileSync(BAKED).toString('base64') };
  // Within a script element only its own end can end it.
  const safe = (text: string) => text.replaceAll('</script', '<\\/script');
  return `<!doctype html>
<html lang="vi">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>${style}</style>
<div id="game"></div>
<script type="application/json" id="data">${safe(JSON.stringify(data))}</script>
<script>${safe(script)}</script>
</html>
`;
}
