// @vitest-environment happy-dom
import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import PersistenceRegistry from '../base/redux/PersistenceRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import { IPollData } from '../polls/types';

import { REMOVE_POLL_FROM_HISTORY, SAVE_POLL_IN_HISTORY } from './actionTypes';
import './reducer';

type IPollsHistoryState = IReduxState['features/polls-history'];

const makePoll = (pollId: string, question = 'Question?'): IPollData => ({
    answers: [
        { name: 'Yes', voters: [] },
        { name: 'No', voters: [] }
    ],
    changingVote: false,
    editing: false,
    lastVote: null,
    pollId,
    question,
    saved: true,
    senderId: 'p1',
    showResults: true
});

const freezeState = (state: IPollsHistoryState): IPollsHistoryState => {
    Object.values(state.polls).forEach(meetingPolls => Object.freeze(meetingPolls));
    Object.freeze(state.polls);

    return Object.freeze(state);
};

describe('Polls History Reducer Unit Tests', () => {
    const reducer: Reducer<IPollsHistoryState> = ReducerRegistry._elements['features/polls-history'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('registers persistence for polls history', () => {
        const polls = {
            'meeting-1': {
                'poll-1': makePoll('poll-1')
            }
        };
        const state = {
            'features/polls-history': {
                polls,
                extra: 'ignored'
            }
        };

        expect(PersistenceRegistry._getFilteredState(state)).toStrictEqual({
            'features/polls-history': { polls }
        });
    });

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({ polls: {} });
    });

    it('ignores unknown actions', () => {
        const initial = freezeState({
            polls: {
                'meeting-1': {
                    'poll-1': makePoll('poll-1')
                }
            }
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('saves a poll in history for a new meeting without mutating existing meetings', () => {
        const poll1 = makePoll('poll-1', 'Q1?');
        const poll2 = makePoll('poll-2', 'Q2?');
        const initial = freezeState({
            polls: {
                'meeting-1': {
                    'poll-1': poll1
                }
            }
        });

        const state = reducer(initial, {
            type: SAVE_POLL_IN_HISTORY,
            meetingId: 'meeting-2',
            pollId: 'poll-2',
            poll: poll2
        });

        expect(state).toStrictEqual({
            polls: {
                'meeting-1': { 'poll-1': poll1 },
                'meeting-2': { 'poll-2': poll2 }
            }
        });
    });

    it('adds a second poll to an existing meeting while preserving the first', () => {
        const poll1 = makePoll('poll-1', 'Q1?');
        const poll2 = makePoll('poll-2', 'Q2?');
        const initial = freezeState({
            polls: {
                'meeting-1': {
                    'poll-1': poll1
                }
            }
        });

        const state = reducer(initial, {
            type: SAVE_POLL_IN_HISTORY,
            meetingId: 'meeting-1',
            pollId: 'poll-2',
            poll: poll2
        });

        expect(state).toStrictEqual({
            polls: {
                'meeting-1': {
                    'poll-1': poll1,
                    'poll-2': poll2
                }
            }
        });
    });

    it('replaces an existing poll when saving with the same pollId', () => {
        const poll1 = makePoll('poll-1', 'Q1?');
        const updatedPoll1 = makePoll('poll-1', 'Updated Q1?');
        const initial = freezeState({
            polls: {
                'meeting-1': {
                    'poll-1': poll1
                }
            }
        });

        const state = reducer(initial, {
            type: SAVE_POLL_IN_HISTORY,
            meetingId: 'meeting-1',
            pollId: 'poll-1',
            poll: updatedPoll1
        });

        expect(state).toStrictEqual({
            polls: {
                'meeting-1': {
                    'poll-1': updatedPoll1
                }
            }
        });
    });

    it('removes one poll from a meeting when multiple polls exist', () => {
        const poll1 = makePoll('poll-1', 'Q1?');
        const poll2 = makePoll('poll-2', 'Q2?');
        const initial = freezeState({
            polls: {
                'meeting-1': {
                    'poll-1': poll1,
                    'poll-2': poll2
                }
            }
        });

        const state = reducer(initial, {
            type: REMOVE_POLL_FROM_HISTORY,
            meetingId: 'meeting-1',
            pollId: 'poll-1'
        });

        expect(state).toStrictEqual({
            polls: {
                'meeting-1': {
                    'poll-2': poll2
                }
            }
        });
    });

    it('removes the entire meeting entry when removing its last poll', () => {
        const poll1 = makePoll('poll-1', 'Q1?');
        const poll2 = makePoll('poll-2', 'Q2?');
        const initial = freezeState({
            polls: {
                'meeting-1': { 'poll-1': poll1 },
                'meeting-2': { 'poll-2': poll2 }
            }
        });

        const state = reducer(initial, {
            type: REMOVE_POLL_FROM_HISTORY,
            meetingId: 'meeting-1',
            pollId: 'poll-1'
        });

        expect(state).toStrictEqual({
            polls: {
                'meeting-2': { 'poll-2': poll2 }
            }
        });
    });

    it('returns same state reference when REMOVE_POLL_FROM_HISTORY targets missing meeting or pollId', () => {
        const initial = freezeState({
            polls: {
                'meeting-1': { 'poll-1': makePoll('poll-1') }
            }
        });

        expect(reducer(initial, {
            type: REMOVE_POLL_FROM_HISTORY,
            meetingId: 'missing-meeting',
            pollId: 'poll-1'
        })).toBe(initial);

        expect(reducer(initial, {
            type: REMOVE_POLL_FROM_HISTORY,
            meetingId: 'meeting-1',
            pollId: 'missing-poll'
        })).toBe(initial);

        expect(reducer(initial, {
            type: REMOVE_POLL_FROM_HISTORY,
            meetingId: 'meeting-1',
            pollId: ''
        })).toBe(initial);
    });
});
