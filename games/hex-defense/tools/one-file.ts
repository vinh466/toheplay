// Builds a script of ours, with all it loads, into one piece of text: for a page that has no server.
import { fileURLToPath } from 'node:url';
import { build, type Plugin, type Rolldown } from 'vite';

/** `entry` is a path from this folder; `name` is what the page finds its exports under. */
export async function oneFile(
  entry: string,
  name: string,
  plugins: Plugin[] = [],
): Promise<{ script: string; style: string }> {
  const result = (await build({
    configFile: false,
    logLevel: 'error',
    plugins,
    // One file has no address of its own; what it would load from beside it is inside it.
    define: { 'import.meta.url': 'document.baseURI' },
    build: {
      write: false,
      cssCodeSplit: false,
      lib: { entry: fileURLToPath(new URL(entry, import.meta.url)), formats: ['iife'], name },
    },
  })) as Rolldown.RolldownOutput[];
  const files = result.flatMap(({ output }) => output);
  const script = files.find((file) => file.type === 'chunk')?.code;
  if (!script) throw new Error(`${entry} did not build`);
  const style = files.find((file) => file.fileName.endsWith('.css'));
  return { script, style: style?.type === 'asset' ? String(style.source) : '' };
}
