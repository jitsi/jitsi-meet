import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { registered, reducers } = vi.hoisted(() => {
    return {
        registered: {
            listeners: [] as Array<{ listener: Function; selector: Function; }>,
            middlewares: [] as Array<Function>
        },
        reducers: {} as Record<string, Function>
    };
});

// Imports the connection and the WebRTC library, which cannot load here. Same selector as media-connectivity's test.
vi.mock('../base/conference/functions', () => ({
    getCurrentConference: (state: any) => state['features/base/conference'].conference
}));
vi.mock('../base/redux/StateListenerRegistry', () => ({
    default: {
        register: (selector: Function, listener: Function) => registered.listeners.push({ listener, selector })
    }
}));
vi.mock('../base/redux/MiddlewareRegistry', () => ({
    default: {
        register: (middleware: Function) => registered.middlewares.push(middleware)
    }
}));
vi.mock('../base/redux/PersistenceRegistry', () => ({
    default: {
        register: vi.fn()
    }
}));
vi.mock('../base/redux/ReducerRegistry', () => ({
    default: {
        register: (name: string, reducer: Function) => {
            reducers[name] = reducer;
        }
    }
}));
vi.mock('../noise-suppression/actions', () => ({
    setNoiseSuppressionEnabledState: (enabled: boolean) => ({
        type: 'SET_NOISE_SUPPRESSION_ENABLED',
        enabled
    })
}));
vi.mock('./actions', async () => {
    const types = await vi.importActual<typeof import('./actionTypes')>('./actionTypes');

    return {
        setNsEnabledBeforeShare: (nsEnabledBeforeShare: boolean) => {
            return { type: types.SET_NS_ENABLED_BEFORE_SHARE, nsEnabledBeforeShare };
        },
        setScreenAudioShareState: (isSharingAudio: boolean) => {
            return { type: types.SET_SCREEN_AUDIO_SHARE_STATE, isSharingAudio };
        },
        setScreenshareAudioTrack: (desktopAudioTrack: any) => {
            return { type: types.SET_SCREENSHARE_TRACKS, desktopAudioTrack };
        }
    };
});
vi.mock('./functions', () => ({
    isScreenVideoShared: (state: any) => state.testVideoShared
}));
vi.mock('./logger', () => ({ default: { debug: vi.fn(), warn: vi.fn() } }));

import { APP_WILL_MOUNT } from '../base/app/actionTypes';
import { CONNECTION_DISCONNECTED } from '../base/connection/actionTypes';
import { SCREENSHARE_MUTISM_AUTHORITY } from '../base/media/constants';

import { SET_NS_ENABLED_BEFORE_SHARE, SET_SCREENSHARE_TRACKS, SET_SCREEN_AUDIO_SHARE_STATE } from './actionTypes';
import logger from './logger';
import './middleware';
import './reducer';

const MAIN = { id: 'main' };
const BREAKOUT = { id: 'breakout' };

/**
 * Creates a fake desktop audio track whose dispose() resolves like JitsiLocalTrack#dispose.
 *
 * @param {Function} dispose - Optional dispose implementation.
 * @returns {Object}
 */
function createTrack(dispose = vi.fn(() => Promise.resolve())) {
    return { dispose };
}

/**
 * Creates a store with the real screen-share reducer, starting from a conference that was just left.
 *
 * @param {Object} options - The initial state.
 * @returns {Object}
 */
function createStore(options: {
    authRequired?: any; desktopAudioTrack?: any; error?: any; isSharingAudio?: boolean;
    largeVideoParticipantId?: string; nsEnabledBeforeShare?: boolean; screenshareMuted?: number; videoShared?: boolean;
} = {}) {
    const {
        authRequired,
        desktopAudioTrack,
        error,
        isSharingAudio,
        largeVideoParticipantId = 'local',
        nsEnabledBeforeShare,
        videoShared = false
    } = options;
    const { screenshareMuted = videoShared ? 0 : SCREENSHARE_MUTISM_AUTHORITY.USER } = options;
    let state: any = {
        'features/base/conference': { authRequired, error },
        'features/base/media': { screenshare: { muted: screenshareMuted } },
        'features/base/participants': { local: { id: 'local' } },
        'features/large-video': { participantId: largeVideoParticipantId },
        'features/screen-share': { desktopAudioTrack, isSharingAudio, nsEnabledBeforeShare },
        testVideoShared: videoShared
    };
    const dispatch = vi.fn((action: any) => {
        state = {
            ...state,
            'features/screen-share': reducers['features/screen-share'](state['features/screen-share'], action)
        };

        return action;
    });

    return {
        dispatch,
        getState: () => state
    };
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

describe('screen-share conference cleanup', () => {
    // Without the cleanup (upstream before this fix) nothing is registered: the tests then fail on their assertions.
    const { listener, selector } = registered.listeners[0] ?? { listener: () => undefined, selector: () => undefined };
    let API: Record<string, any>;

    beforeEach(() => {
        API = {
            notifyAudioOrVideoSharingToggled: vi.fn(),
            notifyScreenSharingStatusChanged: vi.fn()
        };
        (globalThis as any).APP = { API };
    });

    afterEach(() => {
        delete (globalThis as any).APP;
        vi.clearAllMocks();
    });

    it('disposes of the desktop audio track and clears it when the conference is left', async () => {
        const track = createTrack();
        const store = createStore({ desktopAudioTrack: track, videoShared: true });

        listener(undefined, store, MAIN);

        // Cleared synchronously, before the next conference can create a microphone track that mixes it in.
        expect(store.getState()['features/screen-share'].desktopAudioTrack).toBeNull();
        expect(store.dispatch).toHaveBeenCalledWith({ type: SET_SCREENSHARE_TRACKS, desktopAudioTrack: null });

        await flush();

        expect(track.dispose).toHaveBeenCalledTimes(1);
    });

    it('reports the end of a video share to the external API once', () => {
        const store = createStore({ desktopAudioTrack: createTrack(), videoShared: true });

        listener(undefined, store, MAIN);

        expect(API.notifyScreenSharingStatusChanged).toHaveBeenCalledTimes(1);
        expect(API.notifyScreenSharingStatusChanged).toHaveBeenCalledWith(false, {});
    });

    it('reports the end of a video share started in low-bandwidth mode', () => {
        // Starting a share clears only the USER authority, so low-bandwidth mode stays set while it runs.
        const store = createStore({
            desktopAudioTrack: createTrack(),
            screenshareMuted: SCREENSHARE_MUTISM_AUTHORITY.LOW_BANDWIDTH_MODE,
            videoShared: true
        });

        listener(undefined, store, MAIN);

        expect(API.notifyScreenSharingStatusChanged).toHaveBeenCalledTimes(1);
        expect(API.notifyScreenSharingStatusChanged).toHaveBeenCalledWith(false, {});
    });

    it.each([
        [ 'explicit stop', SCREENSHARE_MUTISM_AUTHORITY.USER ],
        [
            'explicit stop in low-bandwidth mode',

            // eslint-disable-next-line no-bitwise
            SCREENSHARE_MUTISM_AUTHORITY.USER | SCREENSHARE_MUTISM_AUTHORITY.LOW_BANDWIDTH_MODE
        ]
    ])('leaves the stop event to an %s that already began', async (_, screenshareMuted) => {
        // The explicit stop mutes the screenshare in base/media at once, the track itself later.
        const track = createTrack();
        const store = createStore({ desktopAudioTrack: track, screenshareMuted, videoShared: true });

        listener(undefined, store, MAIN);
        await flush();

        expect(API.notifyScreenSharingStatusChanged).not.toHaveBeenCalled();
        expect(store.getState()['features/screen-share'].desktopAudioTrack).toBeNull();
        expect(track.dispose).toHaveBeenCalledTimes(1);
    });

    it('ends an audio-only share and reports it once', () => {
        const store = createStore({ desktopAudioTrack: createTrack(), isSharingAudio: true });
        const middleware = registered.middlewares[0](store);

        // Route the dispatches through the middleware, as the real store does.
        store.dispatch.mockImplementation(middleware((action: any) => {
            const state = store.getState();

            state['features/screen-share'] = reducers['features/screen-share'](state['features/screen-share'], action);

            return action;
        }));

        listener(undefined, store, MAIN);

        expect(store.getState()['features/screen-share'].isSharingAudio).toBe(false);
        expect(API.notifyAudioOrVideoSharingToggled).toHaveBeenCalledTimes(1);
        expect(API.notifyAudioOrVideoSharingToggled).toHaveBeenCalledWith('audio', 'stop', 'local');
        expect(API.notifyScreenSharingStatusChanged).not.toHaveBeenCalled();

        // The explicit stop that was running finishes later and dispatches the stop again: no second event.
        store.dispatch({ type: SET_SCREEN_AUDIO_SHARE_STATE, isSharingAudio: false });

        expect(API.notifyAudioOrVideoSharingToggled).toHaveBeenCalledTimes(1);
    });

    it('reports a repeated stop of an audio-only share once', () => {
        const store = createStore({ isSharingAudio: true });
        const dispatch = registered.middlewares[0](store)((action: any) => store.dispatch(action));

        dispatch({ type: SET_SCREEN_AUDIO_SHARE_STATE, isSharingAudio: false });
        dispatch({ type: SET_SCREEN_AUDIO_SHARE_STATE, isSharingAudio: false });

        expect(API.notifyAudioOrVideoSharingToggled).toHaveBeenCalledTimes(1);
        expect(API.notifyAudioOrVideoSharingToggled).toHaveBeenCalledWith('audio', 'stop', 'local');
    });

    it('does nothing while the conference stays the same', () => {
        const track = createTrack();
        const store = createStore({ desktopAudioTrack: track, isSharingAudio: true, videoShared: true });

        listener(MAIN, store, undefined);
        listener(BREAKOUT, store, MAIN);

        expect(store.dispatch).not.toHaveBeenCalled();
        expect(track.dispose).not.toHaveBeenCalled();
        expect(API.notifyScreenSharingStatusChanged).not.toHaveBeenCalled();
    });

    it('is keyed on the conference, not on the tracks, so switching the microphone during a share keeps it', () => {
        const conferenceState = { conference: MAIN };
        const before = {
            'features/base/conference': conferenceState,
            'features/base/tracks': [ { local: true, mediaType: 'audio', jitsiTrack: { id: 'mic1' } } ]
        };
        const after = {
            ...before,
            'features/base/tracks': [ { local: true, mediaType: 'audio', jitsiTrack: { id: 'mic2' } } ]
        };

        // The registry calls the listener only when the selection changes: the desktop audio stays for the new
        // microphone to mix in.
        expect(selector(after)).toBe(selector(before));
        expect(selector(after)).toBe(MAIN);
    });

    it.each([
        [ 'authentication is required', { authRequired: MAIN } ],
        [ 'the conference failed', { error: new Error('conference.failed') } ]
    ])('keeps the share when %s, like the local tracks', (_, options) => {
        const track = createTrack();
        const store = createStore({ ...options, desktopAudioTrack: track, isSharingAudio: true, videoShared: true });

        listener(undefined, store, MAIN);

        expect(store.dispatch).not.toHaveBeenCalled();
        expect(track.dispose).not.toHaveBeenCalled();
        expect(API.notifyScreenSharingStatusChanged).not.toHaveBeenCalled();
    });

    it('does nothing when an explicit stop already cleaned up', () => {
        const store = createStore();

        listener(undefined, store, MAIN);

        expect(store.dispatch).not.toHaveBeenCalled();
        expect(API.notifyScreenSharingStatusChanged).not.toHaveBeenCalled();
    });

    it('cleans up only once when it runs again', async () => {
        const track = createTrack();
        const store = createStore({ desktopAudioTrack: track, isSharingAudio: true });

        listener(undefined, store, MAIN);
        listener(undefined, store, BREAKOUT);
        await flush();

        expect(track.dispose).toHaveBeenCalledTimes(1);
        expect(store.dispatch).toHaveBeenCalledTimes(2);
    });

    it.each([
        [ 'rejects', () => Promise.reject(new Error('dispose failed')) ],
        [ 'throws', () => {
            throw new Error('dispose failed');
        } ]
    ])('still resets the state when dispose %s', async (_, dispose) => {
        const store = createStore({ desktopAudioTrack: createTrack(vi.fn(dispose)), isSharingAudio: true });

        listener(undefined, store, MAIN);
        await flush();

        expect(store.getState()['features/screen-share']).toEqual({ desktopAudioTrack: null, isSharingAudio: false });
        expect(logger.warn).toHaveBeenCalledWith('Failed to dispose of the desktop audio track', expect.any(Error));
    });

    it('reports the local participant ID even when large-video has another participant or is unset', () => {
        for (const largeVideoParticipantId of [ 'remote-user', undefined ]) {
            const store = createStore({ largeVideoParticipantId });
            const dispatch = registered.middlewares[0](store)((action: any) => {
                const state = store.getState();

                state['features/screen-share'] = reducers['features/screen-share'](
                    state['features/screen-share'], action);

                return action;
            });

            dispatch({ type: SET_SCREEN_AUDIO_SHARE_STATE, isSharingAudio: true });
            dispatch({ type: SET_SCREEN_AUDIO_SHARE_STATE, isSharingAudio: false });

            expect(API.notifyAudioOrVideoSharingToggled).toHaveBeenNthCalledWith(1, 'audio', 'playing', 'local');
            expect(API.notifyAudioOrVideoSharingToggled).toHaveBeenNthCalledWith(2, 'audio', 'stop', 'local');
            API.notifyAudioOrVideoSharingToggled.mockClear();
        }
    });

    it('restores noise suppression when leaving a conference mid-share', () => {
        const store = createStore({ desktopAudioTrack: createTrack(), isSharingAudio: true, nsEnabledBeforeShare: true });

        listener(undefined, store, MAIN);

        expect(store.dispatch).toHaveBeenCalledWith({ type: 'SET_NOISE_SUPPRESSION_ENABLED', enabled: true });
        expect(store.dispatch).toHaveBeenCalledWith({ type: SET_NS_ENABLED_BEFORE_SHARE, nsEnabledBeforeShare: false });
    });

    it('restores noise suppression on CONNECTION_DISCONNECTED and APP_WILL_MOUNT', () => {
        const track = createTrack();
        const store = createStore({ desktopAudioTrack: track, isSharingAudio: true, nsEnabledBeforeShare: true });
        const dispatch = registered.middlewares[0](store)((action: any) => store.dispatch(action));

        dispatch({ type: CONNECTION_DISCONNECTED });

        expect(store.dispatch).toHaveBeenCalledWith({ type: 'SET_NOISE_SUPPRESSION_ENABLED', enabled: true });
        expect(store.dispatch).toHaveBeenCalledWith({ type: SET_NS_ENABLED_BEFORE_SHARE, nsEnabledBeforeShare: false });
        expect(track.dispose).toHaveBeenCalledTimes(1);

        const crashStore = createStore({ nsEnabledBeforeShare: true });
        const crashDispatch = registered.middlewares[0](crashStore)((action: any) => crashStore.dispatch(action));

        crashDispatch({ type: APP_WILL_MOUNT });

        expect(crashStore.dispatch).toHaveBeenCalledWith({ type: 'SET_NOISE_SUPPRESSION_ENABLED', enabled: true });
        expect(crashStore.dispatch).toHaveBeenCalledWith({
            type: SET_NS_ENABLED_BEFORE_SHARE,
            nsEnabledBeforeShare: false
        });
    });
});
