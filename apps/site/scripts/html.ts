// A small reader for the HTML Astro writes, shared by check-pages.ts and measure-js.ts. Not a general HTML parser:
// it finds start tags and their attributes, and the text of script elements. No dependency (packet K6).
import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

export interface Tag {
  readonly name: string;
  readonly attributes: ReadonlyMap<string, string>;
}

export interface Script {
  readonly attributes: ReadonlyMap<string, string>;
  readonly text: string;
}

const ATTRIBUTE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function decode(value: string): string {
  return value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&#x27;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
}

function parseAttributes(source: string): Map<string, string> {
  const attributes = new Map<string, string>();
  for (const match of source.matchAll(ATTRIBUTE)) {
    const name = match[1]?.toLowerCase();
    if (name === undefined || attributes.has(name)) continue;
    attributes.set(name, decode(match[2] ?? match[3] ?? match[4] ?? ''));
  }
  return attributes;
}

/** Removes comments and the bodies of script and style elements, so tags inside them are not counted. */
function stripOpaque(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/(<script\b[^>]*>)[\s\S]*?<\/script\s*>/gi, '$1</script>')
    .replace(/(<style\b[^>]*>)[\s\S]*?<\/style\s*>/gi, '$1</style>');
}

/** Every start tag with the given name (lower case), in document order. */
export function startTags(html: string, name: string): Tag[] {
  const pattern = new RegExp(`<${name}(?=[\\s/>])([^>]*)>`, 'gi');
  return [...stripOpaque(html).matchAll(pattern)].map((match) => ({
    name,
    attributes: parseAttributes(match[1] ?? ''),
  }));
}

/** The text of the `<title>` element, or undefined when there is none. */
export function titleText(html: string): string | undefined {
  const match = /<title(?:\s[^>]*)?>([\s\S]*?)<\/title\s*>/i.exec(stripOpaque(html));
  return match ? decode(match[1] ?? '') : undefined;
}

/** Every script element with its attributes and its text. */
export function scripts(html: string): Script[] {
  const withoutComments = html.replace(/<!--[\s\S]*?-->/g, '');
  return [...withoutComments.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)].map((match) => ({
    attributes: parseAttributes(match[1] ?? ''),
    text: match[2] ?? '',
  }));
}

/** Every `.html` file under `dir`, as paths relative to it with `/` separators, sorted. */
export function htmlFiles(dir: string): string[] {
  const found: string[] = [];
  const walk = (current: string) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile() && entry.name.endsWith('.html')) found.push(relative(dir, path).split(sep).join('/'));
    }
  };
  walk(dir);
  return found.sort();
}

/** The site path a built file answers: `games/hello/index.html` is `/games/hello/`. */
export function pagePath(file: string): string {
  return `/${file.replace(/(^|\/)index\.html$/, '$1')}`;
}
