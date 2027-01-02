import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState, IStore } from '../app/types';
import { NOTIFICATION_TIMEOUT_TYPE } from '../notifications/constants';

import { canEnableNoiseSuppression, isNoiseSuppressionEnabled } from './functions';

const mocks = vi.hoisted(() => ({
    isScreenAudioShared: vi.fn(),
    showWarningNotification: vi.fn((props, timeout) => ({
        type: 'SHOW_WARNING_NOTIFICATION',
        props,
        timeout
    }))
}));

vi.mock('../notifications/actions', () => ({
    showWarningNotification: mocks.showWarningNotification
}));

vi.mock('../screen-share/functions', () => ({
    isScreenAudioShared: mocks.isScreenAudioShared
}));

/**
 * Builds a minimal Redux state for testing noise-suppression functions.
 *
 * @param {boolean} enabled - Whether noise suppression is enabled.
 * @returns {IReduxState}
 */
function makeState(enabled: boolean): IReduxState {
    return {
        'features/noise-suppression': {
            enabled
        }
    } as unknown as IReduxState;
}

describe('Noise Suppression Functions Unit Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.isScreenAudioShared.mockReturnValue(false);
    });

    describe('isNoiseSuppressionEnabled', () => {
        it('returns enabled state from features/noise-suppression', () => {
            expect(isNoiseSuppressionEnabled(makeState(false))).toBe(false);
            expect(isNoiseSuppressionEnabled(makeState(true))).toBe(true);
        });
    });

    describe('canEnableNoiseSuppression', () => {
        it('returns false and dispatches warning when screen audio is shared', () => {
            const dispatch = vi.fn() as unknown as IStore['dispatch'];
            const state = makeState(false);
            const localAudio = {
                track: {
                    getSettings: () => ({ channelCount: 2 })
                }
            };

            mocks.isScreenAudioShared.mockReturnValueOnce(true);

            expect(canEnableNoiseSuppression(state, dispatch, localAudio)).toBe(false);
            expect(mocks.isScreenAudioShared).toHaveBeenCalledWith(state);
            expect(mocks.showWarningNotification).toHaveBeenCalledWith({
                titleKey: 'notify.noiseSuppressionFailedTitle',
                descriptionKey: 'notify.noiseSuppressionDesktopAudioDescription'
            }, NOTIFICATION_TIMEOUT_TYPE.MEDIUM);
            expect(dispatch).toHaveBeenCalledTimes(1);
            expect(dispatch).toHaveBeenCalledWith(mocks.showWarningNotification.mock.results[0].value);
        });

        it('returns false and dispatches warning when local audio is stereo (channelCount > 1)', () => {
            const dispatch = vi.fn() as unknown as IStore['dispatch'];
            const localAudio = {
                track: {
                    getSettings: () => ({ channelCount: 2 })
                }
            };

            expect(canEnableNoiseSuppression(makeState(false), dispatch, localAudio)).toBe(false);
            expect(mocks.showWarningNotification).toHaveBeenCalledWith({
                titleKey: 'notify.noiseSuppressionFailedTitle',
                descriptionKey: 'notify.noiseSuppressionStereoDescription'
            }, NOTIFICATION_TIMEOUT_TYPE.MEDIUM);
            expect(dispatch).toHaveBeenCalledTimes(1);
            expect(dispatch).toHaveBeenCalledWith(mocks.showWarningNotification.mock.results[0].value);
        });

        it('returns true without dispatching when screen audio is not shared and audio is mono or lacks channelCount', () => {
            const dispatch = vi.fn() as unknown as IStore['dispatch'];
            const monoAudio = {
                track: {
                    getSettings: () => ({ channelCount: 1 })
                }
            };
            const unknownChannelAudio = {
                track: {
                    getSettings: () => ({})
                }
            };

            expect(canEnableNoiseSuppression(makeState(false), dispatch, monoAudio)).toBe(true);
            expect(canEnableNoiseSuppression(makeState(false), dispatch, unknownChannelAudio)).toBe(true);
            expect(dispatch).not.toHaveBeenCalled();
        });

        it('returns false and dispatches warning when no local audio exists and stereo is enabled in config', () => {
            const dispatch = vi.fn() as unknown as IStore['dispatch'];
            const state = {
                'features/base/config': {
                    audioQuality: {
                        stereo: true
                    }
                },
                'features/noise-suppression': {
                    enabled: false
                }
            } as unknown as IReduxState;

            expect(canEnableNoiseSuppression(state, dispatch)).toBe(false);
            expect(mocks.showWarningNotification).toHaveBeenCalledWith({
                titleKey: 'notify.noiseSuppressionFailedTitle',
                descriptionKey: 'notify.noiseSuppressionStereoDescription'
            }, NOTIFICATION_TIMEOUT_TYPE.MEDIUM);
            expect(dispatch).toHaveBeenCalledTimes(1);
        });

        it('returns false and dispatches warning when no local audio exists and stereo is selected in settings', () => {
            const dispatch = vi.fn() as unknown as IStore['dispatch'];
            const state = {
                'features/base/config': {},
                'features/base/settings': {
                    userSelectedAudioSettings: {
                        channelCount: 2
                    }
                },
                'features/noise-suppression': {
                    enabled: false
                }
            } as unknown as IReduxState;

            expect(canEnableNoiseSuppression(state, dispatch)).toBe(false);
            expect(mocks.showWarningNotification).toHaveBeenCalledWith({
                titleKey: 'notify.noiseSuppressionFailedTitle',
                descriptionKey: 'notify.noiseSuppressionStereoDescription'
            }, NOTIFICATION_TIMEOUT_TYPE.MEDIUM);
            expect(dispatch).toHaveBeenCalledTimes(1);
        });

        it('returns false and dispatches warning when no local audio exists and screen audio is shared', () => {
            const dispatch = vi.fn() as unknown as IStore['dispatch'];
            const state = makeState(false);

            mocks.isScreenAudioShared.mockReturnValueOnce(true);

            expect(canEnableNoiseSuppression(state, dispatch)).toBe(false);
            expect(mocks.showWarningNotification).toHaveBeenCalledWith({
                titleKey: 'notify.noiseSuppressionFailedTitle',
                descriptionKey: 'notify.noiseSuppressionDesktopAudioDescription'
            }, NOTIFICATION_TIMEOUT_TYPE.MEDIUM);
            expect(dispatch).toHaveBeenCalledTimes(1);
        });

        it('returns true when no local audio exists and audio settings are mono', () => {
            const dispatch = vi.fn() as unknown as IStore['dispatch'];
            const state = {
                'features/base/config': {
                    audioQuality: {
                        stereo: true
                    }
                },
                'features/base/settings': {
                    userSelectedAudioSettings: {
                        channelCount: 1
                    }
                },
                'features/noise-suppression': {
                    enabled: false
                }
            } as unknown as IReduxState;

            expect(canEnableNoiseSuppression(makeState(false), dispatch)).toBe(true);
            expect(canEnableNoiseSuppression(state, dispatch)).toBe(true);
            expect(dispatch).not.toHaveBeenCalled();
        });
    });
});
