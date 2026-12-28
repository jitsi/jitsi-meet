import { describe, expect, it } from 'vitest';

import type { IReduxState } from '../app/types';

import { canSendFaceLandmarksRTCStatsData, isRTCStatsEnabled } from './functions';

const createState = (config: Record<string, any> = {}) => ({
    'features/base/config': config
}) as unknown as IReduxState;

describe('rtcstats functions', () => {
    it('isRTCStatsEnabled checks analytics.rtcstatsEnabled and defaults to false', () => {
        expect(isRTCStatsEnabled(createState())).toBe(false);
        expect(isRTCStatsEnabled(createState({ analytics: { rtcstatsEnabled: true } }))).toBe(true);
        expect(isRTCStatsEnabled(() => createState({ analytics: { rtcstatsEnabled: false } }))).toBe(false);
    });

    it('canSendFaceLandmarksRTCStatsData requires both enableRTCStats and rtcstatsEnabled', () => {
        expect(canSendFaceLandmarksRTCStatsData(createState({
            analytics: { rtcstatsEnabled: true },
            faceLandmarks: { enableRTCStats: true }
        }))).toBe(true);

        expect(canSendFaceLandmarksRTCStatsData(createState({
            analytics: { rtcstatsEnabled: false },
            faceLandmarks: { enableRTCStats: true }
        }))).toBe(false);

        expect(canSendFaceLandmarksRTCStatsData(createState({
            analytics: { rtcstatsEnabled: true },
            faceLandmarks: { enableRTCStats: false }
        }))).toBe(false);

        expect(canSendFaceLandmarksRTCStatsData(() => createState({
            analytics: { rtcstatsEnabled: true }
        }))).toBe(false);
    });
});
