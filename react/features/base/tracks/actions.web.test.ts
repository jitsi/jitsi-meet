import { AnyAction } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState, IStore } from '../../app/types';
import { LOCAL_PARTICIPANT_MODERATION_NOTIFICATION } from '../../av-moderation/actionTypes';
import { MEDIA_TYPE as AVM_MEDIA_TYPE } from '../../av-moderation/constants';
import {
    SET_NS_ENABLED_BEFORE_SHARE,
    SET_SCREENSHARE_TRACKS,
    SET_SCREEN_AUDIO_SHARE_STATE
} from '../../screen-share/actionTypes';
import { startAudioScreenShareFlow } from '../../screen-share/actions.web';
import { AudioMixerEffect } from '../../stream-effects/audio-mixer/AudioMixerEffect';
import { SET_SCREENSHARE_MUTED } from '../media/actionTypes';
import { MEDIA_TYPE } from '../media/constants';

import { toggleScreensharing } from './actions.web';

const mocks = vi.hoisted(() => ({
    createLocalTracksF: vi.fn(),
    getLocalDesktopTrack: vi.fn(),
    getLocalJitsiAudioTrack: vi.fn(),
    notifyScreenSharingStatusChanged: vi.fn()
}));

vi.mock('../../av-moderation/actions', () => ({
    showModeratedNotification: (mediaType: string) => ({ type: LOCAL_PARTICIPANT_MODERATION_NOTIFICATION, mediaType })
}));
vi.mock('../../noise-suppression/actions', () => ({
    setNoiseSuppressionEnabled: (enabled: boolean) => ({ type: 'SET_NOISE_SUPPRESSION_ENABLED', enabled })
}));
vi.mock('../../remote-control/actions', () => ({ stopReceiver: () => ({ type: 'STOP_RECEIVER' }) }));
vi.mock('../../screen-share/components/web/ShareAudioDialog', () => ({ default: {} }));
vi.mock('../../screen-share/components/web/ShareScreenWarningDialog', () => ({ default: {} }));
vi.mock('../../screen-share/logger', () => ({ default: {} }));
vi.mock('../../screenshot-capture/actions', () => ({
    toggleScreenshotCaptureSummary: () => ({ type: 'STOP_SCREENSHOT_CAPTURE' })
}));
vi.mock('../../screenshot-capture/functions', () => ({ isScreenshotCaptureEnabled: () => false }));
vi.mock('../../settings/actions.web', () => ({ setAudioSettings: vi.fn() }));
vi.mock('../conference/functions', () => ({
    getCurrentConference: (state: IReduxState) => state['features/base/conference'].conference
}));
vi.mock('../devices/actions.web', () => ({ notifyCameraError: vi.fn(), notifyMicError: vi.fn() }));
vi.mock('../environment/environment', () => ({ isMacOS: () => false }));
vi.mock('../lib-jitsi-meet', () => ({ browser: { isElectron: () => false }, JitsiTrackErrors: {}, JitsiTrackEvents: {} }));
vi.mock('../lib-jitsi-meet/functions.any', () => ({ createLocalTrack: vi.fn() }));
vi.mock('../media/actions', () => ({
    setScreenshareMuted: (muted: boolean) => ({ type: SET_SCREENSHARE_MUTED, muted })
}));
vi.mock('../participants/functions', () => ({ isLocalParticipantModerator: () => false }));
vi.mock('../settings/functions.web', () => ({ shouldHideShareAudioHelper: () => true }));
vi.mock('./actions.any', () => ({ addLocalTrack: () => ({ type: 'ADD_LOCAL_TRACK' }) }));
vi.mock('./components/web/AllowToggleCameraDialog', () => ({ default: {} }));
vi.mock('./functions.web', () => ({
    createLocalTracksF: mocks.createLocalTracksF,
    getLocalDesktopTrack: mocks.getLocalDesktopTrack,
    getLocalJitsiAudioTrack: mocks.getLocalJitsiAudioTrack
}));
vi.mock('./logger', () => ({ default: { error: vi.fn() } }));

/**
 * Builds a store with an optional active audio-only share and desktop moderation enabled.
 *
 * @param {boolean} isSharingAudio - Whether an audio-only sharing session is active.
 * @param {boolean} desktopModerationEnabled - Whether the moderator restricts starting shares.
 * @param {boolean} noiseSuppressionEnabled - Whether noise suppression is initially enabled.
 * @returns {Object}
 */
function makeStore(isSharingAudio = false, desktopModerationEnabled = true, noiseSuppressionEnabled = false) {
    const desktopAudioTrack = { dispose: vi.fn(() => Promise.resolve()), getType: () => MEDIA_TYPE.AUDIO, on: vi.fn() };
    const setEffect = vi.fn();
    const state = {
        'features/av-moderation': { desktopModerationEnabled, desktopUnmuteApproved: false },
        'features/base/conference': { conference: {} },
        'features/base/config': {},
        'features/base/low-bandwidth-mode': {},
        'features/base/tracks': [],
        'features/noise-suppression': { enabled: noiseSuppressionEnabled },
        'features/screen-share': { desktopAudioTrack: isSharingAudio ? desktopAudioTrack : null, isSharingAudio }
    } as unknown as IReduxState;
    const actions: AnyAction[] = [];
    const getState = () => state;
    const dispatch = ((action: AnyAction | ((dispatch: IStore['dispatch'], getState: IStore['getState']) => unknown)) => {
        if (typeof action === 'function') {
            return action(dispatch, getState);
        }

        actions.push(action);

        if (action.type === SET_SCREEN_AUDIO_SHARE_STATE) {
            state['features/screen-share'].isSharingAudio = action.isSharingAudio;
        } else if (action.type === SET_SCREENSHARE_TRACKS) {
            state['features/screen-share'].desktopAudioTrack = action.desktopAudioTrack;
        } else if (action.type === SET_NS_ENABLED_BEFORE_SHARE) {
            state['features/screen-share'].nsEnabledBeforeShare = action.nsEnabledBeforeShare;
        } else if (action.type === 'SET_NOISE_SUPPRESSION_ENABLED') {
            state['features/noise-suppression'].enabled = action.enabled;
        }

        return action;
    }) as IStore['dispatch'];

    mocks.getLocalJitsiAudioTrack.mockReturnValue({ setEffect });

    return { actions, desktopAudioTrack, dispatch, getState, setEffect, state };
}

describe('screen sharing moderation', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.getLocalDesktopTrack.mockReturnValue(undefined);
        vi.stubGlobal('APP', { API: { notifyScreenSharingStatusChanged: mocks.notifyScreenSharingStatusChanged } });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('allows the toolbar to stop an active audio-only share under moderation', async () => {
        const { actions, desktopAudioTrack, dispatch, getState, setEffect, state } = makeStore(true);

        startAudioScreenShareFlow()(dispatch, getState);

        await vi.waitFor(() => {
            expect(setEffect).toHaveBeenCalledExactlyOnceWith(undefined);
            expect(desktopAudioTrack.dispose).toHaveBeenCalledTimes(1);
            expect(state['features/screen-share']).toEqual({ desktopAudioTrack: null, isSharingAudio: false });
        });
        expect(actions).not.toContainEqual({ type: LOCAL_PARTICIPANT_MODERATION_NOTIFICATION,
            mediaType: AVM_MEDIA_TYPE.DESKTOP });
    });

    it('allows an implicit toggle to stop an active video share under moderation', async () => {
        const { actions, dispatch, getState } = makeStore();

        mocks.getLocalDesktopTrack.mockReturnValue({ jitsiTrack: { isMuted: () => false } });
        await toggleScreensharing()(dispatch, getState);

        expect(actions).toContainEqual({ type: SET_SCREENSHARE_MUTED, muted: true });
        expect(mocks.notifyScreenSharingStatusChanged).toHaveBeenCalledWith(false, {});
    });

    it('releases an audio-only share started before desktop moderation was enabled', async () => {
        const { actions, desktopAudioTrack, dispatch, getState, setEffect, state } = makeStore(false, false);
        const desktopVideoTrack = { dispose: vi.fn(), getType: () => MEDIA_TYPE.VIDEO };

        mocks.createLocalTracksF.mockResolvedValueOnce([ desktopVideoTrack, desktopAudioTrack ]);
        startAudioScreenShareFlow()(dispatch, getState);
        await vi.waitFor(() => {
            expect(state['features/screen-share']).toEqual({ desktopAudioTrack, isSharingAudio: true });
        });
        expect(desktopVideoTrack.dispose).toHaveBeenCalledTimes(1);
        expect(desktopAudioTrack.dispose).not.toHaveBeenCalled();
        expect(setEffect).toHaveBeenCalledExactlyOnceWith(expect.any(AudioMixerEffect));

        state['features/av-moderation'].desktopModerationEnabled = true;
        startAudioScreenShareFlow()(dispatch, getState);

        await vi.waitFor(() => {
            expect(setEffect).toHaveBeenLastCalledWith(undefined);
            expect(desktopAudioTrack.dispose).toHaveBeenCalledTimes(1);
            expect(state['features/screen-share']).toEqual({ desktopAudioTrack: null, isSharingAudio: false });
        });
        expect(actions).not.toContainEqual({ type: LOCAL_PARTICIPANT_MODERATION_NOTIFICATION,
            mediaType: AVM_MEDIA_TYPE.DESKTOP });
    });

    it.each([
        [ undefined, false ],
        [ true, false ],
        [ undefined, true ],
        [ true, true ]
    ])('blocks a new share with enabled=%s and audioOnly=%s when moderated', async (enabled, audioOnly) => {
        const { actions, dispatch, getState } = makeStore();

        await toggleScreensharing(enabled, audioOnly)(dispatch, getState);
        expect(actions).toContainEqual({ type: LOCAL_PARTICIPANT_MODERATION_NOTIFICATION,
            mediaType: AVM_MEDIA_TYPE.DESKTOP });
        expect(mocks.createLocalTracksF).not.toHaveBeenCalled();
        expect(mocks.notifyScreenSharingStatusChanged).not.toHaveBeenCalled();
    });

    it('starts a video share normally when moderation is disabled', async () => {
        const { dispatch, getState } = makeStore(false, false);

        mocks.createLocalTracksF.mockResolvedValueOnce([ { getType: () => 'video', sourceType: 'screen' } ]);
        await toggleScreensharing()(dispatch, getState);

        expect(mocks.createLocalTracksF).toHaveBeenCalledTimes(1);
        expect(mocks.notifyScreenSharingStatusChanged).toHaveBeenCalledWith(true, { sourceType: 'screen' });
    });
});

describe('noise suppression restore across desktop audio sharing', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.getLocalDesktopTrack.mockReturnValue(undefined);
        vi.stubGlobal('APP', { API: { notifyScreenSharingStatusChanged: mocks.notifyScreenSharingStatusChanged } });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('restores noise suppression after stopping a video+audio share and emits stop before restore', async () => {
        const { actions, dispatch, getState, setEffect, state } = makeStore(false, false, true);
        const videoTrack = { getType: () => MEDIA_TYPE.VIDEO, sourceType: 'tab' };
        const audioTrack = { dispose: vi.fn(() => Promise.resolve()), getType: () => MEDIA_TYPE.AUDIO, on: vi.fn() };

        mocks.createLocalTracksF.mockResolvedValueOnce([ videoTrack, audioTrack ]);
        await toggleScreensharing(true, false)(dispatch, getState);

        expect(state['features/noise-suppression'].enabled).toBe(false);
        expect(state['features/screen-share'].nsEnabledBeforeShare).toBe(true);

        actions.length = 0;
        let resolveRestore!: () => void;
        const origDispatch = dispatch;
        const wrappedDispatch = ((action: any) => {
            if (action.type === 'SET_NOISE_SUPPRESSION_ENABLED' && action.enabled) {
                return new Promise<void>(resolve => {
                    resolveRestore = () => {
                        origDispatch(action);
                        resolve();
                    };
                });
            }

            return origDispatch(action);
        }) as IStore['dispatch'];

        const stopPromise = toggleScreensharing(false, false)(wrappedDispatch, getState);

        await vi.waitFor(() => {
            expect(mocks.notifyScreenSharingStatusChanged).toHaveBeenCalledWith(false, {});
        });
        expect(setEffect).toHaveBeenLastCalledWith(undefined);
        expect(audioTrack.dispose).toHaveBeenCalledTimes(1);

        resolveRestore();
        await stopPromise;

        expect(state['features/noise-suppression'].enabled).toBe(true);
        expect(state['features/screen-share'].nsEnabledBeforeShare).toBe(false);
    });

    it('preserves nsEnabledBeforeShare and disposes old desktopAudioTrack on a second share', async () => {
        const { dispatch, getState, state } = makeStore(false, false, true);
        const track1 = { dispose: vi.fn(() => Promise.resolve()), getType: () => MEDIA_TYPE.AUDIO, on: vi.fn() };
        const track2 = { dispose: vi.fn(() => Promise.resolve()), getType: () => MEDIA_TYPE.AUDIO, on: vi.fn() };

        mocks.createLocalTracksF.mockResolvedValueOnce([ { getType: () => MEDIA_TYPE.VIDEO }, track1 ]);
        await toggleScreensharing(true, false)(dispatch, getState);

        mocks.createLocalTracksF.mockResolvedValueOnce([ { getType: () => MEDIA_TYPE.VIDEO }, track2 ]);
        await toggleScreensharing(true, false)(dispatch, getState);

        expect(track1.dispose).toHaveBeenCalledTimes(1);
        expect(state['features/screen-share'].nsEnabledBeforeShare).toBe(true);
        expect(state['features/screen-share'].desktopAudioTrack).toBe(track2);

        await toggleScreensharing(false, false)(dispatch, getState);

        expect(track2.dispose).toHaveBeenCalledTimes(1);
        expect(state['features/noise-suppression'].enabled).toBe(true);
    });

    it('completes stop cleanup and restores noise suppression when setEffect(undefined) rejects', async () => {
        const { dispatch, getState, setEffect, state } = makeStore(false, false, true);
        const audioTrack = { dispose: vi.fn(() => Promise.resolve()), getType: () => MEDIA_TYPE.AUDIO, on: vi.fn() };

        mocks.createLocalTracksF.mockResolvedValueOnce([
            { dispose: vi.fn(), getType: () => MEDIA_TYPE.VIDEO },
            audioTrack
        ]);
        await toggleScreensharing(undefined, true)(dispatch, getState);

        setEffect.mockRejectedValueOnce(new Error('setEffect already in progress!'));
        await toggleScreensharing(undefined, true)(dispatch, getState);

        expect(audioTrack.dispose).toHaveBeenCalledTimes(1);
        expect(state['features/screen-share'].desktopAudioTrack).toBeNull();
        expect(state['features/screen-share'].isSharingAudio).toBe(false);
        expect(state['features/noise-suppression'].enabled).toBe(true);
    });
});
