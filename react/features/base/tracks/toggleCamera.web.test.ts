import { describe, expect, it, vi } from 'vitest';

import { IStore } from '../../app/types';

import { toggleCamera } from './actions.web';

const mocks = vi.hoisted(() => ({
    createLocalTrack: vi.fn(),
    getLocalVideoTrack: vi.fn(),
    replaceLocalTrack: vi.fn((oldTrack: unknown, newTrack: unknown) => ({ type: 'REPLACE', oldTrack, newTrack }))
}));

vi.mock('../../../../modules/UI/UIErrors', () => ({ AUDIO_ONLY_SCREEN_SHARE_NO_TRACK: 'no-track' }));
vi.mock('../../av-moderation/actions', () => ({ showModeratedNotification: vi.fn() }));
vi.mock('../../av-moderation/functions', () => ({ shouldShowModeratedNotification: vi.fn() }));
vi.mock('../../noise-suppression/actions', () => ({ setNoiseSuppressionEnabled: vi.fn() }));
vi.mock('../../notifications/actions', () => ({ showErrorNotification: vi.fn(), showNotification: vi.fn() }));
vi.mock('../../remote-control/actions', () => ({ stopReceiver: vi.fn() }));
vi.mock('../../screen-share/actions', () => ({ setScreenAudioShareState: vi.fn(), setScreenshareAudioTrack: vi.fn() }));
vi.mock('../../screen-share/functions', () => ({ isAudioOnlySharing: vi.fn(), isScreenVideoShared: vi.fn() }));
vi.mock('../../screenshot-capture/actions', () => ({ toggleScreenshotCaptureSummary: vi.fn() }));
vi.mock('../../screenshot-capture/functions', () => ({ isScreenshotCaptureEnabled: vi.fn() }));
vi.mock('../../settings/actions.web', () => ({ setAudioSettings: vi.fn() }));
vi.mock('../../stream-effects/audio-mixer/AudioMixerEffect', () => ({ AudioMixerEffect: vi.fn() }));
vi.mock('../conference/functions', () => ({ getCurrentConference: vi.fn() }));
vi.mock('../devices/actions.web', () => ({ notifyCameraError: vi.fn(), notifyMicError: vi.fn() }));
vi.mock('../dialog/actions', () => ({ openDialog: vi.fn() }));
vi.mock('../lib-jitsi-meet', () => ({ JitsiTrackErrors: {}, JitsiTrackEvents: {}, browser: {} }));
vi.mock('../lib-jitsi-meet/functions.any', () => ({ createLocalTrack: mocks.createLocalTrack }));
vi.mock('../media/actions', () => ({ gumPending: vi.fn(), setScreenshareMuted: vi.fn() }));
vi.mock('./actions.any', () => ({ addLocalTrack: vi.fn(), replaceLocalTrack: mocks.replaceLocalTrack }));
vi.mock('./components/web/AllowToggleCameraDialog', () => ({ default: {} }));
vi.mock('./functions.web', () => ({
    applyAudioConstraints: vi.fn(),
    createLocalTracksF: vi.fn(),
    getLocalDesktopTrack: vi.fn(),
    getLocalJitsiAudioTrack: vi.fn(),
    getLocalJitsiAudioTrackSettings: vi.fn(),
    getLocalVideoTrack: mocks.getLocalVideoTrack,
    isToggleCameraEnabled: vi.fn()
}));
vi.mock('./logger', () => ({ default: { error: vi.fn(), log: vi.fn() } }));

/**
 * Builds a store that records every dispatched plain action.
 *
 * @returns {Object}
 */
function makeStore() {
    const actions: { type: string; }[] = [];
    const getState = () => ({ 'features/base/settings': { localFlipX: true }, 'features/base/tracks': [] }) as unknown as ReturnType<IStore['getState']>;
    const dispatch = ((action: any) => {
        if (typeof action === 'function') {
            return action(dispatch, getState);
        }
        actions.push(action);

        return action;
    }) as IStore['dispatch'];

    return { actions, dispatch, getState };
}

describe('toggleCamera', () => {
    it('swaps to the other camera without touching the settings', async () => {
        const oldTrack = { getCameraFacingMode: () => 'user' };
        const newTrack = { id: 'new' };
        const { actions, dispatch, getState } = makeStore();

        mocks.getLocalVideoTrack.mockReturnValue({ jitsiTrack: oldTrack });
        mocks.createLocalTrack.mockResolvedValue(newTrack);

        await toggleCamera()(dispatch, getState);

        expect(mocks.createLocalTrack).toHaveBeenCalledExactlyOnceWith('video', null, null, { facingMode: 'environment' });
        expect(mocks.replaceLocalTrack).toHaveBeenNthCalledWith(1, oldTrack, null);
        expect(mocks.replaceLocalTrack).toHaveBeenNthCalledWith(2, null, newTrack);
        expect(actions.some(action => action.type.includes('SETTINGS'))).toBe(false);
    });
});
