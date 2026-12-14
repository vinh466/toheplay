// Identity spec §10, T-19 (its second half; the first is cookies.int) and packet K8b, B6: only platform/http.ts reads,
// sets or clears a cookie, through readHostCookie, setHostCookie and clearHostCookie, which use the `__Host-` prefix.
// A scan of the sources, so the rule holds for later code too.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SOURCE_ROOT = fileURLToPath(new URL('../src/', import.meta.url));

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sources(path, out);
    else if (/\.[cm]?[jt]sx?$/.test(name)) out.push(path);
  }
  return out;
}

describe('cookies', () => {
  it('no code outside platform/http.ts reads a cookie', () => {
    const readers: string[] = [];
    for (const file of sources(SOURCE_ROOT)) {
      const text = readFileSync(file, 'utf8');
      const reads =
        /['"]hono\/cookie['"]/.test(text) ||
        /\b(getCookie|getSignedCookie|setCookie|setSignedCookie|deleteCookie)\b/.test(text) ||
        /(header|headers\.get)\(\s*['"](set-)?cookie['"]/i.test(text);
      if (reads) readers.push(relative(SOURCE_ROOT, file).split('\\').join('/'));
    }
    expect(readers).toEqual(['platform/http.ts']);
  });
});
