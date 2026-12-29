// Makes one page with the real game on every land there is a sketch of, at any hour and season, and a button that
// measures the machine it is open on: node tools/try.ts <file.html>. It needs no server, so it can be put on a phone. It
// is for the owner and for test/looking.ts; no player sees it.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build, type Rolldown } from 'vite';
import { sketches } from '../test/sketches.ts';
import { withoutSketches } from '../vite.config.ts';
import { BAKED } from './bake.ts';

/** The page, whole: its script, its style and the models are in it. */
export async function tryPage(): Promise<string> {
  const result = (await build({
    configFile: false,
    logLevel: 'error',
    plugins: [withoutSketches()],
    build: {
      write: false,
      cssCodeSplit: false,
      lib: { entry: fileURLToPath(new URL('./trying.ts', import.meta.url)), formats: ['iife'], name: 'trying' },
    },
  })) as Rolldown.RolldownOutput[];
  const files = result.flatMap(({ output }) => output);
  const script = files.find((file) => file.type === 'chunk')?.code;
  const style = files.find((file) => file.fileName.endsWith('.css'));
  if (!script || style?.type !== 'asset') throw new Error('the page did not build');
  const lands = sketches().map(({ name, map }) => ({ name: name.replace('.json', ''), map }));
  const data = { lands, models: readFileSync(BAKED).toString('base64') };
  // Within a script element only its own end can end it.
  const safe = (text: string) => text.replaceAll('</script', '<\\/script');
  return `<!doctype html>
<html lang="vi">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Thủ Thành: thử mọi map</title>
<style>${String(style.source)}</style>
<div id="trying"></div>
<div id="game"></div>
<script type="application/json" id="data">${safe(JSON.stringify(data))}</script>
<script>${safe(script)}</script>
</html>
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [target] = process.argv.slice(2);
  if (!target) throw new Error('where to? node tools/try.ts <file.html>');
  const page = await tryPage();
  writeFileSync(target, page);
  console.log(`${target}: ${Math.round(page.length / 1024)} kB`);
}
