import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SET_DEVICE_STATUS } from './actionTypes';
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
    getLocalAudioTrack: (tracks: Array<{ jitsiTrack: unknown; mediaType: string; }> = []) =>
        tracks.find(t => t.mediaType === 'audio') ?? { jitsiTrack: 'old-audio' },
    getLocalVideoTrack: (tracks: Array<{ jitsiTrack: unknown; mediaType: string; }> = []) =>
        tracks.find(t => t.mediaType === 'video') ?? { jitsiTrack: 'old-video' }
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
        dispose: vi.fn().mockResolvedValue(undefined),
        getDeviceId: () => deviceId,
        isMuted: () => muted,
        mute: vi.fn(async () => {
            muted = true;
        })
    };
}

/**
 * Creates a deferred promise for controlling async resolution order in tests.
 *
 * @returns {Object}
 */
function createDeferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });

    return {
        promise,
        reject,
        resolve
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

describe('concurrent device switches on prejoin', () => {
    function setupTrackStore(mediaType: 'audio' | 'video', initialDeviceId: string) {
        const originalTrack = createTrack(initialDeviceId);
        const tracks: Array<{ jitsiTrack: ReturnType<typeof createTrack>; mediaType: string; }> = [
            {
                jitsiTrack: originalTrack,
                mediaType
            }
        ];
        const savedSettings: Array<Record<string, unknown>> = [];
        const warningActions: unknown[] = [];

        const getState = () => ({ 'features/base/tracks': tracks });
        const dispatch = vi.fn(action => {
            if (typeof action === 'function') {
                return action(dispatch, getState);
            }
            if (action?.type === 'UPDATE_SETTINGS') {
                savedSettings.push(action.settings);
            } else if (action?.type === SET_DEVICE_STATUS && action.value?.deviceStatusType === 'warning') {
                warningActions.push(action);
            }

            return action;
        });

        mocks.replaceLocalTrack.mockImplementation((oldTrack, newTrack) => async () => {
            const idx = tracks.findIndex(t => t.jitsiTrack === oldTrack);

            if (idx !== -1) {
                tracks.splice(idx, 1);
            }
            tracks.push({
                jitsiTrack: newTrack,
                mediaType
            });
        });

        return {
            dispatch,
            originalTrack,
            savedSettings,
            tracks,
            warningActions
        };
    }

    beforeEach(() => {
        vi.clearAllMocks();
        mocks.audioMuted = false;
        mocks.videoMuted = false;
    });

    it('disposes stale audio track when second mic switch finishes first', async () => {
        const { dispatch, savedSettings, tracks } = setupTrackStore('audio', 'mic-orig');
        const trackA = createTrack('mic-a');
        const trackB = createTrack('mic-b');
        const deferredA = createDeferred<typeof trackA>();
        const deferredB = createDeferred<typeof trackB>();

        mocks.createLocalTrack
            .mockReturnValueOnce(deferredA.promise)
            .mockReturnValueOnce(deferredB.promise);

        const pA = dispatch(replaceAudioTrackById('mic-a'));
        const pB = dispatch(replaceAudioTrackById('mic-b'));

        deferredB.resolve(trackB);
        await pB;

        deferredA.resolve(trackA);
        await pA;

        expect(tracks).toHaveLength(1);
        expect(tracks[0].jitsiTrack).toBe(trackB);
        expect(trackA.dispose).toHaveBeenCalledTimes(1);
        expect(trackB.dispose).not.toHaveBeenCalled();
        expect(mocks.replaceLocalTrack).toHaveBeenCalledTimes(1);
        expect(savedSettings).toEqual([ { micDeviceId: 'mic-b' } ]);
    });

    it('disposes stale audio track when first mic switch finishes first', async () => {
        const { dispatch, savedSettings, tracks } = setupTrackStore('audio', 'mic-orig');
        const trackA = createTrack('mic-a');
        const trackB = createTrack('mic-b');
        const deferredA = createDeferred<typeof trackA>();
        const deferredB = createDeferred<typeof trackB>();

        mocks.createLocalTrack
            .mockReturnValueOnce(deferredA.promise)
            .mockReturnValueOnce(deferredB.promise);

        const pA = dispatch(replaceAudioTrackById('mic-a'));
        const pB = dispatch(replaceAudioTrackById('mic-b'));

        deferredA.resolve(trackA);
        await pA;

        deferredB.resolve(trackB);
        await pB;

        expect(tracks).toHaveLength(1);
        expect(tracks[0].jitsiTrack).toBe(trackB);
        expect(trackA.dispose).toHaveBeenCalledTimes(1);
        expect(trackB.dispose).not.toHaveBeenCalled();
        expect(mocks.replaceLocalTrack).toHaveBeenCalledTimes(1);
        expect(savedSettings).toEqual([ { micDeviceId: 'mic-b' } ]);
    });

    it('disposes stale video track when second camera switch finishes first', async () => {
        const { dispatch, savedSettings, tracks } = setupTrackStore('video', 'cam-orig');
        const trackA = createTrack('cam-a');
        const trackB = createTrack('cam-b');
        const deferredA = createDeferred<Array<typeof trackA>>();
        const deferredB = createDeferred<Array<typeof trackB>>();

        mocks.createLocalTracksF
            .mockReturnValueOnce(deferredA.promise)
            .mockReturnValueOnce(deferredB.promise);

        const pA = dispatch(replaceVideoTrackById('cam-a'));
        const pB = dispatch(replaceVideoTrackById('cam-b'));

        deferredB.resolve([ trackB ]);
        await pB;

        deferredA.resolve([ trackA ]);
        await pA;

        expect(tracks).toHaveLength(1);
        expect(tracks[0].jitsiTrack).toBe(trackB);
        expect(trackA.dispose).toHaveBeenCalledTimes(1);
        expect(trackB.dispose).not.toHaveBeenCalled();
        expect(mocks.replaceLocalTrack).toHaveBeenCalledTimes(1);
        expect(savedSettings).toEqual([ { cameraDeviceId: 'cam-b' } ]);
    });

    it('disposes stale video track when first camera switch finishes first', async () => {
        const { dispatch, savedSettings, tracks } = setupTrackStore('video', 'cam-orig');
        const trackA = createTrack('cam-a');
        const trackB = createTrack('cam-b');
        const deferredA = createDeferred<Array<typeof trackA>>();
        const deferredB = createDeferred<Array<typeof trackB>>();

        mocks.createLocalTracksF
            .mockReturnValueOnce(deferredA.promise)
            .mockReturnValueOnce(deferredB.promise);

        const pA = dispatch(replaceVideoTrackById('cam-a'));
        const pB = dispatch(replaceVideoTrackById('cam-b'));

        deferredA.resolve([ trackA ]);
        await pA;

        deferredB.resolve([ trackB ]);
        await pB;

        expect(tracks).toHaveLength(1);
        expect(tracks[0].jitsiTrack).toBe(trackB);
        expect(trackA.dispose).toHaveBeenCalledTimes(1);
        expect(trackB.dispose).not.toHaveBeenCalled();
        expect(mocks.replaceLocalTrack).toHaveBeenCalledTimes(1);
        expect(savedSettings).toEqual([ { cameraDeviceId: 'cam-b' } ]);
    });

    it.each([ 'audio', 'video' ] as const)('does not show warning when a stale %s switch fails', async mediaType => {
        const isAudio = mediaType === 'audio';
        const replaceTrack = isAudio ? replaceAudioTrackById : replaceVideoTrackById;
        const { dispatch, originalTrack, tracks, warningActions } = setupTrackStore(
            mediaType, isAudio ? 'mic-orig' : 'cam-orig');
        const trackB = createTrack(isAudio ? 'mic-b' : 'cam-b');
        const deferredA = createDeferred<typeof trackB>();
        const deferredB = createDeferred<typeof trackB>();
        const deferredVideoA = createDeferred<Array<typeof trackB>>();
        const deferredVideoB = createDeferred<Array<typeof trackB>>();

        if (isAudio) {
            mocks.createLocalTrack
                .mockReturnValueOnce(deferredA.promise)
                .mockReturnValueOnce(deferredB.promise);
        } else {
            mocks.createLocalTracksF
                .mockReturnValueOnce(deferredVideoA.promise)
                .mockReturnValueOnce(deferredVideoB.promise);
        }

        const pA = dispatch(replaceTrack(isAudio ? 'mic-a' : 'cam-a'));
        const pB = dispatch(replaceTrack(isAudio ? 'mic-b' : 'cam-b'));

        if (isAudio) {
            deferredA.reject(new Error('device failed'));
        } else {
            deferredVideoA.reject(new Error('device failed'));
        }
        await pA;

        expect(warningActions).toEqual([]);
        expect(tracks[0].jitsiTrack).toBe(originalTrack);

        if (isAudio) {
            deferredB.resolve(trackB);
        } else {
            deferredVideoB.resolve([ trackB ]);
        }
        await pB;

        expect(tracks).toHaveLength(1);
        expect(tracks[0].jitsiTrack).toBe(trackB);
    });

    it.each([ 'audio', 'video' ] as const)('shows a warning when the latest %s switch fails', async mediaType => {
        const isAudio = mediaType === 'audio';
        const replaceTrack = isAudio ? replaceAudioTrackById : replaceVideoTrackById;
        const { dispatch, originalTrack, tracks, warningActions } = setupTrackStore(
            mediaType, isAudio ? 'mic-orig' : 'cam-orig');

        if (isAudio) {
            mocks.createLocalTrack.mockRejectedValueOnce(new Error('device failed'));
        } else {
            mocks.createLocalTracksF.mockRejectedValueOnce(new Error('device failed'));
        }

        await dispatch(replaceTrack(isAudio ? 'mic-a' : 'cam-a'));

        expect(warningActions).toHaveLength(1);
        expect(tracks[0].jitsiTrack).toBe(originalTrack);
    });

    it.each([ 'audio', 'video' ] as const)(
        'disposes a stale muted %s track when a newer switch starts while it is being muted',
        async mediaType => {
            const isAudio = mediaType === 'audio';
            const replaceTrack = isAudio ? replaceAudioTrackById : replaceVideoTrackById;
            const { dispatch, savedSettings, tracks } = setupTrackStore(
                mediaType, isAudio ? 'mic-orig' : 'cam-orig');
            const trackA = createTrack(isAudio ? 'mic-a' : 'cam-a');
            const trackB = createTrack(isAudio ? 'mic-b' : 'cam-b');
            const muteA = createDeferred<void>();

            if (isAudio) {
                mocks.audioMuted = true;
                mocks.createLocalTrack
                    .mockResolvedValueOnce(trackA)
                    .mockResolvedValueOnce(trackB);
            } else {
                mocks.videoMuted = true;
                mocks.createLocalTracksF
                    .mockResolvedValueOnce([ trackA ])
                    .mockResolvedValueOnce([ trackB ]);
            }
            trackA.mute.mockReturnValueOnce(muteA.promise);

            const pA = dispatch(replaceTrack(isAudio ? 'mic-a' : 'cam-a'));

            await vi.waitFor(() => expect(trackA.mute).toHaveBeenCalled());
            const pB = dispatch(replaceTrack(isAudio ? 'mic-b' : 'cam-b'));

            await pB;
            muteA.resolve();
            await pA;

            expect(trackA.dispose).toHaveBeenCalledTimes(1);
            expect(tracks).toHaveLength(1);
            expect(tracks[0].jitsiTrack).toBe(trackB);
            expect(savedSettings).toEqual([ isAudio ? { micDeviceId: 'mic-b' } : { cameraDeviceId: 'cam-b' } ]);
        }
    );
});
