import { AnyAction } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState, IStore } from '../../app/types';
import { LOCAL_PARTICIPANT_MODERATION_NOTIFICATION } from '../../av-moderation/actionTypes';
import { MEDIA_TYPE as AVM_MEDIA_TYPE } from '../../av-moderation/constants';
import { SET_SCREENSHARE_TRACKS, SET_SCREEN_AUDIO_SHARE_STATE } from '../../screen-share/actionTypes';
import { startAudioScreenShareFlow } from '../../screen-share/actions.web';
import { AudioMixerEffect } from '../../stream-effects/audio-mixer/AudioMixerEffect';
import { SET_SCREENSHARE_MUTED } from '../media/actionTypes';
import { CAMERA_FACING_MODE, MEDIA_TYPE } from '../media/constants';
import { SETTINGS_UPDATED } from '../settings/actionTypes';

import { toggleCamera, toggleScreensharing } from './actions.web';

const mocks = vi.hoisted(() => ({
    createLocalTrack: vi.fn(),
    createLocalTracksF: vi.fn(),
    getLocalDesktopTrack: vi.fn(),
    getLocalJitsiAudioTrack: vi.fn(),
    getLocalVideoTrack: vi.fn(),
    notifyScreenSharingStatusChanged: vi.fn()
}));

vi.mock('../../av-moderation/actions', () => ({
    showModeratedNotification: (mediaType: string) => ({ type: LOCAL_PARTICIPANT_MODERATION_NOTIFICATION, mediaType })
}));
vi.mock('../../noise-suppression/actions', () => ({
    setNoiseSuppressionEnabled: () => ({ type: 'SET_NOISE_SUPPRESSION_ENABLED' })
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
vi.mock('../lib-jitsi-meet/functions.any', () => ({ createLocalTrack: mocks.createLocalTrack }));
vi.mock('../media/actions', () => ({
    setScreenshareMuted: (muted: boolean) => ({ type: SET_SCREENSHARE_MUTED, muted })
}));
vi.mock('../participants/functions', () => ({ isLocalParticipantModerator: () => false }));
vi.mock('../settings/functions.web', () => ({ shouldHideShareAudioHelper: () => true }));
vi.mock('./actions.any', () => ({
    addLocalTrack: () => ({ type: 'ADD_LOCAL_TRACK' }),
    replaceLocalTrack: (_oldTrack: Object | null, newTrack: Object | null) => ({ type: 'REPLACE_LOCAL_TRACK', newTrack })
}));
vi.mock('./components/web/AllowToggleCameraDialog', () => ({ default: {} }));
vi.mock('./functions.web', () => ({
    createLocalTracksF: mocks.createLocalTracksF,
    getLocalDesktopTrack: mocks.getLocalDesktopTrack,
    getLocalJitsiAudioTrack: mocks.getLocalJitsiAudioTrack,
    getLocalVideoTrack: mocks.getLocalVideoTrack
}));
vi.mock('./logger', () => ({ default: {} }));

/**
 * Builds a store with an optional active audio-only share and desktop moderation enabled.
 *
 * @param {boolean} isSharingAudio - Whether an audio-only sharing session is active.
 * @param {boolean} desktopModerationEnabled - Whether the moderator restricts starting shares.
 * @returns {Object}
 */
function makeStore(isSharingAudio = false, desktopModerationEnabled = true) {
    const desktopAudioTrack = { dispose: vi.fn(), getType: () => MEDIA_TYPE.AUDIO, on: vi.fn() };
    const setEffect = vi.fn();
    const state = {
        'features/av-moderation': { desktopModerationEnabled, desktopUnmuteApproved: false },
        'features/base/conference': { conference: {} },
        'features/base/config': {},
        'features/base/low-bandwidth-mode': {},
        'features/base/tracks': [],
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

    it('allows the toolbar to stop an active audio-only share under moderation', () => {
        const { actions, desktopAudioTrack, dispatch, getState, setEffect, state } = makeStore(true);

        startAudioScreenShareFlow()(dispatch, getState);

        expect(setEffect).toHaveBeenCalledExactlyOnceWith(undefined);
        expect(desktopAudioTrack.dispose).toHaveBeenCalledTimes(1);
        expect(state['features/screen-share']).toEqual({ desktopAudioTrack: null, isSharingAudio: false });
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

describe('toggleCamera', () => {
    it.each([ true, false ])('keeps localFlipX=%s for the front camera after using the rear one', async localFlipX => {
        const settings = { localFlipX };
        const state = { 'features/base/settings': settings, 'features/base/tracks': [] } as unknown as IReduxState;
        const dispatch = ((action: AnyAction) => {
            if (action.type === SETTINGS_UPDATED) {
                Object.assign(settings, action.settings);
            } else if (action.newTrack) {
                mocks.getLocalVideoTrack.mockReturnValue({ jitsiTrack: action.newTrack });
            }
        }) as IStore['dispatch'];
        const createCamera = (facingMode: string) => {
            return { getCameraFacingMode: () => facingMode };
        };

        mocks.getLocalVideoTrack.mockReturnValue({ jitsiTrack: createCamera(CAMERA_FACING_MODE.USER) });
        mocks.createLocalTrack.mockImplementation((_type, _deviceId, _timeout, options) =>
            Promise.resolve(createCamera(options.facingMode)));

        await toggleCamera()(dispatch, () => state);
        expect(mocks.createLocalTrack.mock.lastCall?.[3]).toEqual({ facingMode: CAMERA_FACING_MODE.ENVIRONMENT });
        expect(settings.localFlipX).toBe(false);

        await toggleCamera()(dispatch, () => state);
        expect(mocks.createLocalTrack.mock.lastCall?.[3]).toEqual({ facingMode: CAMERA_FACING_MODE.USER });
        expect(settings.localFlipX).toBe(localFlipX);
    });
});
