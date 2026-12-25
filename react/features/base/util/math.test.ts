import { describe, expect, it } from 'vitest';

import { greatestCommonDivisor, leastCommonMultiple } from './math';

describe('greatestCommonDivisor', () => {
    it('returns the absolute value of the other operand when one is zero', () => {
        expect(greatestCommonDivisor(128, 0)).toBe(128);
        expect(greatestCommonDivisor(0, -128)).toBe(128);
        expect(greatestCommonDivisor(0, 0)).toBe(0);
    });

    it('handles negative integers', () => {
        expect(greatestCommonDivisor(-12, 18)).toBe(6);
    });
});

describe('leastCommonMultiple', () => {
    it('returns zero when either operand is zero', () => {
        expect(leastCommonMultiple(128, 0)).toBe(0);
        expect(leastCommonMultiple(0, 480)).toBe(0);
        expect(leastCommonMultiple(0, 0)).toBe(0);
    });

    it('returns a non-negative multiple for signed inputs', () => {
        expect(leastCommonMultiple(-12, 18)).toBe(36);
    });

    it('aligns 128-sample audio blocks with 480-sample frames', () => {
        expect(leastCommonMultiple(128, 480)).toBe(1920);
    });
});
