// @vitest-environment jsdom
import { createStore } from 'redux';
import { describe, expect, it, vi } from 'vitest';

import {
    PARTICIPANT_JOINED,
    PARTICIPANT_LEFT,
    PARTICIPANT_UPDATED
} from '../base/participants/actionTypes';
import { PARTICIPANT_JOINED_SOUND_ID } from '../base/participants/constants';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';

import { OUTGOING_CALL_RINGING_SOUND_ID } from './constants';

vi.mock('./actions', () => ({
    setCalleeInfoVisible: vi.fn()
}));

vi.mock('../base/participants/actions', () => ({
    pinParticipant: vi.fn()
}));

vi.mock('../base/sounds/actions', () => ({
    playSound: (soundId: string) => ({
        type: 'PLAY_SOUND',
        soundId
    }),
    registerSound: vi.fn(),
    stopSound: (soundId: string) => ({
        type: 'STOP_SOUND',
        soundId
    }),
    unregisterSound: vi.fn()
}));

vi.mock('../chat/middleware', () => ({}));
vi.mock('../base/i18n/i18next', () => ({
    default: { t: (k: string) => k }
}));
vi.mock('../base/i18n/languageDetector.web', () => ({ default: {} }));
vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiRecordingConstants: {
        status: {
            OFF: 'off',
            PENDING: 'pending',
            ON: 'on'
        }
    },
    JitsiTrackErrors: {}
}));
vi.mock('../base/lib-jitsi-meet/functions.any', () => ({}));
vi.mock('../base/lib-jitsi-meet/_.web', () => ({ default: { events: { track: {} } } }));
vi.mock('../base/environment/environment', () => ({}));
vi.mock('../base/tracks/functions', () => ({}));
vi.mock('../../../modules/UI/videolayout/LargeVideoManager', () => ({}));
vi.mock('../../../modules/UI/videolayout/VideoContainer', () => ({}));

import './middleware.any';

interface IParticipant {
    id: string;
    presence?: string;
}

interface ITestState {
    'features/base/conference': Record<string, unknown>;
    'features/base/participants': {
        remote: Map<string, IParticipant>;
    };
    'features/base/settings': {
        soundsParticipantJoined: boolean;
    };
    'features/invite': {
        calleeInfoVisible?: boolean;
    };
}

function createTestStore(soundsParticipantJoined = true) {
    const initialState: ITestState = {
        'features/base/conference': {},
        'features/base/participants': {
            remote: new Map()
        },
        'features/base/settings': {
            soundsParticipantJoined
        },
        'features/invite': {}
    };

    const dispatchedActions: Array<{ soundId?: string; type: string; }> = [];

    const reducer = (
            state: ITestState = initialState,
            action: { participant?: IParticipant; soundId?: string; type: string; }
    ): ITestState => {
        dispatchedActions.push({
            type: action.type,
            ...(action.soundId ? { soundId: action.soundId } : {})
        });

        if (!action.participant) {
            return state;
        }

        const remote = new Map(state['features/base/participants'].remote);

        switch (action.type) {
        case PARTICIPANT_JOINED:
        case PARTICIPANT_UPDATED:
            remote.set(action.participant.id, action.participant);
            break;
        case PARTICIPANT_LEFT:
            remote.delete(action.participant.id);
            break;
        default:
            return state;
        }

        return {
            ...state,
            'features/base/participants': {
                remote
            }
        };
    };

    const store = createStore(reducer, MiddlewareRegistry.applyMiddleware());

    return {
        dispatchedActions,
        store
    };
}

describe('invite middleware', () => {
    it('plays ringing sound on PARTICIPANT_JOINED with ringing presence', () => {
        const { dispatchedActions, store } = createTestStore();

        store.dispatch({
            type: PARTICIPANT_JOINED,
            participant: {
                id: 'callee-1',
                presence: 'ringing'
            }
        });

        expect(dispatchedActions).toContainEqual({
            type: 'PLAY_SOUND',
            soundId: OUTGOING_CALL_RINGING_SOUND_ID
        });
    });

    it('stops ringing and plays joined sound on PARTICIPANT_UPDATED from ringing to connected', () => {
        const { dispatchedActions, store } = createTestStore();

        store.dispatch({
            type: PARTICIPANT_JOINED,
            participant: {
                id: 'callee-1',
                presence: 'ringing'
            }
        });
        dispatchedActions.length = 0;

        store.dispatch({
            type: PARTICIPANT_UPDATED,
            participant: {
                id: 'callee-1',
                presence: 'connected'
            }
        });

        expect(dispatchedActions).toContainEqual({
            type: 'STOP_SOUND',
            soundId: OUTGOING_CALL_RINGING_SOUND_ID
        });
        expect(dispatchedActions).toContainEqual({
            type: 'PLAY_SOUND',
            soundId: PARTICIPANT_JOINED_SOUND_ID
        });
    });

    it('does not play joined sound when soundsParticipantJoined is false', () => {
        const { dispatchedActions, store } = createTestStore(false);

        store.dispatch({
            type: PARTICIPANT_JOINED,
            participant: {
                id: 'callee-1',
                presence: 'ringing'
            }
        });
        dispatchedActions.length = 0;

        store.dispatch({
            type: PARTICIPANT_UPDATED,
            participant: {
                id: 'callee-1',
                presence: 'connected'
            }
        });

        expect(dispatchedActions).toContainEqual({
            type: 'STOP_SOUND',
            soundId: OUTGOING_CALL_RINGING_SOUND_ID
        });
        expect(dispatchedActions).not.toContainEqual({
            type: 'PLAY_SOUND',
            soundId: PARTICIPANT_JOINED_SOUND_ID
        });
    });

    it('stops ringing sound on PARTICIPANT_LEFT while ringing', () => {
        const { dispatchedActions, store } = createTestStore();

        store.dispatch({
            type: PARTICIPANT_JOINED,
            participant: {
                id: 'callee-1',
                presence: 'ringing'
            }
        });
        dispatchedActions.length = 0;

        store.dispatch({
            type: PARTICIPANT_LEFT,
            participant: {
                id: 'callee-1'
            }
        });

        expect(dispatchedActions).toContainEqual({
            type: 'STOP_SOUND',
            soundId: OUTGOING_CALL_RINGING_SOUND_ID
        });
    });

    it('dispatches nothing on PARTICIPANT_UPDATED with unchanged presence', () => {
        const { dispatchedActions, store } = createTestStore();

        store.dispatch({
            type: PARTICIPANT_JOINED,
            participant: {
                id: 'callee-1',
                presence: 'ringing'
            }
        });
        dispatchedActions.length = 0;

        store.dispatch({
            type: PARTICIPANT_UPDATED,
            participant: {
                id: 'callee-1',
                presence: 'ringing'
            }
        });

        expect(dispatchedActions).toHaveLength(1);
    });
});
