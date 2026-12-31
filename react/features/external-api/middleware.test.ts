import { combineReducers, createStore } from 'redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CONFERENCE_WILL_LEAVE } from '../base/conference/actionTypes';
import { SET_CONFIG } from '../base/config/actionTypes';
import { PARTICIPANT_JOINED, PARTICIPANT_LEFT } from '../base/participants/actionTypes';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';

import './middleware';

vi.mock('../../../modules/transport', () => ({
    getJitsiMeetTransport: () => ({ dispose: vi.fn() })
}));
vi.mock('../base/config/functions.any', () => ({ getPageUnloadEventName: () => 'beforeunload' }));
vi.mock('../base/lib-jitsi-meet', () => ({}));
vi.mock('../base/util/helpers', () => ({}));
vi.mock('../display-name/functions', () => ({ appendSuffix: (name: string) => name }));
vi.mock('../visitors/functions', () => ({}));
vi.mock('./subscriber', () => ({}));

vi.mock('../base/participants/functions', () => {
    return {
        getParticipantById: (state: any, id: string) => state['features/base/participants'].get(id)
    };
});

interface IParticipant {
    conference?: object;
    fakeParticipant?: string;
    id: string;
}

const notifyConferenceLeft = vi.fn();
const notifyPageUnload = vi.fn();
const notifyUserLeft = vi.fn();
const conference = {};

/**
 * Keeps the participants the way the reducer of base/participants does: an action for an unknown participant, or for a
 * participant of another conference, removes nobody.
 *
 * @param {Map<string, IParticipant>} state - The participants by id.
 * @param {Object} action - The redux action.
 * @returns {Map<string, IParticipant>}
 */
function participants(state = new Map<string, IParticipant>(), action: any) {
    const { participant, type } = action;

    if (type === PARTICIPANT_JOINED) {
        return new Map(state).set(participant.id, participant);
    }

    if (type === PARTICIPANT_LEFT && state.get(participant.id)?.conference === participant.conference) {
        const nextState = new Map(state);

        nextState.delete(participant.id);

        return nextState;
    }

    return state;
}

const createTestStore = (joinedConference?: object, ...joined: IParticipant[]) => {
    const initialConferenceState = { conference: joinedConference };
    const store = createStore(combineReducers({
        'features/base/conference': (state: typeof initialConferenceState = initialConferenceState, action: any) =>
            action.type === CONFERENCE_WILL_LEAVE && state.conference === action.conference
                ? { conference: undefined } : state,
        'features/base/config': (state = {}) => state,
        'features/base/participants': participants
    }), MiddlewareRegistry.applyMiddleware());

    joined.forEach(participant => store.dispatch({
        participant,
        type: PARTICIPANT_JOINED
    }));

    return store;
};

const left = (participant: IParticipant) => {
    return {
        participant,
        type: PARTICIPANT_LEFT
    };
};

describe('external-api middleware', () => {
    beforeEach(() => {
        notifyConferenceLeft.mockClear();
        notifyUserLeft.mockClear();
        vi.stubGlobal('APP', {
            conference: { roomName: 'room' },
            API: {
                dispose: vi.fn(),
                notifyConferenceLeft,
                notifyPageUnload,
                notifyUserJoined: vi.fn(),
                notifyUserLeft
            }
        });
    });

    it('notifies once when leaving a conference dispatches PARTICIPANT_LEFT twice', () => {
        const store = createTestStore(undefined, { conference, id: 'alice' }, { conference, id: 'bob' });

        [ 'alice', 'bob', 'alice', 'bob' ].forEach(id => store.dispatch(left({ conference, id })));

        expect(notifyUserLeft.mock.calls).toEqual([ [ 'alice' ], [ 'bob' ] ]);
    });

    it('notifies again when the participant has joined again', () => {
        const store = createTestStore(undefined, { conference, id: 'alice' });

        store.dispatch(left({ conference, id: 'alice' }));
        store.dispatch({
            participant: { conference, id: 'alice' },
            type: PARTICIPANT_JOINED
        });
        store.dispatch(left({ conference, id: 'alice' }));

        expect(notifyUserLeft).toHaveBeenCalledTimes(2);
    });

    it('does not notify for a participant who stays because the action is for another conference', () => {
        const store = createTestStore(undefined, { conference, id: 'alice' });

        store.dispatch(left({ conference: {}, id: 'alice' }));

        expect(notifyUserLeft).not.toHaveBeenCalled();
    });

    it('does not notify for a fake participant when the action does not have the flag', () => {
        const store = createTestStore(undefined, { conference, fakeParticipant: 'RemoteScreenShare', id: 'alice-v1' });

        store.dispatch(left({ conference, id: 'alice-v1' }));

        expect(notifyUserLeft).not.toHaveBeenCalled();
    });

    it('lets the API decide whether to report leaving when the page is unloaded', () => {
        const addEventListener = vi.fn();

        vi.stubGlobal('window', { addEventListener });
        createTestStore().dispatch({ type: SET_CONFIG });

        const [ eventName, onPageUnload ] = addEventListener.mock.calls[0];

        expect(eventName).toBe('beforeunload');
        onPageUnload();

        expect(notifyPageUnload.mock.calls).toEqual([ [ 'room' ] ]);
        expect(notifyConferenceLeft).not.toHaveBeenCalled();
    });

    describe('CONFERENCE_WILL_LEAVE', () => {
        const willLeave = (isRedirect?: boolean, target: object = conference) => ({
            conference: target,
            isRedirect,
            type: CONFERENCE_WILL_LEAVE
        });

        it('notifies after the remote participants are removed on redirect', () => {
            const alice = { conference, id: 'alice' };
            const bob = { conference, id: 'bob' };
            const store = createTestStore(conference, alice, bob);

            // Simulate the participant state listener removing remotes when the current conference changes.
            const unsubscribe = store.subscribe(() => {
                if (!store.getState()['features/base/conference'].conference) {
                    unsubscribe();
                    store.dispatch(left(alice));
                    store.dispatch(left(bob));
                }
            });

            store.dispatch(willLeave(true));

            expect(notifyUserLeft.mock.calls).toEqual([ [ 'alice' ], [ 'bob' ] ]);
            expect(notifyConferenceLeft.mock.calls).toEqual([ [ 'room', true ] ]);
            expect(notifyConferenceLeft.mock.invocationCallOrder[0])
                .toBeGreaterThan(notifyUserLeft.mock.invocationCallOrder[1]);
        });

        it('does not notify for a redirect before the conference was joined', () => {
            const store = createTestStore();

            store.dispatch(willLeave(true));

            expect(notifyConferenceLeft).not.toHaveBeenCalled();
        });

        it('does not notify for a redirect of another conference', () => {
            const store = createTestStore(conference);

            store.dispatch(willLeave(true, {}));

            expect(notifyConferenceLeft).not.toHaveBeenCalled();
        });

        it('does not notify when it is not a redirect', () => {
            const store = createTestStore(conference);

            store.dispatch(willLeave());

            expect(notifyConferenceLeft).not.toHaveBeenCalled();
        });
    });
});
