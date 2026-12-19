// The hub as an installable web app that opens offline (packet K5c, O2 and O9): the web app manifest, its icons, and
// the service worker with the list of every built file. vite.config.ts uses `webApp()`; only a build has them.
import type { Plugin } from 'vite';
import { HUB_WORKER_FILE, hubWorkerConfig, renderHubWorker } from './hub-sw.ts';
import { encodePng, type Rgb } from './png.ts';

export const MANIFEST_FILE = 'manifest.webmanifest';

/** Placeholder art `[A]` in the look's brand and page colours: the owner's real art comes later. */
const BACKGROUND: Rgb = [0xc8, 0x40, 0x2a];
const FOREGROUND: Rgb = [0xf6, 0xef, 0xe3];
/** The look's `page`, light and dark (look §3; packages/ui/tokens.css). The manifest takes one: the light page. */
export const THEME_COLOR = '#f6efe3';
export const THEME_COLOR_DARK = '#171310';

/** The icons the build writes, under `/play/icons/`: the manifest's two and Apple's touch icon. */
export const ICONS = [
  { file: 'icons/icon-192.png', size: 192 },
  { file: 'icons/icon-512.png', size: 512 },
  { file: 'icons/apple-touch-icon.png', size: 180 },
] as const;

/**
 * A placeholder icon: a light disc on a full-bleed coloured square, so a mask of any shape keeps it whole. Each pixel
 * is the mean of 4 × 4 samples, which smooths the disc's edge.
 */
export function placeholderIcon(size: number): Buffer {
  const radius = size * 0.3;
  const centre = size / 2;
  const samples = 4;
  return encodePng(size, size, (x, y) => {
    let inside = 0;
    for (let i = 0; i < samples; i++) {
      for (let j = 0; j < samples; j++) {
        const dx = x + (i + 0.5) / samples - centre;
        const dy = y + (j + 0.5) / samples - centre;
        if (dx * dx + dy * dy <= radius * radius) inside++;
      }
    }
    const share = inside / (samples * samples);
    return [0, 1, 2].map((c) =>
      Math.round((FOREGROUND[c] as number) * share + (BACKGROUND[c] as number) * (1 - share)),
    ) as unknown as Rgb;
  });
}

/** The web app manifest for a build served at `base` (`/play/`). */
export function webAppManifest(base: string): Record<string, unknown> {
  return {
    id: base,
    name: 'Tò He',
    short_name: 'Tò He',
    lang: 'vi',
    // `/play/`, not `/play`: a start URL outside the scope makes browsers drop the scope (O9, as built).
    start_url: base,
    scope: base,
    display: 'standalone',
    background_color: THEME_COLOR,
    theme_color: THEME_COLOR,
    icons: ICONS.filter((icon) => icon.size !== 180).map((icon) => ({
      src: `${base}${icon.file}`,
      sizes: `${icon.size}x${icon.size}`,
      type: 'image/png',
      purpose: 'any',
    })),
  };
}

/**
 * The plugin: writes the manifest and the icons, links them from `index.html`, and, once the bundle is complete,
 * writes `sw.js` with every file of the bundle. Nothing is written in dev.
 */
export function webApp(): Plugin {
  let base = '/';
  return {
    name: 'toheplay-web-app',
    apply: 'build',
    // After Vite's own HTML plugin, which adds index.html to the bundle in `generateBundle`.
    enforce: 'post',
    configResolved(config) {
      base = config.base;
    },
    buildStart() {
      for (const icon of ICONS)
        this.emitFile({ type: 'asset', fileName: icon.file, source: placeholderIcon(icon.size) });
      this.emitFile({
        type: 'asset',
        fileName: MANIFEST_FILE,
        source: `${JSON.stringify(webAppManifest(base), null, 2)}\n`,
      });
    },
    transformIndexHtml() {
      return [
        { tag: 'link', attrs: { rel: 'manifest', href: `${base}${MANIFEST_FILE}` }, injectTo: 'head' },
        { tag: 'link', attrs: { rel: 'apple-touch-icon', href: `${base}${ICONS[2].file}` }, injectTo: 'head' },
        {
          tag: 'meta',
          attrs: { name: 'theme-color', media: '(prefers-color-scheme: light)', content: THEME_COLOR },
          injectTo: 'head',
        },
        {
          tag: 'meta',
          attrs: { name: 'theme-color', media: '(prefers-color-scheme: dark)', content: THEME_COLOR_DARK },
          injectTo: 'head',
        },
      ];
    },
    generateBundle(_options, bundle) {
      if (HUB_WORKER_FILE in bundle) this.error(`the build already holds ${HUB_WORKER_FILE}`);
      const files = Object.values(bundle).map((output) => ({
        name: output.fileName,
        content: output.type === 'chunk' ? output.code : output.source,
      }));
      if (!files.some((file) => file.name === 'index.html')) this.error('index.html is not in the bundle yet');
      this.emitFile({ type: 'asset', fileName: HUB_WORKER_FILE, source: renderHubWorker(hubWorkerConfig(files)) });
    },
  };
}
