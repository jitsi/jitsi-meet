// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import BaseTheme from '../base/ui/components/BaseTheme';

import {
    computeCalendarTimerDuration,
    getTimeTimerSuppressSeconds,
    getTimerVisualState,
    isTimeTimerEnabled,
    isTimeTimerExpiredUnacknowledged,
    isTimeTimerVisible
} from './functions.any';
import { ITimeTimerState } from './reducer';

vi.mock('../base/ui/components/BaseTheme', () => ({
    default: {
        palette: {
            timeTimerDisk: '#007BFF',
            timeTimerWarning: '#FFC107',
            timeTimerExpiredDisk: '#F44336'
        }
    }
}));

interface IStateOverrides {
    configTimeTimer?: { enabled?: boolean; suppressForSeconds?: number; };
    timerState?: Partial<ITimeTimerState>;
}

function makeState(overrides: IStateOverrides = {}): IReduxState {
    const {
        configTimeTimer = {},
        timerState = {}
    } = overrides;

    return {
        'features/time-timer': {
            acknowledged: false,
            durationSeconds: 0,
            expired: false,
            overSeconds: 0,
            remainingSeconds: 0,
            running: false,
            warningTriggered: false,
            ...timerState
        } as ITimeTimerState,
        'features/base/config': {
            timeTimer: configTimeTimer
        }
    } as unknown as IReduxState;
}

describe('Time Timer Functions Unit Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('getTimerVisualState', () => {
        it('returns idle state when timer not running', () => {
            const state = makeState({
                timerState: {
                    durationSeconds: 0,
                    remainingSeconds: 0,
                    overSeconds: 0,
                    expired: false
                }
            });

            const visual = getTimerVisualState(state['features/time-timer']);

            expect(visual.elapsedSeconds).toBe(0);
            expect(visual.fraction).toBe(0);
            expect(visual.warning).toBe(false);
            expect(visual.fillColor).toBe(BaseTheme.palette.timeTimerDisk);
        });

        it('calculates elapsed and fraction for running timer', () => {
            const state = makeState({
                timerState: {
                    durationSeconds: 3600,
                    remainingSeconds: 2700, // 45 min remaining
                    overSeconds: 0,
                    expired: false
                }
            });

            const visual = getTimerVisualState(state['features/time-timer']);

            expect(visual.elapsedSeconds).toBe(900); // 15 min elapsed
            expect(visual.fraction).toBeCloseTo(0.25, 2); // 900/3600
            expect(visual.warning).toBe(false);
            expect(visual.fillColor).toBe(BaseTheme.palette.timeTimerDisk);
        });

        it('sets warning true when within threshold and not expired', () => {
            const state = makeState({
                timerState: {
                    durationSeconds: 3600,
                    remainingSeconds: 120, // 2 min remaining
                    overSeconds: 0,
                    expired: false
                }
            });

            const visual = getTimerVisualState(state['features/time-timer']);

            expect(visual.warning).toBe(true);
            expect(visual.fillColor).toBe(BaseTheme.palette.timeTimerWarning);
        });

        it('sets warning false when expired', () => {
            const state = makeState({
                timerState: {
                    durationSeconds: 3600,
                    remainingSeconds: 0,
                    overSeconds: 60,
                    expired: true
                }
            });

            const visual = getTimerVisualState(state['features/time-timer']);

            expect(visual.warning).toBe(false);
            expect(visual.fillColor).toBe(BaseTheme.palette.timeTimerExpiredDisk);
        });

        it('handles expired with duration (lap calculations)', () => {
            const state = makeState({
                timerState: {
                    durationSeconds: 3600,
                    remainingSeconds: 0,
                    overSeconds: 1800, // half a lap
                    expired: true
                }
            });

            const visual = getTimerVisualState(state['features/time-timer']);

            expect(visual.elapsedSeconds).toBe(5400); // 3600 + 1800
            expect(visual.fillColor).toBe(BaseTheme.palette.timeTimerExpiredDisk);
            expect(visual.fraction).toBe(0.5);
            expect(visual.overrunArcEndDeg).toBeUndefined();
        });

        it('handles multiple laps (fraction = 1, arc defined)', () => {
            const state = makeState({
                timerState: {
                    durationSeconds: 3600,
                    remainingSeconds: 0,
                    overSeconds: 5400, // 1.5 laps
                    expired: true
                }
            });

            const visual = getTimerVisualState(state['features/time-timer']);

            expect(visual.elapsedSeconds).toBe(9000);
            expect(visual.fraction).toBe(1);
            expect(visual.overrunArcEndDeg).toBe(180); // 0.5 * 360
        });

        it('handles expired with zero duration (edge case)', () => {
            const state = makeState({
                timerState: {
                    durationSeconds: 0,
                    remainingSeconds: 0,
                    overSeconds: 100,
                    expired: true
                }
            });

            const visual = getTimerVisualState(state['features/time-timer']);

            expect(visual.fraction).toBe(0.02); // EXPIRED_WEDGE_FLOOR
        });
    });

    describe('computeCalendarTimerDuration', () => {
        it('returns undefined for undefined event', () => {
            expect(computeCalendarTimerDuration(undefined)).toBeUndefined();
        });

        it('returns undefined when event has no startDate', () => {
            expect(computeCalendarTimerDuration({ endDate: '2024-01-01T11:00:00Z' })).toBeUndefined();
        });

        it('returns undefined when event has no endDate', () => {
            expect(computeCalendarTimerDuration({ startDate: '2024-01-01T10:00:00Z' })).toBeUndefined();
        });

        it('returns undefined when startDate unparseable', () => {
            expect(computeCalendarTimerDuration({ startDate: 'invalid', endDate: '2024-01-01T11:00:00Z' })).toBeUndefined();
        });

        it('returns undefined when endDate unparseable', () => {
            expect(computeCalendarTimerDuration({ startDate: '2024-01-01T10:00:00Z', endDate: 'invalid' })).toBeUndefined();
        });

        it('returns undefined when end before start', () => {
            expect(computeCalendarTimerDuration({
                startDate: '2024-01-01T11:00:00Z',
                endDate: '2024-01-01T10:00:00Z'
            })).toBeUndefined();
        });

        it('returns duration and start time for valid timestamps (ms)', () => {
            const result = computeCalendarTimerDuration({
                startDate: 1700000000000,
                endDate: 1700003600000
            });

            expect(result).toEqual({
                durationSeconds: 3600,
                startTimeUnix: 1700000000000
            });
        });

        it('returns duration and start time for valid ISO strings', () => {
            const result = computeCalendarTimerDuration({
                startDate: '2024-01-01T10:00:00Z',
                endDate: '2024-01-01T11:00:00Z'
            });

            expect(result?.durationSeconds).toBe(3600);
            // Verify start time matches parsed date (exact value depends on timezone handling)
            expect(typeof result?.startTimeUnix).toBe('number');
            expect(result?.startTimeUnix).toBeGreaterThan(0);
        });

        it('handles mixed timestamp and string', () => {
            const endISO = '2024-01-01T11:00:00Z';
            const endMs = Date.parse(endISO);
            const startMs = endMs - 3600000; // 1 hour before

            const result = computeCalendarTimerDuration({
                startDate: startMs,
                endDate: endISO
            });

            expect(result?.durationSeconds).toBe(3600);
            expect(result?.startTimeUnix).toBe(startMs);
        });
    });

    describe('isTimeTimerEnabled', () => {
        it('returns true when config undefined', () => {
            const state = makeState({ configTimeTimer: undefined as any });

            expect(isTimeTimerEnabled(state)).toBe(true);
        });

        it('returns true when timeTimer enabled not set', () => {
            const state = makeState({ configTimeTimer: {} });

            expect(isTimeTimerEnabled(state)).toBe(true);
        });

        it('returns true when timeTimer enabled is true', () => {
            const state = makeState({ configTimeTimer: { enabled: true } });

            expect(isTimeTimerEnabled(state)).toBe(true);
        });

        it('returns false when timeTimer enabled is explicitly false', () => {
            const state = makeState({ configTimeTimer: { enabled: false } });

            expect(isTimeTimerEnabled(state)).toBe(false);
        });
    });

    describe('getTimeTimerSuppressSeconds', () => {
        it('returns 0 when config undefined', () => {
            const state = makeState({ configTimeTimer: undefined as any });

            expect(getTimeTimerSuppressSeconds(state)).toBe(0);
        });

        it('returns 0 when suppressForSeconds not set', () => {
            const state = makeState({ configTimeTimer: {} });

            expect(getTimeTimerSuppressSeconds(state)).toBe(0);
        });

        it('returns 0 when suppressForSeconds is 0', () => {
            const state = makeState({ configTimeTimer: { suppressForSeconds: 0 } });

            expect(getTimeTimerSuppressSeconds(state)).toBe(0);
        });

        it('returns 0 when suppressForSeconds is negative', () => {
            const state = makeState({ configTimeTimer: { suppressForSeconds: -10 } });

            expect(getTimeTimerSuppressSeconds(state)).toBe(0);
        });

        it('returns suppressForSeconds when positive', () => {
            const state = makeState({ configTimeTimer: { suppressForSeconds: 600 } });

            expect(getTimeTimerSuppressSeconds(state)).toBe(600);
        });

        it('returns 0 when suppressForSeconds is not a number', () => {
            const state = makeState({ configTimeTimer: { suppressForSeconds: '600' as any } });

            expect(getTimeTimerSuppressSeconds(state)).toBe(0);
        });
    });

    describe('isTimeTimerVisible', () => {
        it('returns false when timer disabled', () => {
            const state = makeState({
                configTimeTimer: { enabled: false },
                timerState: { running: true }
            });

            expect(isTimeTimerVisible(state)).toBe(false);
        });

        it('returns false when timer not running', () => {
            const state = makeState({
                timerState: { running: false }
            });

            expect(isTimeTimerVisible(state)).toBe(false);
        });

        it('returns true when running and no suppression', () => {
            const state = makeState({
                timerState: { running: true }
            });

            expect(isTimeTimerVisible(state)).toBe(true);
        });

        it('returns false when suppression window not elapsed', () => {
            const state = makeState({
                configTimeTimer: { suppressForSeconds: 600 },
                timerState: {
                    running: true,
                    durationSeconds: 3600,
                    remainingSeconds: 3500,
                    overSeconds: 0,
                    expired: false
                }
            });

            expect(isTimeTimerVisible(state)).toBe(false);
        });

        it('returns true when suppression window elapsed', () => {
            const state = makeState({
                configTimeTimer: { suppressForSeconds: 600 },
                timerState: {
                    running: true,
                    durationSeconds: 3600,
                    remainingSeconds: 2900, // 700 elapsed > 600 suppress
                    overSeconds: 0,
                    expired: false
                }
            });

            expect(isTimeTimerVisible(state)).toBe(true);
        });

        it('returns true when expired and elapsed exceeds suppression', () => {
            const state = makeState({
                configTimeTimer: { suppressForSeconds: 100 },
                timerState: {
                    running: true,
                    expired: true,
                    durationSeconds: 3600,
                    remainingSeconds: 0,
                    overSeconds: 60
                }
            });

            expect(isTimeTimerVisible(state)).toBe(true);
        });

        it('returns false when expired but elapsed within suppression window', () => {
            const state = makeState({
                configTimeTimer: { suppressForSeconds: 10000 },
                timerState: {
                    running: true,
                    expired: true,
                    durationSeconds: 3600,
                    remainingSeconds: 0,
                    overSeconds: 60
                }
            });

            expect(isTimeTimerVisible(state)).toBe(false);
        });
    });

    describe('isTimeTimerExpiredUnacknowledged', () => {
        it('returns false when not expired', () => {
            const state = makeState({
                timerState: { expired: false, acknowledged: false }
            });

            expect(isTimeTimerExpiredUnacknowledged(state)).toBe(false);
        });

        it('returns false when expired but acknowledged', () => {
            const state = makeState({
                timerState: { expired: true, acknowledged: true }
            });

            expect(isTimeTimerExpiredUnacknowledged(state)).toBe(false);
        });

        it('returns true when expired and not acknowledged', () => {
            const state = makeState({
                timerState: { expired: true, acknowledged: false }
            });

            expect(isTimeTimerExpiredUnacknowledged(state)).toBe(true);
        });
    });
});
