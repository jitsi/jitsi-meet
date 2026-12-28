import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
    return {
        hasScroll: true,
        middleware: undefined as any,
        updateRemoteParticipants: undefined as any
    };
});

vi.mock('../base/participants/functions', () => {
    return {
        getParticipantById: (state: any, id: string) => state['features/base/participants'].remote.get(id),
        isLocalScreenshareParticipant: () => false,
        isParticipantModerator: () => false,
        isRemoteScreenshareParticipant: () => false,
        isScreenShareParticipant: () => false
    };
});
vi.mock('../base/redux/MiddlewareRegistry', () => {
    return {
        default: {
            register: (middleware: any) => {
                mocks.middleware = middleware;
            }
        }
    };
});
vi.mock('./actions', () => {
    return {
        setRemoteParticipants: (participants: string[]) => {
            return {
                type: 'SET_REMOTE_PARTICIPANTS',
                participants
            };
        }
    };
});

// Imported as './functions' by './functions.any', which has the ordering code under test.
vi.mock('./functions.web', () => {
    return {
        isFilmstripScrollVisible: () => mocks.hasScroll,
        updateRemoteParticipants: (...args: any[]) => mocks.updateRemoteParticipants(...args),
        updateRemoteParticipantsOnLeave: () => undefined
    };
});
vi.mock('./subscriber.web', () => ({}));
vi.mock('../../../modules/UI/videolayout/VideoLayout', () => ({ default: {} }));
vi.mock('../video-layout/actions.web', () => ({}));
vi.mock('../video-layout/functions.web', () => ({}));
vi.mock('../whiteboard/functions', () => ({}));

import { PARTICIPANT_JOINED, PARTICIPANT_UPDATED } from '../base/participants/actionTypes';
import '../base/participants/reducer';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { SET_REMOTE_PARTICIPANTS } from './actionTypes';
import { updateRemoteParticipants } from './functions.any';
import './middleware.web';
import './reducer';

const conference = { id: 'conference' };

/**
 * Creates a store with the real participants and filmstrip reducers and the real filmstrip middleware.
 *
 * @returns {Object} The helpers to drive the store.
 */
function createStore() {
    const keys = [ 'features/base/participants', 'features/filmstrip' ];
    const state: any = { 'features/base/config': {} };
    const dispatched: string[] = [];

    const next = (action: any) => {
        keys.forEach(key => {
            state[key] = ReducerRegistry._elements[key](state[key], action);
        });

        return action;
    };

    next({ type: '@@INIT' });
    state['features/base/participants'] = {
        ...state['features/base/participants'],
        activeSpeakers: new Set(),
        fakeParticipants: new Map(),
        remote: new Map(),
        sortedRemoteParticipants: new Map(),
        sortedRemoteVirtualScreenshareParticipants: new Map()
    };

    const store = {
        dispatch: (action: any) => {
            dispatched.push(action.type);

            return mocks.middleware(store)(next)(action);
        },
        getState: () => state
    };

    return {
        dispatched,
        getOrder: () => state['features/filmstrip'].remoteParticipants,
        join: (id: string, name?: string) => store.dispatch({
            participant: { conference, id, name },
            type: PARTICIPANT_JOINED
        }),
        update: (participant: object) => store.dispatch({
            participant: { conference, ...participant },
            type: PARTICIPANT_UPDATED
        })
    };
}

describe('order of the remote participants after a rename (web)', () => {
    beforeEach(() => {
        mocks.hasScroll = true;
        mocks.updateRemoteParticipants = updateRemoteParticipants;
    });

    it('moves the renamed participant without waiting for another event', () => {
        const { getOrder, join, update } = createStore();

        join('a', 'Alice');
        join('b', 'Bob');
        join('c', 'Charlie');
        expect(getOrder()).toEqual([ 'a', 'b', 'c' ]);

        update({ id: 'a', name: 'Zoe' });
        expect(getOrder()).toEqual([ 'b', 'c', 'a' ]);

        // The next one to join is placed by the current names.
        join('d', 'Dave');
        expect(getOrder()).toEqual([ 'b', 'c', 'd', 'a' ]);
    });

    it('does not compute the order again when the name is the same', () => {
        const { dispatched, join, update } = createStore();

        join('a', 'Alice');
        join('b', 'Bob');
        dispatched.length = 0;

        update({ id: 'a', region: 'eu' });
        update({ id: 'a', name: 'Alice' });
        expect(dispatched).not.toContain(SET_REMOTE_PARTICIPANTS);
    });

    it('keeps the join order while all the thumbnails fit', () => {
        const { getOrder, join, update } = createStore();

        mocks.hasScroll = false;
        join('b', 'Bob');
        join('a', 'Alice');
        update({ id: 'b', name: 'Zoe' });
        expect(getOrder()).toEqual([ 'b', 'a' ]);
    });
});
