import { afterEach, describe, expect, it, vi } from 'vitest';

import { toggleNoiseSuppression } from './actions';

const mocks = vi.hoisted(() => ({
    getLocalJitsiAudioTrack: vi.fn(),
    showErrorNotification: vi.fn(() => ({ type: 'SHOW_ERROR_NOTIFICATION' }))
}));

vi.mock('../base/tracks/functions', () => ({
    getLocalJitsiAudioTrack: mocks.getLocalJitsiAudioTrack
}));
vi.mock('../notifications/actions', () => ({
    showErrorNotification: mocks.showErrorNotification
}));
vi.mock('../stream-effects/noise-suppression/NoiseSuppressionEffect', () => ({
    NoiseSuppressionEffect: class {}
}));
vi.mock('./functions', () => ({
    canEnableNoiseSuppression: () => true,
    isNoiseSuppressionEnabled: (state: any) => state['features/noise-suppression'].enabled
}));
vi.mock('./logger', () => ({ default: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));

/**
 * Creates a small thunk-capable store for the noise-suppression actions.
 *
 * @param {Object} track - The local audio track.
 * @returns {Object} Store helpers.
 */
function makeStore(track: object) {
    let enabled = false;
    const getState = () => ({
        'features/base/config': { noiseSuppression: {} },
        'features/noise-suppression': { enabled }
    });
    const dispatch: any = (action: any) => {
        if (typeof action === 'function') {
            return action(dispatch, getState);
        }
        if (action.type === 'SET_NOISE_SUPPRESSION_ENABLED') {
            enabled = action.enabled;
        }

        return action;
    };

    mocks.getLocalJitsiAudioTrack.mockReturnValue(track);

    return { dispatch, enabled: () => enabled };
}

describe('noise-suppression actions', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.clearAllMocks();
    });

    it('honors a second toggle after the first setEffect call times out', async () => {
        vi.useFakeTimers();

        let finishFirstEffect!: () => void;
        let effectInProgress = false;
        let firstSetEffect = true;
        const track = {
            setEffect: vi.fn(() => {
                if (effectInProgress) {
                    return Promise.reject(new Error('setEffect already in progress!'));
                }

                if (!firstSetEffect) {
                    return Promise.resolve();
                }

                firstSetEffect = false;
                effectInProgress = true;

                return new Promise<void>(resolve => {
                    finishFirstEffect = () => {
                        effectInProgress = false;
                        resolve();
                    };
                });
            }),
            track: { getSettings: () => ({ channelCount: 1 }) }
        };
        const store = makeStore(track);

        const firstToggle = store.dispatch(toggleNoiseSuppression());

        // Let the first queued change start and wait for its setEffect promise.
        await Promise.resolve();
        await Promise.resolve();
        expect(track.setEffect).toHaveBeenCalledTimes(1);

        // The queue times out, but the underlying setEffect call remains pending.
        await vi.advanceTimersByTimeAsync(10_001);
        await firstToggle;

        // The UI still sees the disabled state, so this click queues another enable/disable reconciliation.
        // It must not call setEffect while the original track operation is still pending.
        const secondToggle = store.dispatch(toggleNoiseSuppression());

        await Promise.resolve();
        await Promise.resolve();
        expect(track.setEffect).toHaveBeenCalledTimes(1);

        // Once the first operation completes, the queued toggle runs against the updated state and disables it.
        finishFirstEffect();
        await secondToggle;

        expect(track.setEffect).toHaveBeenCalledTimes(2);
        expect(store.enabled()).toBe(false);
    });
});
