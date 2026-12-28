import { Reducer } from 'redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    CHANGE_VOTE,
    CLEAR_POLLS,
    EDIT_POLL,
    RECEIVE_ANSWER,
    RECEIVE_POLL,
    RECEIVE_POLL_CLOSED,
    REGISTER_VOTE,
    REMOVE_POLL,
    RESET_UNREAD_POLLS_COUNT,
    RESTORE_VOTE,
    SAVE_POLL,
    SET_POLL_EDIT_DRAFT
} from './actionTypes';
import type { IPollsState } from './reducer';
// eslint-disable-next-line no-duplicate-imports
import './reducer';
import { IPollData } from './types';

const mocks = vi.hoisted(() => ({
    loggerWarn: vi.fn()
}));

vi.mock('./logger', () => ({ default: { warn: mocks.loggerWarn } }));

/**
 * Creates a sample poll for reducer tests.
 *
 * @param {Partial<IPollData>} overrides - Optional fields to override.
 * @returns {IPollData}
 */
function createPoll(overrides: Partial<IPollData> = {}): IPollData {
    return {
        answers: [
            { name: 'Yes' },
            { name: 'No' }
        ],
        changingVote: false,
        closed: false,
        editing: false,
        lastVote: null,
        pollId: 'poll-1',
        question: 'Continue?',
        saved: false,
        senderId: 'user-1',
        showResults: false,
        ...overrides
    };
}

/**
 * Creates a sample polls state for reducer tests.
 *
 * @param {Partial<IPollsState>} overrides - Optional fields to override.
 * @returns {IPollsState}
 */
function createState(overrides: Partial<IPollsState> = {}): IPollsState {
    return {
        polls: {},
        unreadPollsCount: 0,
        ...overrides
    };
}

describe('Polls Reducer Unit Tests', () => {
    const reducer: Reducer<IPollsState> = ReducerRegistry._elements['features/polls'];

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns initial state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({
            polls: {},
            unreadPollsCount: 0
        });
        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    describe('RECEIVE_POLL and SAVE_POLL', () => {
        it('adds received polls and increments unreadPollsCount', () => {
            const poll1 = createPoll({ pollId: 'poll-1' });
            const poll2 = createPoll({ pollId: 'poll-2', question: 'Lunch?' });

            const state1 = reducer(createState(), {
                type: RECEIVE_POLL,
                poll: poll1
            });

            expect(state1).toEqual({
                polls: { 'poll-1': poll1 },
                unreadPollsCount: 1
            });

            const state2 = reducer(state1, {
                type: RECEIVE_POLL,
                poll: poll2
            });

            expect(state2).toEqual({
                polls: {
                    'poll-1': poll1,
                    'poll-2': poll2
                },
                unreadPollsCount: 2
            });
        });

        it('saves a poll without incrementing unreadPollsCount', () => {
            const poll = createPoll({ pollId: 'poll-1', saved: true });
            const state = reducer(createState({ unreadPollsCount: 1 }), {
                type: SAVE_POLL,
                poll
            });

            expect(state.polls['poll-1']).toEqual(poll);
            expect(state.unreadPollsCount).toBe(1);
        });
    });

    describe('RESET_UNREAD_POLLS_COUNT and CLEAR_POLLS', () => {
        it('resets unreadPollsCount while keeping existing polls', () => {
            const poll = createPoll();
            const state = reducer(createState({
                polls: { 'poll-1': poll },
                unreadPollsCount: 3
            }), { type: RESET_UNREAD_POLLS_COUNT });

            expect(state).toEqual({
                polls: { 'poll-1': poll },
                unreadPollsCount: 0
            });
        });

        it('clears all polls and resets unread count on CLEAR_POLLS', () => {
            const state = reducer(createState({
                polls: { 'poll-1': createPoll() },
                unreadPollsCount: 2
            }), { type: CLEAR_POLLS });

            expect(state).toEqual({
                polls: {},
                unreadPollsCount: 0
            });
        });
    });

    describe('CHANGE_VOTE, REGISTER_VOTE, and EDIT_POLL', () => {
        it('toggles changingVote and showResults on CHANGE_VOTE', () => {
            const poll = createPoll({ changingVote: false, showResults: true });
            const editingVote = reducer(createState({ polls: { 'poll-1': poll } }), {
                type: CHANGE_VOTE,
                pollId: 'poll-1',
                value: true
            });

            expect(editingVote.polls['poll-1'].changingVote).toBe(true);
            expect(editingVote.polls['poll-1'].showResults).toBe(false);

            const doneEditing = reducer(editingVote, {
                type: CHANGE_VOTE,
                pollId: 'poll-1',
                value: false
            });

            expect(doneEditing.polls['poll-1'].changingVote).toBe(false);
            expect(doneEditing.polls['poll-1'].showResults).toBe(true);
        });

        it.each([
            [ [ true, false ] ],
            [ null ]
        ])('registers vote %j on REGISTER_VOTE', lastVote => {
            const poll = createPoll({ changingVote: true, showResults: false });
            const nextState = reducer(createState({ polls: { 'poll-1': poll } }), {
                type: REGISTER_VOTE,
                pollId: 'poll-1',
                answers: lastVote
            });

            expect(nextState.polls['poll-1']).toMatchObject({
                changingVote: false,
                lastVote,
                showResults: true
            });
        });

        it.each([
            { lastVote: null, showResults: false },
            { lastVote: null, showResults: true },
            { lastVote: [ true, false ], showResults: true }
        ])('restores $lastVote with showResults $showResults on RESTORE_VOTE', ({ lastVote, showResults }) => {
            const poll = createPoll({ changingVote: true, lastVote: [ false, true ], showResults: true });
            const state = createState({ polls: { 'poll-1': poll } });
            const nextState = reducer(state, { type: RESTORE_VOTE, pollId: 'poll-1', answers: lastVote, showResults });

            expect(nextState.polls['poll-1']).toEqual({ ...poll, changingVote: false, lastVote, showResults });
        });

        it.each([ REGISTER_VOTE, RESTORE_VOTE ])('ignores %s for a removed poll', type => {
            const state = createState();

            expect(reducer(state, { type, pollId: 'removed', answers: [ true, false ], showResults: true })).toBe(state);
        });

        it('updates editing state on EDIT_POLL', () => {
            const poll = createPoll({ editing: false });
            const nextState = reducer(createState({ polls: { 'poll-1': poll } }), {
                type: EDIT_POLL,
                pollId: 'poll-1',
                editing: true
            });

            expect(nextState.polls['poll-1'].editing).toBe(true);
        });

        it.each([ true, false ])('drops the kept edit changes on EDIT_POLL with editing %s', editing => {
            const poll = createPoll({
                editDraft: { answers: [ { name: 'A' }, { name: 'B' } ], question: 'Typed?', singleAnswer: false },
                editing: true
            });
            const nextState = reducer(createState({ polls: { 'poll-1': poll } }), {
                type: EDIT_POLL,
                pollId: 'poll-1',
                editing
            });

            expect(nextState.polls['poll-1'].editDraft).toBeUndefined();
            expect(nextState.polls['poll-1'].editing).toBe(editing);
        });
    });

    describe('SET_POLL_EDIT_DRAFT', () => {
        const draft = { answers: [ { name: 'A' }, { name: 'B' } ], question: 'Typed?', singleAnswer: true };

        it('keeps the typed changes of a poll that is being edited', () => {
            const poll = createPoll({ editing: true });
            const nextState = reducer(createState({ polls: { 'poll-1': poll } }), {
                type: SET_POLL_EDIT_DRAFT,
                pollId: 'poll-1',
                draft
            });

            expect(nextState.polls['poll-1']).toEqual({ ...poll, editDraft: draft });
        });

        it.each([
            [ 'is not being edited', 'poll-1' ],
            [ 'does not exist', 'missing' ]
        ])('returns state unchanged when the poll %s', (_, pollId) => {
            const state = createState({ polls: { 'poll-1': createPoll({ editing: false }) } });

            expect(reducer(state, { type: SET_POLL_EDIT_DRAFT, pollId, draft })).toBe(state);
        });

        it('drops the kept changes when the edited poll is saved', () => {
            const poll = createPoll({ editDraft: draft, editing: true });
            const saved = createPoll({ editing: false, question: 'Typed?', saved: true });
            const nextState = reducer(createState({ polls: { 'poll-1': poll } }), {
                type: SAVE_POLL,
                poll: saved
            });

            expect(nextState.polls['poll-1']).toEqual(saved);
        });
    });

    describe('RECEIVE_ANSWER', () => {
        it('returns state unchanged when poll does not exist', () => {
            const state = createState({ polls: { 'poll-1': createPoll() } });
            const nextState = reducer(state, {
                type: RECEIVE_ANSWER,
                answer: {
                    answers: [ true, false ],
                    pollId: 'missing-poll',
                    senderId: 'user-2',
                    voterName: 'Bob'
                }
            });

            expect(nextState).toBe(state);
            expect(mocks.loggerWarn).toHaveBeenCalledWith('Requested poll does not exist', { pollId: 'missing-poll' });
        });

        it('adds voters, avoids duplicates, and removes voters when deselected', () => {
            const poll = createPoll();
            let state = createState({ polls: { 'poll-1': poll } });

            // Bob votes for option 0.
            state = reducer(state, {
                type: RECEIVE_ANSWER,
                answer: {
                    answers: [ true, false ],
                    pollId: 'poll-1',
                    senderId: 'user-2',
                    voterName: 'Bob'
                }
            });
            expect(state.polls['poll-1'].answers).toEqual([
                { name: 'Yes', voters: [ { id: 'user-2', name: 'Bob' } ] },
                { name: 'No', voters: undefined }
            ]);

            // Repeating the same vote does not duplicate Bob.
            state = reducer(state, {
                type: RECEIVE_ANSWER,
                answer: {
                    answers: [ true, false ],
                    pollId: 'poll-1',
                    senderId: 'user-2',
                    voterName: 'Bob'
                }
            });
            expect(state.polls['poll-1'].answers[0].voters).toEqual([ { id: 'user-2', name: 'Bob' } ]);

            // Bob switches his vote from option 0 to option 1; option 0 voters becomes undefined.
            state = reducer(state, {
                type: RECEIVE_ANSWER,
                answer: {
                    answers: [ false, true ],
                    pollId: 'poll-1',
                    senderId: 'user-2',
                    voterName: 'Bob'
                }
            });
            expect(state.polls['poll-1'].answers).toEqual([
                { name: 'Yes', voters: undefined },
                { name: 'No', voters: [ { id: 'user-2', name: 'Bob' } ] }
            ]);
        });

        it('adds a voter to an existing frozen voters array without mutating it', () => {
            const frozenVoters = Object.freeze([ Object.freeze({ id: 'user-2', name: 'Bob' }) ]);
            const state = createState({
                polls: {
                    'poll-1': createPoll({
                        answers: Object.freeze([
                            Object.freeze({ name: 'Yes', voters: frozenVoters as unknown as Array<{ id: string; name: string; }> }),
                            Object.freeze({ name: 'No', voters: undefined })
                        ]) as unknown as IPollData['answers']
                    })
                }
            });

            const nextState = reducer(state, {
                type: RECEIVE_ANSWER,
                answer: {
                    answers: [ true, false ],
                    pollId: 'poll-1',
                    senderId: 'user-3',
                    voterName: 'Carol'
                }
            });

            expect(nextState.polls['poll-1'].answers[0].voters).toEqual([
                { id: 'user-2', name: 'Bob' },
                { id: 'user-3', name: 'Carol' }
            ]);
        });
    });

    describe('RECEIVE_POLL_CLOSED', () => {
        it('returns state unchanged when poll does not exist', () => {
            const state = createState();
            const nextState = reducer(state, {
                type: RECEIVE_POLL_CLOSED,
                pollId: 'missing-poll'
            });

            expect(nextState).toBe(state);
        });

        it('closes the poll and preserves local answers when server answers are absent or empty', () => {
            const localAnswers = [
                { name: 'Yes', voters: [ { id: 'user-2', name: 'Bob' } ] },
                { name: 'No' }
            ];
            const state = createState({
                polls: {
                    'poll-1': createPoll({ answers: localAnswers, changingVote: true })
                }
            });

            const closedWithoutAnswers = reducer(state, {
                type: RECEIVE_POLL_CLOSED,
                pollId: 'poll-1'
            });

            expect(closedWithoutAnswers.polls['poll-1']).toMatchObject({
                answers: localAnswers,
                changingVote: false,
                closed: true
            });

            const closedWithEmptyAnswers = reducer(state, {
                type: RECEIVE_POLL_CLOSED,
                pollId: 'poll-1',
                answers: []
            });

            expect(closedWithEmptyAnswers.polls['poll-1'].answers).toEqual(localAnswers);
        });

        it('replaces answers from server while preserving non-empty local voter names', () => {
            const state = createState({
                polls: {
                    'poll-1': createPoll({
                        answers: [
                            {
                                name: 'Yes',
                                voters: [
                                    { id: 'user-2', name: 'Bob (Renamed)' },
                                    { id: 'user-3', name: '' },
                                    { id: 'user-4', name: 'Rejected Visitor Vote' }
                                ]
                            },
                            { name: 'No' }
                        ]
                    })
                }
            });

            const nextState = reducer(state, {
                type: RECEIVE_POLL_CLOSED,
                pollId: 'poll-1',
                answers: [
                    {
                        name: 'Yes',
                        voters: [
                            { id: 'user-2', name: 'Bob' },
                            { id: 'user-3', name: 'Charlie' }
                        ]
                    },
                    { name: 'No' }
                ]
            });

            expect(nextState.polls['poll-1'].closed).toBe(true);
            expect(nextState.polls['poll-1'].answers).toEqual([
                {
                    name: 'Yes',
                    voters: [
                        { id: 'user-2', name: 'Bob (Renamed)' },
                        { id: 'user-3', name: 'Charlie' }
                    ]
                },
                { name: 'No' }
            ]);
        });
    });

    describe('REMOVE_POLL', () => {
        it('removes only the specified poll when multiple polls exist', () => {
            const poll1 = createPoll({ pollId: 'poll-1' });
            const poll2 = createPoll({ pollId: 'poll-2' });
            const state = createState({
                polls: {
                    'poll-1': poll1,
                    'poll-2': poll2
                },
                unreadPollsCount: 2
            });

            const nextState = reducer(state, {
                type: REMOVE_POLL,
                poll: poll1
            });

            expect(nextState).toEqual({
                polls: { 'poll-2': poll2 },
                unreadPollsCount: 2
            });
        });

        it('resets to initial state when removing the last poll', () => {
            const poll1 = createPoll({ pollId: 'poll-1' });
            const state = createState({
                polls: { 'poll-1': poll1 },
                unreadPollsCount: 1
            });

            const nextState = reducer(state, {
                type: REMOVE_POLL,
                poll: poll1
            });

            expect(nextState).toEqual({
                polls: {},
                unreadPollsCount: 0
            });
        });
    });
});
