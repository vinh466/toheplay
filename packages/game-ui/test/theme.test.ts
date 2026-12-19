import { describe, expect, it } from 'vitest';
import { applyTheme } from '../src/theme.ts';
import { FakeDocument } from './support.ts';

describe('applyTheme', () => {
  it('sets data-theme on the root, which tokens.css reads (ADR-0013)', () => {
    const root = new FakeDocument().createElement('html');
    applyTheme('dark', root as unknown as HTMLElement);
    expect(root.dataset.theme).toBe('dark');
    applyTheme('light', root as unknown as HTMLElement);
    expect(root.dataset.theme).toBe('light');
  });
});
