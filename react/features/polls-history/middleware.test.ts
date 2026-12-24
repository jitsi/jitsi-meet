// @vitest-environment happy-dom

import { createStore } from 'redux';
import { describe, expect, it, vi } from 'vitest';

import { CONFERENCE_JOINED } from '../base/conference/actionTypes';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import { IPollData } from '../polls/types';

import './middleware';
import './reducer';
import '../polls/reducer';

vi.mock('../base/participants/functions', () => {
    return {
        getLocalParticipant: (state: any) => state['features/base/participants'].local
    };
});
vi.mock('../polls/actions', () => {
    return {
        savePoll: (poll: IPollData) => {
            return {
                poll,
                type: 'SAVE_POLL'
            };
        }
    };
});
vi.mock('../base/redux/PersistenceRegistry', () => ({ default: { register: vi.fn() } }));

const ROOM = 'test-room';
const OLD_SENDER_ID = 'old-local-id';
const CURRENT_SENDER_ID = 'current-local-id';
const POLL_ID = 'draft-1';

const savedDraft: IPollData = {
    answers: [
        { name: 'Pizza' },
        { name: 'Tacos' }
    ],
    changingVote: false,
    editing: false,
    lastVote: null,
    pollId: POLL_ID,
    question: 'Lunch?',
    saved: true,
    senderId: OLD_SENDER_ID,
    showResults: false
};

describe('polls-history middleware', () => {
    it('rewrites a restored draft senderId to the current local participant id', () => {
        const store = createStore(
            ReducerRegistry.combineReducers({
                'features/base/conference': (state = { room: ROOM }) => state,
                'features/base/participants': (state = { local: { id: CURRENT_SENDER_ID } }) => state
            }),
            {
                'features/polls-history': {
                    polls: {
                        [ROOM]: {
                            [POLL_ID]: savedDraft
                        }
                    }
                }
            },
            MiddlewareRegistry.applyMiddleware()
        );

        store.dispatch({ type: CONFERENCE_JOINED });

        expect(store.getState()['features/polls'].polls[POLL_ID].senderId).toBe(CURRENT_SENDER_ID);
        expect(store.getState()['features/polls-history'].polls[ROOM][POLL_ID].senderId).toBe(CURRENT_SENDER_ID);
    });
});
