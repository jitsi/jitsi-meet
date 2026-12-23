import { describe, expect, it } from 'vitest';

import { VIDEO_QUALITY_LEVELS } from './constants';
import { getReceiverVideoQualityLevel, validateMinHeightForQualityLvl } from './functions';

describe('Video Quality Functions Unit Tests', () => {
    describe('getReceiverVideoQualityLevel', () => {
        const defaultMap = validateMinHeightForQualityLvl({})!;

        it.each([
            [ 0, VIDEO_QUALITY_LEVELS.LOW ],
            [ 179, VIDEO_QUALITY_LEVELS.LOW ],
            [ 180, VIDEO_QUALITY_LEVELS.LOW ],
            [ 359, VIDEO_QUALITY_LEVELS.LOW ],
            [ 360, VIDEO_QUALITY_LEVELS.STANDARD ],
            [ 719, VIDEO_QUALITY_LEVELS.STANDARD ],
            [ 720, VIDEO_QUALITY_LEVELS.HIGH ],
            [ 1080, VIDEO_QUALITY_LEVELS.HIGH ],
            [ 2160, VIDEO_QUALITY_LEVELS.ULTRA ],
            [ 4320, VIDEO_QUALITY_LEVELS.ULTRA ]
        ])('availableHeight %i -> %i with default thresholds', (availableHeight, expectedLevel) => {
            expect(getReceiverVideoQualityLevel(availableHeight, defaultMap)).toBe(expectedLevel);
        });

        it('falls back to LOW when threshold map is empty', () => {
            expect(getReceiverVideoQualityLevel(1080, new Map())).toBe(VIDEO_QUALITY_LEVELS.LOW);
        });

        it('respects custom threshold mappings', () => {
            const customMap = new Map<number, number>([
                [ 100, VIDEO_QUALITY_LEVELS.LOW ],
                [ 250, VIDEO_QUALITY_LEVELS.STANDARD ],
                [ 500, VIDEO_QUALITY_LEVELS.HIGH ]
            ]);

            expect(getReceiverVideoQualityLevel(249, customMap)).toBe(VIDEO_QUALITY_LEVELS.LOW);
            expect(getReceiverVideoQualityLevel(250, customMap)).toBe(VIDEO_QUALITY_LEVELS.STANDARD);
            expect(getReceiverVideoQualityLevel(500, customMap)).toBe(VIDEO_QUALITY_LEVELS.HIGH);
        });
    });

    describe('validateMinHeightForQualityLvl', () => {
        it('returns undefined when input is not a non-null object', () => {
            expect(validateMinHeightForQualityLvl(undefined)).toBeUndefined();
            expect(validateMinHeightForQualityLvl(null as unknown as { [key: number]: string; })).toBeUndefined();
            expect(validateMinHeightForQualityLvl('invalid' as unknown as { [key: number]: string; })).toBeUndefined();
        });

        it.each([
            [ 'negative height key', { [-1]: 'low' } ],
            [ 'non-numeric height key', { abc: 'standard' } as unknown as { [key: number]: string; } ],
            [ 'unknown quality name', { 360: 'unknown' } ],
            [ 'none quality name', { 360: 'none' } ]
        ])('returns undefined for %s', (_, config) => {
            expect(validateMinHeightForQualityLvl(config)).toBeUndefined();
        });

        it('returns default thresholds in ascending order when given an empty object', () => {
            const result = validateMinHeightForQualityLvl({});

            expect(result).toBeInstanceOf(Map);
            expect(Array.from(result!.entries())).toEqual([
                [ VIDEO_QUALITY_LEVELS.LOW, VIDEO_QUALITY_LEVELS.LOW ],
                [ VIDEO_QUALITY_LEVELS.STANDARD, VIDEO_QUALITY_LEVELS.STANDARD ],
                [ VIDEO_QUALITY_LEVELS.HIGH, VIDEO_QUALITY_LEVELS.HIGH ],
                [ VIDEO_QUALITY_LEVELS.ULTRA, VIDEO_QUALITY_LEVELS.ULTRA ]
            ]);
        });

        it('replaces default thresholds with custom heights including 0 in ascending order', () => {
            const result = validateMinHeightForQualityLvl({
                0: 'low',
                240: 'standard',
                900: 'high'
            });

            expect(result).toBeInstanceOf(Map);
            expect(result!.get(0)).toBe(VIDEO_QUALITY_LEVELS.LOW);
            expect(result!.get(240)).toBe(VIDEO_QUALITY_LEVELS.STANDARD);
            expect(result!.get(900)).toBe(VIDEO_QUALITY_LEVELS.HIGH);
            expect(result!.get(VIDEO_QUALITY_LEVELS.ULTRA)).toBe(VIDEO_QUALITY_LEVELS.ULTRA);

            // Old default keys for overridden quality levels should be removed.
            expect(result!.has(VIDEO_QUALITY_LEVELS.LOW)).toBe(false);
            expect(result!.has(VIDEO_QUALITY_LEVELS.STANDARD)).toBe(false);
            expect(result!.has(VIDEO_QUALITY_LEVELS.HIGH)).toBe(false);

            // Returned map keeps ascending key order so getReceiverVideoQualityLevel reaches ULTRA.
            expect(getReceiverVideoQualityLevel(3000, result!)).toBe(VIDEO_QUALITY_LEVELS.ULTRA);
        });

        it('keeps a custom height that equals the default height of another configured level', () => {
            // 720 is the default height of 'high', which is moved to 1080 here.
            const result = validateMinHeightForQualityLvl({
                360: 'low',
                720: 'standard',
                1080: 'high'
            });

            expect(Array.from(result!.entries())).toEqual([
                [ 360, VIDEO_QUALITY_LEVELS.LOW ],
                [ 720, VIDEO_QUALITY_LEVELS.STANDARD ],
                [ 1080, VIDEO_QUALITY_LEVELS.HIGH ],
                [ VIDEO_QUALITY_LEVELS.ULTRA, VIDEO_QUALITY_LEVELS.ULTRA ]
            ]);
            expect(getReceiverVideoQualityLevel(800, result!)).toBe(VIDEO_QUALITY_LEVELS.STANDARD);
        });
    });
});
