import { describe, expect, it, vi } from 'vitest';

import { createLocalizedTime } from './timeFunctions';

describe('createLocalizedTime', () => {
    const t = vi.fn((key: string, { count }: { count: number; }) => `${key}:${count}`);

    it('formats zero milliseconds as seconds only', () => {
        t.mockClear();

        expect(createLocalizedTime(0, t)).toStrictEqual([ 'speakerStats.seconds:0' ]);
    });

    it('formats sub-minute durations as seconds only', () => {
        expect(createLocalizedTime(45_900, t)).toStrictEqual([ 'speakerStats.seconds:45' ]);
    });

    it('includes minutes and seconds when duration is at least one minute', () => {
        expect(createLocalizedTime(60_000, t)).toStrictEqual([
            'speakerStats.minutes:1',
            'speakerStats.seconds:0'
        ]);
        expect(createLocalizedTime((12 * 60 + 5) * 1000, t)).toStrictEqual([
            'speakerStats.minutes:12',
            'speakerStats.seconds:5'
        ]);
    });

    it('includes hours, zero minutes, and seconds for exact whole hours', () => {
        expect(createLocalizedTime(3_600_000, t)).toStrictEqual([
            'speakerStats.hours:1',
            'speakerStats.minutes:0',
            'speakerStats.seconds:0'
        ]);
    });

    it('does not wrap hours modulo 24 for multi-day durations', () => {
        const ms = (((25 * 60) + 14) * 60 + 9) * 1000;

        expect(createLocalizedTime(ms, t)).toStrictEqual([
            'speakerStats.hours:25',
            'speakerStats.minutes:14',
            'speakerStats.seconds:9'
        ]);
    });
});
