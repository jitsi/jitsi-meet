import { combineReducers, createStore } from 'redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PARTICIPANT_JOINED, PARTICIPANT_LEFT } from '../base/participants/actionTypes';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';

import './middleware';

vi.mock('../../../modules/transport', () => ({}));
vi.mock('../base/config/functions.any', () => ({}));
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

const createTestStore = (...joined: IParticipant[]) => {
    const store = createStore(combineReducers({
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
        notifyUserLeft.mockClear();
        vi.stubGlobal('APP', {
            API: {
                notifyUserJoined: vi.fn(),
                notifyUserLeft
            }
        });
    });

    it('notifies once when leaving a conference dispatches PARTICIPANT_LEFT twice', () => {
        const store = createTestStore({ conference, id: 'alice' }, { conference, id: 'bob' });

        [ 'alice', 'bob', 'alice', 'bob' ].forEach(id => store.dispatch(left({ conference, id })));

        expect(notifyUserLeft.mock.calls).toEqual([ [ 'alice' ], [ 'bob' ] ]);
    });

    it('notifies again when the participant has joined again', () => {
        const store = createTestStore({ conference, id: 'alice' });

        store.dispatch(left({ conference, id: 'alice' }));
        store.dispatch({
            participant: { conference, id: 'alice' },
            type: PARTICIPANT_JOINED
        });
        store.dispatch(left({ conference, id: 'alice' }));

        expect(notifyUserLeft).toHaveBeenCalledTimes(2);
    });

    it('does not notify for a participant who stays because the action is for another conference', () => {
        const store = createTestStore({ conference, id: 'alice' });

        store.dispatch(left({ conference: {}, id: 'alice' }));

        expect(notifyUserLeft).not.toHaveBeenCalled();
    });

    it('does not notify for a fake participant when the action does not have the flag', () => {
        const store = createTestStore({ conference, fakeParticipant: 'RemoteScreenShare', id: 'alice-v1' });

        store.dispatch(left({ conference, id: 'alice-v1' }));

        expect(notifyUserLeft).not.toHaveBeenCalled();
    });
});
