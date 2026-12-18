import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MEDIA_TYPE, VIDEO_TYPE } from '../media/constants';

type NextFn = (action: unknown) => unknown;
type MiddlewareFn = (store: { dispatch: Function; getState: Function; }) => (next: NextFn) => NextFn;

const mocks = vi.hoisted(() => {
    return {
        registeredMiddleware: undefined as MiddlewareFn | undefined,
        setScreenshareMuted: vi.fn((muted: boolean) => ({ muted, type: 'SET_SCREENSHARE_MUTED' })),
        setVideoMuteStatus: vi.fn(),
        updateAudioIconEnabled: vi.fn()
    };
});

vi.mock('../../analytics/functions', () => ({}));
vi.mock('../../device-permissions/actions.web', () => ({ explainBeforePrompt: vi.fn() }));
vi.mock('../../notifications/actions', () => ({ hideNotification: vi.fn() }));
vi.mock('../../prejoin/functions', () => ({ isPrejoinPageVisible: vi.fn() }));
vi.mock('../../settings/actions.web', () => ({ setAudioSettings: vi.fn() }));
vi.mock('../conference/functions', () => ({}));
vi.mock('../devices/actions.web', () => ({ getAvailableDevices: vi.fn() }));
vi.mock('../environment/environment', () => ({}));
vi.mock('../lib-jitsi-meet', () => ({
    JitsiTrackErrors: {},
    JitsiTrackEvents: {},
    JitsiTrackStreamingStatus: {}
}));
vi.mock('../media/actions', () => ({
    gumPending: vi.fn(),
    setScreenshareMuted: mocks.setScreenshareMuted
}));
vi.mock('../participants/functions', () => ({}));
vi.mock('../redux/MiddlewareRegistry', () => ({
    default: {
        register: (middleware: MiddlewareFn) => {
            mocks.registeredMiddleware = middleware;
        }
    }
}));
vi.mock('./actions', () => ({}));
vi.mock('./actions.web', () => ({
    createLocalTracksA: vi.fn(),
    showNoDataFromSourceError: vi.fn(),
    toggleScreensharing: vi.fn(),
    trackMuteUnmuteFailed: vi.fn(),
    trackNoDataFromSourceNotificationInfoChanged: vi.fn()
}));
vi.mock('./functions', () => ({}));
vi.mock('./functions.web', () => ({
    getLocalJitsiAudioTrackSettings: vi.fn(),
    getLocalTrack: vi.fn(),
    getTrackByJitsiTrack: vi.fn(),
    isUserInteractionRequiredForUnmute: vi.fn(),
    logTracksForParticipant: vi.fn(),
    setTrackMuted: vi.fn()
}));
vi.mock('./logger', () => ({ default: {} }));
vi.mock('./middleware.any', () => ({}));
vi.mock('./subscriber.web', () => ({}));

import { trackMuteUnmuteFailed } from './actions.any';
import './middleware.web';

describe('base/tracks middleware.web TRACK_MUTE_UNMUTE_FAILED', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.stubGlobal('APP', {
            conference: {
                setVideoMuteStatus: mocks.setVideoMuteStatus,
                updateAudioIconEnabled: mocks.updateAudioIconEnabled
            }
        });
    });

    it('reverts screenshare muted state to false when muting desktop track fails', () => {
        const dispatch = vi.fn((action: unknown) => action);
        const getState = vi.fn(() => ({}));
        const next = vi.fn((action: unknown) => action);
        const desktopTrack = {
            jitsiTrack: {
                getType: () => MEDIA_TYPE.VIDEO,
                getVideoType: () => VIDEO_TYPE.DESKTOP
            }
        };

        mocks.registeredMiddleware!({ dispatch, getState })(next)(
            trackMuteUnmuteFailed(desktopTrack, true)
        );

        expect(mocks.setScreenshareMuted).toHaveBeenCalledTimes(1);
        expect(mocks.setScreenshareMuted).toHaveBeenCalledWith(false);
        expect(dispatch).toHaveBeenCalledWith({ muted: false, type: 'SET_SCREENSHARE_MUTED' });
    });

    it('reverts screenshare muted state to true when unmuting desktop track fails', () => {
        const dispatch = vi.fn((action: unknown) => action);
        const getState = vi.fn(() => ({}));
        const next = vi.fn((action: unknown) => action);
        const desktopTrack = {
            jitsiTrack: {
                getType: () => MEDIA_TYPE.VIDEO,
                getVideoType: () => VIDEO_TYPE.DESKTOP
            }
        };

        mocks.registeredMiddleware!({ dispatch, getState })(next)(
            trackMuteUnmuteFailed(desktopTrack, false)
        );

        expect(mocks.setScreenshareMuted).toHaveBeenCalledTimes(1);
        expect(mocks.setScreenshareMuted).toHaveBeenCalledWith(true);
        expect(dispatch).toHaveBeenCalledWith({ muted: true, type: 'SET_SCREENSHARE_MUTED' });
    });

    it('updates camera mute status when muting a camera video track fails', () => {
        const dispatch = vi.fn((action: unknown) => action);
        const getState = vi.fn(() => ({}));
        const next = vi.fn((action: unknown) => action);
        const cameraTrack = {
            jitsiTrack: {
                getType: () => MEDIA_TYPE.VIDEO,
                getVideoType: () => VIDEO_TYPE.CAMERA
            }
        };

        mocks.registeredMiddleware!({ dispatch, getState })(next)(
            trackMuteUnmuteFailed(cameraTrack, true)
        );

        expect(mocks.setScreenshareMuted).not.toHaveBeenCalled();
        expect(mocks.setVideoMuteStatus).toHaveBeenCalledTimes(1);
    });

    it('updates audio icon when muting an audio track fails', () => {
        const dispatch = vi.fn((action: unknown) => action);
        const getState = vi.fn(() => ({}));
        const next = vi.fn((action: unknown) => action);
        const audioTrack = {
            jitsiTrack: {
                getType: () => MEDIA_TYPE.AUDIO,
                getVideoType: () => undefined
            }
        };

        mocks.registeredMiddleware!({ dispatch, getState })(next)(
            trackMuteUnmuteFailed(audioTrack, true)
        );

        expect(mocks.setScreenshareMuted).not.toHaveBeenCalled();
        expect(mocks.updateAudioIconEnabled).toHaveBeenCalledTimes(1);
    });
});
