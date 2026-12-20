import { AnyAction, StoreEnhancer, compose, createStore } from 'redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { APP_WILL_MOUNT, APP_WILL_UNMOUNT } from '../base/app/actionTypes';
import { CONFERENCE_JOINED } from '../base/conference/actionTypes';
import { JitsiConferenceEvents } from '../base/lib-jitsi-meet';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import { playSound, registerSound, unregisterSound } from '../base/sounds/actions';
import { hideNotification, showNotification } from '../notifications/actions';
import { NOTIFICATION_TIMEOUT_TYPE } from '../notifications/constants';

import { setNoisyAudioInputNotificationUid } from './actions';
import { NOISY_AUDIO_INPUT_SOUND_ID } from './constants';
import './middleware';
import './reducer';
import { NOISY_AUDIO_INPUT_SOUND_FILE } from './sounds';

vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiConferenceEvents: {
        NOISY_MIC: 'conference.noisy_mic',
        TRACK_MUTE_CHANGED: 'conference.track_mute_changed'
    }
}));

vi.mock('../base/sounds/actions', () => ({
    playSound: vi.fn((id: string) => ({ type: 'PLAY_SOUND', id })),
    registerSound: vi.fn((id: string, file: string) => ({ type: 'REGISTER_SOUND', id, file })),
    unregisterSound: vi.fn((id: string) => ({ type: 'UNREGISTER_SOUND', id }))
}));

vi.mock('../notifications/actions', () => ({
    hideNotification: vi.fn((uid: string) => ({ type: 'HIDE_NOTIFICATION', uid })),
    showNotification: vi.fn((props: unknown, timeout: unknown) => ({ type: 'SHOW_NOTIFICATION', props, timeout }))
}));

interface ITrackMock {
    isAudioTrack: () => boolean;
    isLocal: () => boolean;
    isMuted: () => boolean;
}

type IConferenceHandler = (track?: ITrackMock) => void;

function createConferenceMock() {
    const handlers: Record<string, IConferenceHandler[]> = {};

    return {
        on(event: string, handler: IConferenceHandler) {
            handlers[event] = handlers[event] || [];
            handlers[event].push(handler);
        },
        emit(event: string, track?: ITrackMock) {
            (handlers[event] || []).forEach(handler => handler(track));
        }
    };
}

describe('Noise Detection Middleware Unit Tests', () => {
    const noiseDetectionReducer = ReducerRegistry._elements['features/noise-detection'];
    let showNotificationResult: { uid: string; } | undefined;

    function createTestStore(initialUid?: string) {
        const rootReducer = (
                state: Partial<IReduxState> | undefined,
                action: AnyAction
        ): Partial<IReduxState> => ({
            'features/noise-detection': noiseDetectionReducer(
                state?.['features/noise-detection'] ?? (
                    initialUid === undefined ? undefined : { noisyAudioInputNotificationUid: initialUid }
                ),
                action
            )
        });

        const dispatchedActions: AnyAction[] = [];
        const spyEnhancer: StoreEnhancer = nextCreateStore => (reducer, preloadedState) => {
            const store = nextCreateStore(reducer, preloadedState);
            const originalDispatch = store.dispatch;

            store.dispatch = (<T extends AnyAction>(action: T) => {
                dispatchedActions.push(action);
                if (action.type === 'SHOW_NOTIFICATION') {
                    return showNotificationResult as unknown as T;
                }

                return originalDispatch(action as unknown as Parameters<typeof originalDispatch>[0]);
            }) as typeof store.dispatch;

            return store;
        };

        const store = createStore(rootReducer, compose(MiddlewareRegistry.applyMiddleware(), spyEnhancer));

        return {
            dispatchedActions,
            store
        };
    }

    beforeEach(() => {
        vi.clearAllMocks();
        showNotificationResult = { uid: 'notif-1' };
    });

    it('registers sound on APP_WILL_MOUNT and unregisters on APP_WILL_UNMOUNT', () => {
        const { dispatchedActions, store } = createTestStore();

        store.dispatch({ type: APP_WILL_MOUNT });
        expect(registerSound).toHaveBeenCalledWith(NOISY_AUDIO_INPUT_SOUND_ID, NOISY_AUDIO_INPUT_SOUND_FILE);
        expect(dispatchedActions).toContainEqual({
            type: 'REGISTER_SOUND',
            id: NOISY_AUDIO_INPUT_SOUND_ID,
            file: NOISY_AUDIO_INPUT_SOUND_FILE
        });

        store.dispatch({ type: APP_WILL_UNMOUNT });
        expect(unregisterSound).toHaveBeenCalledWith(NOISY_AUDIO_INPUT_SOUND_ID);
        expect(dispatchedActions).toContainEqual({
            type: 'UNREGISTER_SOUND',
            id: NOISY_AUDIO_INPUT_SOUND_ID
        });
    });

    it('shows notification, plays sound, and stores UID on NOISY_MIC', () => {
        const conference = createConferenceMock();
        const { dispatchedActions, store } = createTestStore();

        store.dispatch({ type: CONFERENCE_JOINED, conference });
        conference.emit(JitsiConferenceEvents.NOISY_MIC);

        expect(showNotification).toHaveBeenCalledWith({
            titleKey: 'toolbar.noisyAudioInputTitle',
            descriptionKey: 'toolbar.noisyAudioInputDesc'
        }, NOTIFICATION_TIMEOUT_TYPE.MEDIUM);
        expect(playSound).toHaveBeenCalledWith(NOISY_AUDIO_INPUT_SOUND_ID);
        expect(dispatchedActions).toContainEqual({ type: 'PLAY_SOUND', id: NOISY_AUDIO_INPUT_SOUND_ID });
        expect(dispatchedActions).toContainEqual(setNoisyAudioInputNotificationUid('notif-1'));
        expect(store.getState()['features/noise-detection']?.noisyAudioInputNotificationUid).toBe('notif-1');
    });

    it('does not store UID when showNotification returns nothing', () => {
        const conference = createConferenceMock();
        const { dispatchedActions, store } = createTestStore();

        showNotificationResult = undefined;

        store.dispatch({ type: CONFERENCE_JOINED, conference });
        conference.emit(JitsiConferenceEvents.NOISY_MIC);

        expect(playSound).toHaveBeenCalledWith(NOISY_AUDIO_INPUT_SOUND_ID);
        expect(dispatchedActions).toContainEqual({ type: 'PLAY_SOUND', id: NOISY_AUDIO_INPUT_SOUND_ID });
        expect(dispatchedActions).not.toContainEqual(setNoisyAudioInputNotificationUid(expect.anything()));
        expect(store.getState()['features/noise-detection']?.noisyAudioInputNotificationUid).toBeUndefined();
    });

    it('hides notification and clears UID on TRACK_MUTE_CHANGED for muted local audio track when UID is stored', () => {
        const conference = createConferenceMock();
        const { dispatchedActions, store } = createTestStore('notif-1');

        store.dispatch({ type: CONFERENCE_JOINED, conference });
        dispatchedActions.length = 0;

        conference.emit(JitsiConferenceEvents.TRACK_MUTE_CHANGED, {
            isAudioTrack: () => true,
            isLocal: () => true,
            isMuted: () => true
        });

        expect(hideNotification).toHaveBeenCalledWith('notif-1');
        expect(dispatchedActions).toContainEqual({ type: 'HIDE_NOTIFICATION', uid: 'notif-1' });
        expect(dispatchedActions).toContainEqual(setNoisyAudioInputNotificationUid());
        expect(store.getState()['features/noise-detection']?.noisyAudioInputNotificationUid).toBeUndefined();
    });

    it.each([
        {
            name: 'no UID is stored',
            uid: undefined,
            track: { isAudioTrack: () => true, isLocal: () => true, isMuted: () => true }
        },
        {
            name: 'track is remote',
            uid: 'notif-1',
            track: { isAudioTrack: () => true, isLocal: () => false, isMuted: () => true }
        },
        {
            name: 'track is video',
            uid: 'notif-1',
            track: { isAudioTrack: () => false, isLocal: () => true, isMuted: () => true }
        },
        {
            name: 'track is unmuted',
            uid: 'notif-1',
            track: { isAudioTrack: () => true, isLocal: () => true, isMuted: () => false }
        }
    ])('does nothing on TRACK_MUTE_CHANGED when $name', ({ uid, track }) => {
        const conference = createConferenceMock();
        const { dispatchedActions, store } = createTestStore(uid);

        store.dispatch({ type: CONFERENCE_JOINED, conference });
        dispatchedActions.length = 0;

        conference.emit(JitsiConferenceEvents.TRACK_MUTE_CHANGED, track);

        expect(hideNotification).not.toHaveBeenCalled();
        expect(dispatchedActions).toHaveLength(0);
    });
});
