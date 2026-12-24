import { describe, expect, it, vi } from 'vitest';

const { mockGetPropertyValue } = vi.hoisted(() => ({
    mockGetPropertyValue: vi.fn()
}));

vi.mock('../settings/functions', () => ({
    getPropertyValue: mockGetPropertyValue
}));

import type { IReduxState } from '../../app/types';

import { VIDEO_MUTISM_AUTHORITY } from './constants';
import {
    getSoundFileSrc,
    getStartWithAudioMuted,
    getStartWithVideoMuted,
    isAudioMuted,
    isScreenshareMuted,
    isVideoMuted,
    isVideoMutedByLowBandwidthMode,
    isVideoMutedByUser,
    shouldRenderVideoTrack
} from './functions';

const createState = (overrides: {
    audioMuted?: number;
    screenshareMuted?: number;
    videoMuted?: number;
} = {}) => ({
    'features/base/media': {
        audio: { muted: overrides.audioMuted ?? 0 },
        screenshare: { muted: overrides.screenshareMuted ?? 0 },
        video: { muted: overrides.videoMuted ?? 0 }
    }
}) as unknown as IReduxState;

describe('base/media functions', () => {
    describe('isAudioMuted, isScreenshareMuted, isVideoMuted', () => {
        it('returns boolean mute state for audio, screenshare, and video', () => {
            expect(isAudioMuted(createState())).toBe(false);
            expect(isAudioMuted(createState({ audioMuted: 1 }))).toBe(true);

            expect(isScreenshareMuted(createState())).toBe(false);
            expect(isScreenshareMuted(createState({ screenshareMuted: 1 }))).toBe(true);

            expect(isVideoMuted(createState())).toBe(false);
            expect(isVideoMuted(() => createState({ videoMuted: VIDEO_MUTISM_AUTHORITY.USER }))).toBe(true);
        });
    });

    describe('isVideoMutedByUser and isVideoMutedByLowBandwidthMode', () => {
        it('checks individual VIDEO_MUTISM_AUTHORITY bits independently', () => {
            const userMuted = createState({ videoMuted: VIDEO_MUTISM_AUTHORITY.USER });
            const lbmMuted = createState({ videoMuted: VIDEO_MUTISM_AUTHORITY.LOW_BANDWIDTH_MODE });
            const bothMuted = createState({
                // eslint-disable-next-line no-bitwise
                videoMuted: VIDEO_MUTISM_AUTHORITY.USER | VIDEO_MUTISM_AUTHORITY.LOW_BANDWIDTH_MODE
            });

            expect(isVideoMutedByUser(userMuted)).toBe(true);
            expect(isVideoMutedByLowBandwidthMode(userMuted)).toBe(false);

            expect(isVideoMutedByUser(lbmMuted)).toBe(false);
            expect(isVideoMutedByLowBandwidthMode(lbmMuted)).toBe(true);

            expect(isVideoMutedByUser(bothMuted)).toBe(true);
            expect(isVideoMutedByLowBandwidthMode(bothMuted)).toBe(true);
        });
    });

    describe('getStartWithAudioMuted and getStartWithVideoMuted', () => {
        it('queries getPropertyValue with jwt: false and handles startSilent for audio', () => {
            const state = createState();

            mockGetPropertyValue.mockImplementation((_s: any, prop: string) => prop === 'startSilent');
            expect(getStartWithAudioMuted(state)).toBe(true);
            expect(mockGetPropertyValue).toHaveBeenCalledWith(state, 'startWithAudioMuted', {
                config: true,
                jwt: false,
                settings: true,
                urlParams: true
            });
            expect(mockGetPropertyValue).toHaveBeenCalledWith(state, 'startSilent', {
                config: true,
                jwt: false,
                settings: true,
                urlParams: true
            });

            mockGetPropertyValue.mockImplementation((_s: any, prop: string) => prop === 'startWithVideoMuted');
            expect(getStartWithVideoMuted(state)).toBe(true);
            expect(mockGetPropertyValue).toHaveBeenCalledWith(state, 'startWithVideoMuted', {
                config: true,
                jwt: false,
                settings: true,
                urlParams: true
            });
        });
    });

    describe('shouldRenderVideoTrack', () => {
        it('returns falsy when track is missing or muted, and checks videoStarted when waitForVideoStarted is true', () => {
            expect(shouldRenderVideoTrack(undefined, false)).toBeFalsy();
            expect(shouldRenderVideoTrack({ muted: true, videoStarted: true }, false)).toBeFalsy();
            expect(shouldRenderVideoTrack({ muted: false, videoStarted: false }, false)).toBe(true);
            expect(shouldRenderVideoTrack({ muted: false, videoStarted: false }, true)).toBe(false);
            expect(shouldRenderVideoTrack({ muted: false, videoStarted: true }, true)).toBe(true);
        });
    });

    describe('getSoundFileSrc', () => {
        it('returns original file when language is empty, en, or unsupported, and localized file otherwise', () => {
            expect(getSoundFileSrc('joined.mp3', '')).toBe('joined.mp3');
            expect(getSoundFileSrc('joined.mp3', 'en')).toBe('joined.mp3');
            expect(getSoundFileSrc('joined.mp3', 'xx-UNKNOWN')).toBe('joined.mp3');
            expect(getSoundFileSrc('joined.mp3', 'fr-CA')).toBe('joined_frCA.mp3');
        });
    });
});
