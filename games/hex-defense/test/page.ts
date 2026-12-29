// What a page has to complain about. A shader that does not compile draws nothing and stops nothing: Three.js only writes
// it to the console, so whoever draws in a browser must read that.
import type { Page } from '@playwright/test';

export function complaintsOf(page: Page): string[] {
  const complaints: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') complaints.push(message.text());
  });
  page.on('pageerror', (error) => complaints.push(String(error)));
  return complaints;
}
