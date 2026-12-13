// Helpers for the head tags of every page (packet K6, S2 and S5).

export const SITE_NAME = 'Tò He';

/** The absolute URL of a site path, from Astro's `site` (`SITE_URL`). Throws when `site` is not set. */
export function absoluteUrl(path: string, site: URL | undefined): string {
  if (!site) throw new Error('site: `site` is not set in astro.config.ts');
  return new URL(path, site).href;
}

/**
 * The text of a `<script type="application/ld+json">`: the object with the schema.org context, with `<` escaped so
 * the text can never close the script element.
 */
export function jsonLdScript(data: Record<string, unknown>): string {
  return JSON.stringify({ '@context': 'https://schema.org', ...data }).replaceAll('<', '\\u003c');
}
