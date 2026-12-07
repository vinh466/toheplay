import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '../src/index.ts';

describe('PROTOCOL_VERSION', () => {
  it('is 1', () => {
    expect(PROTOCOL_VERSION).toBe(1);
  });
});
