import { describe, it, expect } from 'vitest';
import { adjustForNineHoles } from './nineHoleAdjust';

describe('nine-hole adjustment', () => {
  it('round(7/2) = 4', () => {
    expect(adjustForNineHoles(7)).toBe(4);
  });

  it('round(4/2) = 2', () => {
    expect(adjustForNineHoles(4)).toBe(2);
  });

  it('round(10/2) = 5', () => {
    expect(adjustForNineHoles(10)).toBe(5);
  });

  it('round(0/2) = 0', () => {
    expect(adjustForNineHoles(0)).toBe(0);
  });

  it('round(5/2) = 3 (half away from zero)', () => {
    expect(adjustForNineHoles(5)).toBe(3);
  });
});
