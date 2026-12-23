import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createPollEvent } from '../analytics/AnalyticsEvents';
import { sendAnalytics } from '../analytics/functions';
import { IStore } from '../app/types';
import { showErrorNotification } from '../notifications/actions';
import { NOTIFICATION_TIMEOUT_TYPE } from '../notifications/constants';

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
    SAVE_POLL
} from './actionTypes';
import {
    clearPolls,
    closePoll,
    editPoll,
    receiveAnswer,
    receivePoll,
    receivePollClosed,
    registerVote,
    removePoll,
    resetUnreadPollsCount,
    restoreVote,
    savePoll,
    setVoteChanging
} from './actions';
import { IAnswerData, IIncomingAnswerData, IPoll, IPollData } from './types';

vi.mock('../analytics/functions', () => ({
    sendAnalytics: vi.fn()
}));

vi.mock('../notifications/actions', () => ({
    showErrorNotification: vi.fn((props, timeoutType) => ({
        props,
        timeoutType,
        type: 'SHOW_NOTIFICATION'
    }))
}));

const createPoll = (overrides: Partial<IPoll> = {}): IPoll => ({
    answers: [
        { name: 'Yes', voters: [] },
        { name: 'No', voters: [] }
    ],
    closed: false,
    pollId: 'poll-1',
    question: 'Should we merge this?',
    senderId: 'participant-1',
    singleAnswer: true,
    ...overrides
});

const createPollData = (overrides: Partial<IPollData> = {}): IPollData => ({
    ...createPoll(),
    changingVote: false,
    editing: false,
    lastVote: null,
    saved: false,
    showResults: false,
    ...overrides
});

describe('polls actions', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('closePoll', () => {
        const createStoreMocks = (conference?: unknown) => {
            const dispatch = vi.fn() as unknown as IStore['dispatch'];
            const getState = vi.fn(() => ({
                'features/base/conference': {
                    conference
                }
            })) as unknown as IStore['getState'];

            return { dispatch, getState };
        };

        it('closes the poll and sends analytics when the backend succeeds', async () => {
            const closePromise = Promise.resolve();
            const pollsApi = { closePoll: vi.fn().mockReturnValue(closePromise) };
            const conference = { getPolls: vi.fn().mockReturnValue(pollsApi) };
            const { dispatch, getState } = createStoreMocks(conference);

            closePoll('poll-1')(dispatch, getState);
            await closePromise;
            await Promise.resolve();

            expect(getState).toHaveBeenCalledTimes(1);
            expect(conference.getPolls).toHaveBeenCalledTimes(1);
            expect(pollsApi.closePoll).toHaveBeenCalledWith('poll-1');
            expect(sendAnalytics).toHaveBeenCalledWith(createPollEvent('closed'));
            expect(showErrorNotification).not.toHaveBeenCalled();
            expect(dispatch).not.toHaveBeenCalled();
        });

        it('dispatches an error notification once when the server rejects closing', async () => {
            const closePromise = Promise.reject(new Error('not-allowed'));
            const pollsApi = { closePoll: vi.fn().mockReturnValue(closePromise) };
            const conference = { getPolls: vi.fn().mockReturnValue(pollsApi) };
            const { dispatch, getState } = createStoreMocks(conference);

            closePoll('poll-1')(dispatch, getState);
            await closePromise.catch(() => undefined);
            await Promise.resolve();

            expect(pollsApi.closePoll).toHaveBeenCalledWith('poll-1');
            expect(showErrorNotification).toHaveBeenCalledTimes(1);
            expect(showErrorNotification).toHaveBeenCalledWith({
                titleKey: 'polls.errors.closeFailed'
            }, NOTIFICATION_TIMEOUT_TYPE.LONG);
            expect(dispatch).toHaveBeenCalledTimes(1);
            expect(dispatch).toHaveBeenCalledWith({
                props: { titleKey: 'polls.errors.closeFailed' },
                timeoutType: NOTIFICATION_TIMEOUT_TYPE.LONG,
                type: 'SHOW_NOTIFICATION'
            });
            expect(sendAnalytics).toHaveBeenCalledWith(createPollEvent('closed'));
        });

        it('does not throw or notify when there is no active conference', () => {
            const { dispatch, getState } = createStoreMocks(undefined);

            expect(() => closePoll('poll-1')(dispatch, getState)).not.toThrow();
            expect(showErrorNotification).not.toHaveBeenCalled();
            expect(dispatch).not.toHaveBeenCalled();
            expect(sendAnalytics).toHaveBeenCalledWith(createPollEvent('closed'));
        });

        it.each([ undefined, null ])(
            'does not throw or notify when conference.getPolls() returns %s',
            pollsApi => {
                const conference = { getPolls: vi.fn().mockReturnValue(pollsApi) };
                const { dispatch, getState } = createStoreMocks(conference);

                expect(() => closePoll('poll-1')(dispatch, getState)).not.toThrow();
                expect(conference.getPolls).toHaveBeenCalledTimes(1);
                expect(showErrorNotification).not.toHaveBeenCalled();
                expect(dispatch).not.toHaveBeenCalled();
                expect(sendAnalytics).toHaveBeenCalledWith(createPollEvent('closed'));
            }
        );

        it('supports older polls APIs where closePoll returns undefined', () => {
            const pollsApi = { closePoll: vi.fn().mockReturnValue(undefined) };
            const conference = { getPolls: vi.fn().mockReturnValue(pollsApi) };
            const { dispatch, getState } = createStoreMocks(conference);

            expect(() => closePoll('poll-1')(dispatch, getState)).not.toThrow();
            expect(pollsApi.closePoll).toHaveBeenCalledWith('poll-1');
            expect(sendAnalytics).toHaveBeenCalledWith(createPollEvent('closed'));
            expect(showErrorNotification).not.toHaveBeenCalled();
            expect(dispatch).not.toHaveBeenCalled();
        });
    });

    describe('receivePoll', () => {
        it.each([ true, false ])('returns RECEIVE_POLL with notify=%s', notify => {
            const poll = createPoll();

            expect(receivePoll(poll, notify)).toEqual({
                type: RECEIVE_POLL,
                poll,
                notify
            });
        });
    });

    describe('receiveAnswer', () => {
        it('returns RECEIVE_ANSWER with the incoming answer payload', () => {
            const answer: IIncomingAnswerData = {
                answers: [ true, false ],
                pollId: 'poll-1',
                senderId: 'participant-2',
                voterName: 'Alice'
            };

            expect(receiveAnswer(answer)).toEqual({
                type: RECEIVE_ANSWER,
                answer
            });
        });
    });

    describe('registerVote', () => {
        it.each<{ answers: Array<boolean> | null; }>([
            { answers: [ true, false ] },
            { answers: null }
        ])('returns REGISTER_VOTE with answers=$answers', ({ answers }) => {
            expect(registerVote('poll-1', answers)).toEqual({
                type: REGISTER_VOTE,
                pollId: 'poll-1',
                answers
            });
        });
    });

    describe('restoreVote', () => {
        it.each<{ answers: Array<boolean> | null; showResults: boolean; }>([
            { answers: [ true, false ], showResults: true },
            { answers: [ false, true ], showResults: false },
            { answers: null, showResults: true },
            { answers: null, showResults: false }
        ])('returns RESTORE_VOTE with answers=$answers and showResults=$showResults', ({ answers, showResults }) => {
            expect(restoreVote('poll-1', answers, showResults)).toEqual({
                type: RESTORE_VOTE,
                pollId: 'poll-1',
                answers,
                showResults
            });
        });
    });

    describe('receivePollClosed', () => {
        it('preserves explicitly supplied answers', () => {
            const answers: Array<IAnswerData> = [
                { name: 'Yes', voters: [ { id: 'p-1', name: 'Alice' } ] },
                { name: 'No', voters: [] }
            ];

            expect(receivePollClosed('poll-1', answers)).toEqual({
                type: RECEIVE_POLL_CLOSED,
                answers,
                pollId: 'poll-1'
            });
        });

        it('keeps answers undefined when omitted', () => {
            expect(receivePollClosed('poll-1')).toEqual({
                type: RECEIVE_POLL_CLOSED,
                answers: undefined,
                pollId: 'poll-1'
            });
        });
    });

    describe('poll lifecycle actions', () => {
        it('clearPolls returns CLEAR_POLLS', () => {
            expect(clearPolls()).toEqual({ type: CLEAR_POLLS });
        });

        it.each([ true, false ])('setVoteChanging returns CHANGE_VOTE with value=%s', value => {
            expect(setVoteChanging('poll-1', value)).toEqual({
                type: CHANGE_VOTE,
                pollId: 'poll-1',
                value
            });
        });

        it('resetUnreadPollsCount returns RESET_UNREAD_POLLS_COUNT', () => {
            expect(resetUnreadPollsCount()).toEqual({ type: RESET_UNREAD_POLLS_COUNT });
        });

        it('savePoll returns SAVE_POLL with the poll data', () => {
            const poll = createPollData({ saved: true });

            expect(savePoll(poll)).toEqual({
                type: SAVE_POLL,
                poll
            });
        });

        it.each([ true, false ])('editPoll returns EDIT_POLL with editing=%s', editing => {
            expect(editPoll('poll-1', editing)).toEqual({
                type: EDIT_POLL,
                pollId: 'poll-1',
                editing
            });
        });

        it('removePoll returns REMOVE_POLL with the poll', () => {
            const poll = createPoll();

            expect(removePoll(poll)).toEqual({
                type: REMOVE_POLL,
                poll
            });
        });
    });
});
