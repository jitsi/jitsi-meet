import { beforeEach, describe, expect, it, vi } from 'vitest';

import { setScreenshareMuted } from '../media/actions';
import {
    MEDIA_TYPE,
    SCREENSHARE_MUTISM_AUTHORITY,
    VIDEO_TYPE
} from '../media/constants';
import '../media/reducer';

import { trackMuteUnmuteFailed } from './actions.any';
import './middleware.web';

type NextFn = (action: any) => any;
type MiddlewareFn = (store: { dispatch: Function; getState: Function; }) => (next: NextFn) => NextFn;

const mocks = vi.hoisted(() => {
    return {
        mediaReducer: undefined as ((state: any, action: any) => any) | undefined,
        middlewares: [] as MiddlewareFn[],
        setTrackMuted: vi.fn(),
        setVideoMuteStatus: vi.fn(),
        updateAudioIconEnabled: vi.fn()
    };
});

vi.mock('../../analytics/functions', () => ({}));
vi.mock('../../av-moderation/functions', () => ({
    isModerationNotificationDisplayed: () => false,
    shouldShowModeratedNotification: () => false
}));
vi.mock('../../device-permissions/actions', () => ({ explainBeforePrompt: vi.fn() }));
vi.mock('../../device-permissions/actions.web', () => ({ explainBeforePrompt: vi.fn() }));
vi.mock('../../notifications/actions', () => ({
    hideNotification: vi.fn(),
    showModeratedNotification: vi.fn()
}));
vi.mock('../../prejoin/functions', () => ({ isPrejoinPageVisible: vi.fn() }));
vi.mock('../../settings/actions.web', () => ({ setAudioSettings: vi.fn() }));
vi.mock('../conference/functions', () => ({ getCurrentConference: vi.fn() }));
vi.mock('../devices/actions.web', () => ({ getAvailableDevices: vi.fn() }));
vi.mock('../environment/environment', () => ({}));
vi.mock('../lib-jitsi-meet', () => ({
    JitsiTrackErrors: {},
    JitsiTrackEvents: {},
    JitsiTrackStreamingStatus: {}
}));
vi.mock('../participants/functions', () => ({}));
vi.mock('../redux/MiddlewareRegistry', () => ({
    default: {
        register: (middleware: MiddlewareFn) => {
            mocks.middlewares.push(middleware);
        }
    }
}));
vi.mock('../redux/ReducerRegistry', () => ({
    default: {
        register: (name: string, reducer: (state: any, action: any) => any) => {
            if (name === 'features/base/media') {
                mocks.mediaReducer = reducer;
            }
        }
    }
}));
vi.mock('../redux/StateListenerRegistry', () => ({
    default: { register: vi.fn() }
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
vi.mock('./functions.any', () => ({
    getLocalTrack: (tracks: any[], mediaType: string) =>
        tracks.find(t => t.local && t.mediaType === mediaType),
    isUserInteractionRequiredForUnmute: () => false,
    setTrackMuted: mocks.setTrackMuted
}));
vi.mock('./functions.web', () => ({
    getLocalJitsiAudioTrackSettings: vi.fn(),
    getLocalTrack: vi.fn(),
    getTrackByJitsiTrack: vi.fn(),
    isUserInteractionRequiredForUnmute: () => false,
    logTracksForParticipant: vi.fn(),
    setTrackMuted: mocks.setTrackMuted
}));
vi.mock('./logger', () => ({ default: {} }));
vi.mock('./subscriber.web', () => ({}));

/**
 * Creates a mini Redux store wired with the real {@code features/base/media} reducer,
 * {@code base/tracks/middleware.any}, and {@code base/tracks/middleware.web}.
 *
 * @param {number} initialScreenshareMuted - Initial screenshare mutism bitmask.
 * @param {Object[]} tracks - Initial tracks list.
 * @returns {Object} Store helpers.
 */
function createStore(initialScreenshareMuted: number, tracks: any[]) {
    let mediaState = mocks.mediaReducer!(undefined, { type: '@@INIT' });

    mediaState = {
        ...mediaState,
        screenshare: {
            ...mediaState.screenshare,
            muted: initialScreenshareMuted
        }
    };

    const getState = () => ({
        'features/base/media': mediaState,
        'features/base/tracks': tracks
    });

    const baseDispatch = (action: any) => {
        mediaState = mocks.mediaReducer!(mediaState, action);

        return action;
    };

    const store = {
        dispatch: (_action: any): any => undefined,
        getState
    };

    const chain = mocks.middlewares.reduceRight<NextFn>(
        (next, middleware) => middleware(store)(next),
        baseDispatch
    );

    store.dispatch = (action: any): any => {
        if (typeof action === 'function') {
            return action(store.dispatch, getState);
        }

        return chain(action);
    };

    return store;
}

describe('base/tracks middleware TRACK_MUTE_UNMUTE_FAILED', () => {
    const createDesktopTrack = () => ({
        jitsiTrack: {
            getType: () => MEDIA_TYPE.VIDEO,
            getVideoType: () => VIDEO_TYPE.DESKTOP
        },
        local: true,
        mediaType: MEDIA_TYPE.SCREENSHARE
    });

    beforeEach(() => {
        vi.clearAllMocks();
        vi.stubGlobal('APP', {
            conference: {
                setVideoMuteStatus: mocks.setVideoMuteStatus,
                updateAudioIconEnabled: mocks.updateAudioIconEnabled
            }
        });
    });

    it('reverts screenshare muted state without re-driving the track when USER mute fails', async () => {
        const desktopTrack = createDesktopTrack();
        const store = createStore(0, [ desktopTrack ]);

        mocks.setTrackMuted.mockRejectedValue(new Error('mute failed'));

        store.dispatch(setScreenshareMuted(true, SCREENSHARE_MUTISM_AUTHORITY.USER));

        await vi.waitFor(() => {
            expect(store.getState()['features/base/media'].screenshare.muted).toBe(0);
        });

        expect(mocks.setTrackMuted).toHaveBeenCalledTimes(1);
        expect(mocks.setTrackMuted).toHaveBeenCalledWith(
            desktopTrack.jitsiTrack,
            true,
            expect.anything(),
            store.dispatch
        );
    });

    it('reverts screenshare muted state without re-driving the track when LOW_BANDWIDTH_MODE mute fails', async () => {
        const desktopTrack = createDesktopTrack();
        const store = createStore(0, [ desktopTrack ]);

        mocks.setTrackMuted.mockRejectedValue(new Error('mute failed'));

        store.dispatch(setScreenshareMuted(true, SCREENSHARE_MUTISM_AUTHORITY.LOW_BANDWIDTH_MODE));

        await vi.waitFor(() => {
            expect(store.getState()['features/base/media'].screenshare.muted).toBe(0);
        });

        expect(mocks.setTrackMuted).toHaveBeenCalledTimes(1);
    });

    it('preserves another authority set while a pending USER mute fails', async () => {
        const desktopTrack = createDesktopTrack();
        const store = createStore(0, [ desktopTrack ]);
        let rejectMute!: (error: Error) => void;

        mocks.setTrackMuted
            .mockImplementationOnce(() => new Promise((_resolve, reject) => {
                rejectMute = reject;
            }))
            .mockResolvedValueOnce(undefined);

        store.dispatch(setScreenshareMuted(true, SCREENSHARE_MUTISM_AUTHORITY.USER));
        expect(store.getState()['features/base/media'].screenshare.muted)
            .toBe(SCREENSHARE_MUTISM_AUTHORITY.USER);

        store.dispatch(setScreenshareMuted(true, SCREENSHARE_MUTISM_AUTHORITY.LOW_BANDWIDTH_MODE));
        expect(store.getState()['features/base/media'].screenshare.muted)
            // eslint-disable-next-line no-bitwise
            .toBe(SCREENSHARE_MUTISM_AUTHORITY.USER | SCREENSHARE_MUTISM_AUTHORITY.LOW_BANDWIDTH_MODE);

        rejectMute(new Error('mute failed'));

        await vi.waitFor(() => {
            expect(store.getState()['features/base/media'].screenshare.muted)
                .toBe(SCREENSHARE_MUTISM_AUTHORITY.LOW_BANDWIDTH_MODE);
        });

        expect(mocks.setTrackMuted).toHaveBeenCalledTimes(2);
    });

    it('restores LOW_BANDWIDTH_MODE bitmask without re-driving the track when unmute fails', async () => {
        const desktopTrack = createDesktopTrack();
        const store = createStore(SCREENSHARE_MUTISM_AUTHORITY.LOW_BANDWIDTH_MODE, [ desktopTrack ]);

        mocks.setTrackMuted.mockRejectedValue(new Error('unmute failed'));

        store.dispatch(setScreenshareMuted(false, SCREENSHARE_MUTISM_AUTHORITY.LOW_BANDWIDTH_MODE));

        await vi.waitFor(() => {
            expect(store.getState()['features/base/media'].screenshare.muted)
                .toBe(SCREENSHARE_MUTISM_AUTHORITY.LOW_BANDWIDTH_MODE);
        });

        expect(mocks.setTrackMuted).toHaveBeenCalledTimes(1);
        expect(mocks.setTrackMuted).toHaveBeenCalledWith(
            desktopTrack.jitsiTrack,
            false,
            expect.anything(),
            store.dispatch
        );
    });

    it('restores USER bitmask without re-driving the track when unmute fails', async () => {
        const desktopTrack = createDesktopTrack();
        const store = createStore(SCREENSHARE_MUTISM_AUTHORITY.USER, [ desktopTrack ]);

        mocks.setTrackMuted.mockRejectedValue(new Error('unmute failed'));

        store.dispatch(setScreenshareMuted(false, SCREENSHARE_MUTISM_AUTHORITY.USER));

        await vi.waitFor(() => {
            expect(store.getState()['features/base/media'].screenshare.muted)
                .toBe(SCREENSHARE_MUTISM_AUTHORITY.USER);
        });

        expect(mocks.setTrackMuted).toHaveBeenCalledTimes(1);
    });

    it('updates camera and audio UI status without touching screenshare state on camera/audio failure', () => {
        const store = createStore(0, []);
        const cameraTrack = {
            jitsiTrack: {
                getType: () => MEDIA_TYPE.VIDEO,
                getVideoType: () => VIDEO_TYPE.CAMERA
            }
        };
        const audioTrack = {
            jitsiTrack: {
                getType: () => MEDIA_TYPE.AUDIO,
                getVideoType: () => undefined
            }
        };

        store.dispatch(trackMuteUnmuteFailed(cameraTrack, true));
        store.dispatch(trackMuteUnmuteFailed(audioTrack, true));

        expect(mocks.setVideoMuteStatus).toHaveBeenCalledTimes(1);
        expect(mocks.updateAudioIconEnabled).toHaveBeenCalledTimes(1);
        expect(mocks.setTrackMuted).not.toHaveBeenCalled();
        expect(store.getState()['features/base/media'].screenshare.muted).toBe(0);
    });
});
