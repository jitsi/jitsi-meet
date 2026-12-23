import { describe, expect, it } from 'vitest';

import { VIDEO_QUALITY_LEVELS } from '../../video-quality/constants';

import { getLastNForQualityLevel } from './functions';

describe('lastn functions', () => {
    it('returns channelLastN unchanged for highest quality levels', () => {
        expect(getLastNForQualityLevel(VIDEO_QUALITY_LEVELS.ULTRA, 20)).toBe(20);
        expect(getLastNForQualityLevel(VIDEO_QUALITY_LEVELS.HIGH, 20)).toBe(20);
    });

    it('scales down lastN by powers of two for lower quality levels', () => {
        expect(getLastNForQualityLevel(VIDEO_QUALITY_LEVELS.STANDARD, 20)).toBe(10);
        expect(getLastNForQualityLevel(VIDEO_QUALITY_LEVELS.LOW, 20)).toBe(5);
    });

    it('returns channelLastN unchanged for an unknown quality level', () => {
        expect(getLastNForQualityLevel(9999, 12)).toBe(12);
    });

    it('floors non-integer divisions', () => {
        expect(getLastNForQualityLevel(VIDEO_QUALITY_LEVELS.STANDARD, 5)).toBe(2);
    });
});
