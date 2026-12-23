import { beforeEach, describe, expect, it, vi } from 'vitest';

import { replaceAudioTrackById, replaceVideoTrackById } from './actions.web';

const mocks = vi.hoisted(() => {
    return {
        audioMuted: false,
        createLocalTrack: vi.fn(),
        createLocalTracksF: vi.fn(),
        replaceLocalTrack: vi.fn(),
        videoMuted: false
    };
});

vi.mock('../base/config/actions', () => ({}));
vi.mock('../base/config/functions', () => ({}));
vi.mock('../base/connection/actions', () => ({}));
vi.mock('../base/lib-jitsi-meet/functions', () => ({ createLocalTrack: mocks.createLocalTrack }));
vi.mock('../base/media/functions', () => ({
    isAudioMuted: () => mocks.audioMuted,
    isVideoMutedByUser: () => mocks.videoMuted
}));
vi.mock('../base/settings/actions', () => ({
    updateSettings: (settings: object) => ({ settings, type: 'UPDATE_SETTINGS' })
}));
vi.mock('../base/tracks/actions', () => ({ replaceLocalTrack: mocks.replaceLocalTrack }));
vi.mock('../base/tracks/functions', () => ({
    createLocalTracksF: mocks.createLocalTracksF,
    getLocalAudioTrack: () => ({ jitsiTrack: 'old-audio' }),
    getLocalVideoTrack: () => ({ jitsiTrack: 'old-video' })
}));
vi.mock('../base/util/openURLInBrowser', () => ({}));
vi.mock('../invite/functions', () => ({}));
vi.mock('../notifications/actions', () => ({}));
vi.mock('./functions.any', () => ({}));
vi.mock('./logger', () => ({ default: { info: vi.fn(), log: vi.fn() } }));

/**
 * Creates a local track whose mute state can be checked when it replaces the old one.
 *
 * @param {string} deviceId - The device of the track.
 * @returns {Object}
 */
function createTrack(deviceId: string) {
    let muted = false;

    return {
        getDeviceId: () => deviceId,
        isMuted: () => muted,
        mute: vi.fn(async () => {
            muted = true;
        })
    };
}

describe('switching input devices on prejoin', () => {
    const getState = () => ({ 'features/base/tracks': [] });
    const dispatch = vi.fn(action => typeof action === 'function' ? action(dispatch, getState) : action);
    let mutedOnReplace: boolean | undefined;

    beforeEach(() => {
        vi.clearAllMocks();
        mocks.audioMuted = false;
        mocks.videoMuted = false;
        mutedOnReplace = undefined;
        mocks.replaceLocalTrack.mockImplementation((_oldTrack, newTrack) => () => {
            mutedOnReplace = newTrack.isMuted();

            return Promise.resolve();
        });
    });

    it.each([ true, false ])('keeps the microphone mute state (muted: %s)',
            async muted => {
                const newTrack = createTrack('new-mic');

                mocks.audioMuted = muted;
                mocks.createLocalTrack.mockResolvedValue(newTrack);

                await dispatch(replaceAudioTrackById('new-mic'));

                expect(mocks.replaceLocalTrack).toHaveBeenCalledExactlyOnceWith('old-audio', newTrack);
                expect(mutedOnReplace).toBe(muted);
            });

    it.each([ true, false ])('keeps the camera mute state (muted: %s)',
            async muted => {
                const newTrack = createTrack('new-camera');

                mocks.videoMuted = muted;
                mocks.createLocalTracksF.mockResolvedValue([ newTrack ]);

                await dispatch(replaceVideoTrackById('new-camera'));

                expect(mocks.replaceLocalTrack).toHaveBeenCalledExactlyOnceWith('old-video', newTrack);
                expect(mutedOnReplace).toBe(muted);
            });

    it('uses the mute state at the time the new microphone is ready', async () => {
        const newTrack = createTrack('new-mic');

        mocks.createLocalTrack.mockImplementation(async () => {
            mocks.audioMuted = true;

            return newTrack;
        });

        await dispatch(replaceAudioTrackById('new-mic'));

        expect(mutedOnReplace).toBe(true);
    });
});
