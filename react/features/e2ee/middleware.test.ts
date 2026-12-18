import { AnyAction, Middleware, createStore } from 'redux';
import { describe, expect, it, vi } from 'vitest';

import type { IReduxState } from '../app/types';
import { CONFERENCE_JOINED } from '../base/conference/actionTypes';
import { PARTICIPANT_JOINED, PARTICIPANT_LEFT, PARTICIPANT_UPDATED } from '../base/participants/actionTypes';
import {
    getParticipantById,
    getParticipantCount,
    isScreenShareParticipant
} from '../base/participants/functions';
import { FakeParticipant } from '../base/participants/types';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { SET_MAX_MODE, TOGGLE_E2EE } from './actionTypes';
import { MAX_MODE, MAX_MODE_LIMIT, MAX_MODE_THRESHOLD } from './constants';

import '../base/participants/reducer';
import './middleware';
import './reducer';

vi.mock('../base/conference/functions', () => ({
    getCurrentConference: (getState: () => { 'features/base/conference': { conference: unknown; }; }) =>
        getState()['features/base/conference'].conference
}));
vi.mock('../base/dialog/actions', () => ({ openDialog: vi.fn() }));
vi.mock('../base/lib-jitsi-meet', () => ({ JitsiConferenceEvents: {} }));
vi.mock('../base/participants/actions', () => ({
    participantUpdated: (participant: object) => ({ type: PARTICIPANT_UPDATED, participant })
}));
vi.mock('../base/media/functions', () => ({}));
vi.mock('../base/sounds/actions', () => ({ playSound: (id: string) => ({ type: 'PLAY_SOUND', id }) }));
vi.mock('../audio-translation/functions', () => ({}));
vi.mock('../transcribing/functions', () => ({}));
vi.mock('./components/ParticipantVerificationDialog', () => ({ default: {} }));
vi.mock('./logger', () => ({ default: { debug: vi.fn(), error: vi.fn(), warn: vi.fn() } }));

// Keep the real participant helpers loadable without the rest of the app.
vi.mock('../base/i18n/i18next', () => ({
    default: { t: (key: string) => key }
}));
vi.mock('../filmstrip/functions', () => ({ isStageFilmstripAvailable: () => false }));
vi.mock('../base/tracks/functions.any', () => ({
    getScreenShareTrack: () => undefined,
    isLocalTrackMuted: () => false
}));
vi.mock('../chat/functions', () => ({
    isSendPrivateChatDisabled: () => false,
    isVisitorChatParticipant: () => false
}));
vi.mock('../invite/functions', () => ({
    isAddPeopleEnabled: () => false,
    isDialOutEnabled: () => false
}));
vi.mock('../visitors/functions', () => ({ iAmVisitor: () => false }));

const threshold = MAX_MODE_LIMIT + MAX_MODE_THRESHOLD;
const screenshareParticipantId = 'screenshare';

/**
 * Middleware that records every action that reaches the reducer.
 *
 * @param {AnyAction[]} dispatched - The list that receives each action.
 * @returns {Middleware}
 */
function recordActions(dispatched: AnyAction[]): Middleware {
    return () => next => (action: AnyAction) => {
        dispatched.push(action);

        return next(action);
    };
}

/**
 * Returns the {@code TOGGLE_E2EE} actions recorded for one store.
 *
 * @param {AnyAction[]} dispatched - The recorded actions.
 * @returns {AnyAction[]}
 */
function e2eeToggles(dispatched: AnyAction[]) {
    return dispatched.filter(action => action.type === TOGGLE_E2EE);
}

/**
 * Returns a participants state the real reducer would produce for {@code count} people.
 * Screen shares are extra and are excluded by {@code getParticipantCount}.
 *
 * @param {number} count - How many non-screen-share participants to add, including the local participant.
 * @param {boolean} withScreenShare - Whether to add a remote screen share participant.
 * @returns {Object}
 */
function createParticipantsState(count: number, withScreenShare: boolean) {
    const reducer = ReducerRegistry._elements['features/base/participants'];
    const initial = reducer(undefined, { type: 'INIT' });
    let state = {
        ...initial,
        activeSpeakers: new Set(),
        fakeParticipants: new Map(),
        overwrittenNameList: {},
        raisedHandsQueue: [],
        remote: new Map(),
        remoteVideoSources: new Set(),
        sortedRemoteParticipants: new Map(),
        sortedRemoteVirtualScreenshareParticipants: new Map()
    };

    state = reducer(state, {
        participant: {
            id: 'local',
            local: true,
            name: 'Local'
        },
        type: PARTICIPANT_JOINED
    } as AnyAction);

    for (let index = 1; index < count; index++) {
        state = reducer(state, {
            participant: {
                id: `remote-${index}`,
                name: `Remote ${index}`
            },
            type: PARTICIPANT_JOINED
        } as AnyAction);
    }

    if (withScreenShare) {
        state = reducer(state, {
            participant: {
                fakeParticipant: FakeParticipant.RemoteScreenShare,
                id: screenshareParticipantId,
                name: 'Screen share'
            },
            type: PARTICIPANT_JOINED
        } as AnyAction);
    }

    return state;
}

/**
 * Creates a store with the real E2EE middleware and the real participants reducer.
 *
 * @param {number} count - The initial participant count, excluding screen shares.
 * @param {boolean} enabled - Whether E2EE is enabled.
 * @param {boolean} externallyManagedKey - Whether the key is externally managed.
 * @param {string} maxMode - The initial max mode.
 * @param {boolean} withScreenShare - Whether to add a remote screen share participant.
 * @returns {Object}
 */
function makeStore(count: number, enabled: boolean, externallyManagedKey = false,
        maxMode = MAX_MODE.ENABLED, withScreenShare = false) {
    let conferenceEnabled = enabled;
    const toggleE2EE = vi.fn((value: boolean) => {
        conferenceEnabled = value;
    });
    const conference = {
        isE2EEEnabled: () => conferenceEnabled,
        isE2EESupported: () => true,
        toggleE2EE
    };
    const dispatched: AnyAction[] = [];
    const reducer = ReducerRegistry.combineReducers({
        'features/base/conference': (state = { conference }) => state,
        'features/base/config': (state = { e2ee: { externallyManagedKey } }) => state
    });
    const store = createStore(reducer, {
        ...reducer(undefined, { type: 'INIT' }),
        'features/base/participants': createParticipantsState(count, withScreenShare),
        'features/e2ee': {
            enabled,
            maxMode
        }
    }, MiddlewareRegistry.applyMiddleware(recordActions(dispatched)));

    dispatched.length = 0;

    return {
        dispatched,
        store,
        toggleE2EE
    };
}

describe('E2EE max mode middleware', () => {
    it('disables E2EE when the participant count reaches the threshold', () => {
        const { dispatched, store, toggleE2EE } = makeStore(threshold - 2, true);

        expect(getParticipantCount(store.getState() as IReduxState)).toBe(threshold - 2);

        store.dispatch({
            participant: { id: 'remote-new-1' },
            type: PARTICIPANT_JOINED
        });
        expect(getParticipantCount(store.getState() as IReduxState)).toBe(threshold - 1);
        expect(store.getState()['features/e2ee'].enabled).toBe(true);
        expect(toggleE2EE).not.toHaveBeenCalled();
        expect(e2eeToggles(dispatched)).toEqual([]);

        store.dispatch({
            participant: { id: 'remote-new-2' },
            type: PARTICIPANT_JOINED
        });
        expect(getParticipantCount(store.getState() as IReduxState)).toBe(threshold);
        expect(store.getState()['features/e2ee']).toEqual({
            enabled: false,
            maxMode: MAX_MODE.THRESHOLD_EXCEEDED
        });
        expect(toggleE2EE).toHaveBeenCalledExactlyOnceWith(false);
        expect(e2eeToggles(dispatched)).toEqual([ {
            enabled: false,
            type: TOGGLE_E2EE
        } ]);

        store.dispatch({
            participant: { id: 'remote-new-3' },
            type: PARTICIPANT_JOINED
        });
        expect(getParticipantCount(store.getState() as IReduxState)).toBe(threshold + 1);
        expect(toggleE2EE).toHaveBeenCalledTimes(1);
        expect(e2eeToggles(dispatched)).toEqual([ {
            enabled: false,
            type: TOGGLE_E2EE
        } ]);
    });

    it('disables E2EE when joining a conference already at the threshold', () => {
        const { dispatched, store, toggleE2EE } = makeStore(threshold, true);

        store.dispatch({ type: CONFERENCE_JOINED });
        expect(getParticipantCount(store.getState() as IReduxState)).toBe(threshold);
        expect(store.getState()['features/e2ee']).toEqual({
            enabled: false,
            maxMode: MAX_MODE.THRESHOLD_EXCEEDED
        });
        expect(toggleE2EE).toHaveBeenCalledExactlyOnceWith(false);
        expect(e2eeToggles(dispatched)).toEqual([ {
            enabled: false,
            type: TOGGLE_E2EE
        } ]);
    });

    it('does not toggle E2EE when it is already disabled', () => {
        const { dispatched, store, toggleE2EE } = makeStore(threshold - 1, false);

        store.dispatch({
            participant: { id: 'remote-new' },
            type: PARTICIPANT_JOINED
        });
        expect(getParticipantCount(store.getState() as IReduxState)).toBe(threshold);
        expect(store.getState()['features/e2ee']).toEqual({
            enabled: false,
            maxMode: MAX_MODE.THRESHOLD_EXCEEDED
        });
        expect(dispatched).toContainEqual({
            maxMode: MAX_MODE.THRESHOLD_EXCEEDED,
            type: SET_MAX_MODE
        });
        expect(toggleE2EE).not.toHaveBeenCalled();
        expect(e2eeToggles(dispatched)).toEqual([]);
    });

    it('preserves externally managed keys above the threshold', () => {
        const { dispatched, store, toggleE2EE } = makeStore(threshold - 1, true, true);

        store.dispatch({
            participant: { id: 'remote-new' },
            type: PARTICIPANT_JOINED
        });
        expect(getParticipantCount(store.getState() as IReduxState)).toBe(threshold);
        expect(store.getState()['features/e2ee']).toEqual({
            enabled: true,
            maxMode: MAX_MODE.ENABLED
        });
        expect(toggleE2EE).not.toHaveBeenCalled();
        expect(e2eeToggles(dispatched)).toEqual([]);
    });

    it('returns max mode to enabled when participants leave without turning E2EE back on', () => {
        const { dispatched, store, toggleE2EE } = makeStore(
            threshold + 1, false, false, MAX_MODE.THRESHOLD_EXCEEDED, true);
        const initialState = store.getState() as IReduxState;

        expect(getParticipantCount(initialState)).toBe(threshold + 1);
        expect(getParticipantById(initialState, 'remote-1')?.id).toBe('remote-1');
        expect(isScreenShareParticipant(getParticipantById(initialState, 'remote-1'))).toBe(false);
        expect(isScreenShareParticipant(getParticipantById(initialState, screenshareParticipantId))).toBe(true);

        store.dispatch({
            participant: { id: screenshareParticipantId },
            type: PARTICIPANT_LEFT
        });
        expect(getParticipantCount(store.getState() as IReduxState)).toBe(threshold + 1);
        expect(store.getState()['features/e2ee']).toEqual({
            enabled: false,
            maxMode: MAX_MODE.THRESHOLD_EXCEEDED
        });

        store.dispatch({
            participant: { id: 'remote-1' },
            type: PARTICIPANT_LEFT
        });
        expect(getParticipantCount(store.getState() as IReduxState)).toBe(threshold);
        expect(store.getState()['features/e2ee']).toEqual({
            enabled: false,
            maxMode: MAX_MODE.THRESHOLD_EXCEEDED
        });

        store.dispatch({
            participant: { id: 'remote-2' },
            type: PARTICIPANT_LEFT
        });
        expect(getParticipantCount(store.getState() as IReduxState)).toBe(threshold - 1);
        expect(getParticipantById(store.getState() as IReduxState, 'remote-2')).toBeUndefined();
        expect(store.getState()['features/e2ee']).toEqual({
            enabled: false,
            maxMode: MAX_MODE.ENABLED
        });
        expect(toggleE2EE).not.toHaveBeenCalled();
        expect(e2eeToggles(dispatched)).toEqual([]);
    });
});
