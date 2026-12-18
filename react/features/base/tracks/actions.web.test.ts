import { AnyAction } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState, IStore } from '../../app/types';
import { LOCAL_PARTICIPANT_MODERATION_NOTIFICATION } from '../../av-moderation/actionTypes';
import { MEDIA_TYPE as AVM_MEDIA_TYPE } from '../../av-moderation/constants';
import { SET_SCREENSHARE_TRACKS, SET_SCREEN_AUDIO_SHARE_STATE } from '../../screen-share/actionTypes';
import { startAudioScreenShareFlow } from '../../screen-share/actions.web';
import { SET_SCREENSHARE_MUTED } from '../media/actionTypes';

import { toggleScreensharing } from './actions.web';

const mocks = vi.hoisted(() => ({
    createLocalTracksF: vi.fn(),
    getLocalDesktopTrack: vi.fn(),
    getLocalJitsiAudioTrack: vi.fn(),
    notifyScreenSharingStatusChanged: vi.fn()
}));

vi.mock('../../../../modules/UI/UIErrors', () => ({}));
vi.mock('../../av-moderation/actions', () => ({
    showModeratedNotification: (mediaType: string) => ({ type: LOCAL_PARTICIPANT_MODERATION_NOTIFICATION, mediaType })
}));
vi.mock('../../breakout-rooms/functions', () => ({}));
vi.mock('../../noise-suppression/actions', () => ({}));
vi.mock('../../notifications/actions', () => ({}));
vi.mock('../../remote-control/actions', () => ({ stopReceiver: () => ({ type: 'STOP_RECEIVER' }) }));
vi.mock('../../screen-share/components/web/ShareAudioDialog', () => ({ default: {} }));
vi.mock('../../screen-share/components/web/ShareScreenWarningDialog', () => ({ default: {} }));
vi.mock('../../screen-share/logger', () => ({ default: {} }));
vi.mock('../../screenshot-capture/actions', () => ({
    toggleScreenshotCaptureSummary: () => ({ type: 'STOP_SCREENSHOT_CAPTURE' })
}));
vi.mock('../../screenshot-capture/functions', () => ({ isScreenshotCaptureEnabled: () => false }));
vi.mock('../../settings/actions.web', () => ({}));
vi.mock('../../stream-effects/audio-mixer/AudioMixerEffect', () => ({}));
vi.mock('../conference/functions', () => ({
    getCurrentConference: (state: IReduxState) => state['features/base/conference'].conference
}));
vi.mock('../devices/actions.web', () => ({}));
vi.mock('../dialog/actions', () => ({}));
vi.mock('../environment/environment', () => ({}));
vi.mock('../environment/utils', () => ({}));
vi.mock('../lib-jitsi-meet', () => ({ browser: { isElectron: () => false }, JitsiTrackErrors: {}, JitsiTrackEvents: {} }));
vi.mock('../lib-jitsi-meet/functions.any', () => ({}));
vi.mock('../media/actions', () => ({
    setScreenshareMuted: (muted: boolean) => ({ type: SET_SCREENSHARE_MUTED, muted })
}));
vi.mock('../participants/functions', () => ({ isLocalParticipantModerator: () => false }));
vi.mock('../settings/actions', () => ({}));
vi.mock('../settings/functions.web', () => ({ shouldHideShareAudioHelper: () => true }));
vi.mock('../util/helpers', () => ({}));
vi.mock('./actions.any', () => ({ addLocalTrack: () => ({ type: 'ADD_LOCAL_TRACK' }) }));
vi.mock('./components/web/AllowToggleCameraDialog', () => ({ default: {} }));
vi.mock('./functions.web', () => ({
    createLocalTracksF: mocks.createLocalTracksF,
    getLocalDesktopTrack: mocks.getLocalDesktopTrack,
    getLocalJitsiAudioTrack: mocks.getLocalJitsiAudioTrack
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
    const desktopAudioTrack = { dispose: vi.fn() };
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

    it.each([ undefined, true ])('blocks a new share with enabled=%s when moderated', async enabled => {
        const { actions, dispatch, getState } = makeStore();

        await toggleScreensharing(enabled, true)(dispatch, getState);
        expect(actions).toContainEqual({ type: LOCAL_PARTICIPANT_MODERATION_NOTIFICATION,
            mediaType: AVM_MEDIA_TYPE.DESKTOP });
        expect(mocks.createLocalTracksF).not.toHaveBeenCalled();
    });

    it('starts a video share normally when moderation is disabled', async () => {
        const { dispatch, getState } = makeStore(false, false);

        mocks.createLocalTracksF.mockResolvedValueOnce([ { getType: () => 'video', sourceType: 'screen' } ]);
        await toggleScreensharing()(dispatch, getState);

        expect(mocks.createLocalTracksF).toHaveBeenCalledTimes(1);
        expect(mocks.notifyScreenSharingStatusChanged).toHaveBeenCalledWith(true, { sourceType: 'screen' });
    });
});
