// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Reducer } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../../app/types';
import ReducerRegistry from '../../base/redux/ReducerRegistry';
import { RECEIVE_POLL_CLOSED, REGISTER_VOTE } from '../actionTypes';
import { shouldShowResults } from '../functions';
import type { IPollsState } from '../reducer';
// eslint-disable-next-line no-duplicate-imports
import '../reducer';
import { IPollData } from '../types';

import AbstractPollAnswer, { AbstractProps } from './AbstractPollAnswer';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: vi.fn() }) }));
vi.mock('../../analytics/AnalyticsEvents', () => ({ createPollEvent: vi.fn() }));
vi.mock('../../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../../base/connection/functions', () => ({}));
vi.mock('../../base/jwt/functions', () => ({}));
vi.mock('../../base/participants/functions', () => ({ getParticipantDisplayName: vi.fn() }));
vi.mock('../../base/util/hooks', () => ({ useBoundSelector: () => '' }));
vi.mock('../../notifications/actions', () => ({
    showErrorNotification: ({ titleKey }: { titleKey: string; }) => ({ type: 'error', titleKey })
}));
vi.mock('../../notifications/constants', () => ({ NOTIFICATION_TIMEOUT_TYPE: { LONG: 'long' } }));
vi.mock('../../visitors/functions', () => ({}));
vi.mock('../hooks.any', () => ({ useClosePoll: () => ({}) }));
vi.mock('../logger', () => ({ default: {} }));

const pollId = 'poll-1';
const answerPoll = vi.fn();
const reducer: Reducer<IPollsState> = ReducerRegistry._elements['features/polls'];
let state: IReduxState;
const dispatch = vi.fn((action: { type: string; }) => {
    state['features/polls'] = reducer(state['features/polls'], action);
});
let root: Root;
let props: AbstractProps;

vi.mock('react-redux', () => ({
    useDispatch: () => dispatch,
    useSelector: (selector: (state: IReduxState) => unknown) => selector(state)
}));

const PollAnswer = AbstractPollAnswer(input => {
    props = input;

    return null;
});

/**
 * Mounts the form and selects the second answer.
 *
 * @param {boolean[] | null} lastVote - Previously accepted vote.
 * @returns {void}
 */
function renderForm(lastVote: boolean[] | null = null) {
    const poll: IPollData = {
        answers: [ { name: 'Yes' }, { name: 'No' } ],
        changingVote: Boolean(lastVote),
        editing: false,
        lastVote,
        pollId,
        question: 'Continue?',
        saved: false,
        senderId: undefined,
        showResults: false,
        singleAnswer: true
    };

    state = {
        'features/base/conference': { conference: { getPolls: () => ({ answerPoll }) } },
        'features/polls': { polls: { [pollId]: poll }, unreadPollsCount: 0 }
    } as unknown as IReduxState;

    flushSync(() => root.render(<PollAnswer
        pollId = { pollId }
        setCreateMode = { vi.fn() } />));
    flushSync(() => props.setCheckbox(1, true));
}

describe('AbstractPollAnswer', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        root = createRoot(document.createElement('div'));
    });

    afterEach(() => root.unmount());

    it('registers once after confirmation and ignores repeated submissions', async () => {
        const request = Promise.withResolvers<void>();

        answerPoll.mockReturnValueOnce(request.promise);
        renderForm();
        const submission = props.submitAnswer();

        props.submitAnswer();
        expect(answerPoll).toHaveBeenCalledExactlyOnceWith(pollId, [ false, true ]);
        expect(dispatch).not.toHaveBeenCalled();
        expect(shouldShowResults(pollId)(state)).toBe(false);

        request.resolve();
        await submission;

        expect(dispatch).toHaveBeenCalledExactlyOnceWith({
            type: REGISTER_VOTE,
            pollId,
            answers: [ false, true ]
        });
        expect(shouldShowResults(pollId)(state)).toBe(true);
    });

    it('leaves the first vote unset and allows a retry', async () => {
        answerPoll.mockRejectedValueOnce(new Error('failed'));
        renderForm();
        await props.submitAnswer();

        expect(dispatch).toHaveBeenCalledExactlyOnceWith({ type: 'error', titleKey: 'polls.errors.voteFailed' });
        expect(state['features/polls'].polls[pollId].lastVote).toBeNull();
        expect(shouldShowResults(pollId)(state)).toBe(false);

        answerPoll.mockResolvedValueOnce(undefined);
        await props.submitAnswer();
        expect(state['features/polls'].polls[pollId].lastVote).toEqual([ false, true ]);
    });

    it('keeps the accepted vote and stays in change mode on rejection', async () => {
        answerPoll.mockRejectedValueOnce(new Error('failed'));
        renderForm([ true, false ]);
        await props.submitAnswer();

        expect(state['features/polls'].polls[pollId]).toMatchObject({
            changingVote: true,
            lastVote: [ true, false ]
        });
        expect(shouldShowResults(pollId)(state)).toBe(false);
    });

    it('shows the closed-poll error and results if the poll closes during submission', async () => {
        answerPoll.mockRejectedValueOnce(new Error('not-allowed'));
        renderForm();
        const submission = props.submitAnswer();

        state['features/polls'] = reducer(state['features/polls'], { type: RECEIVE_POLL_CLOSED, pollId });
        await submission;

        expect(dispatch).toHaveBeenCalledExactlyOnceWith({ type: 'error', titleKey: 'polls.errors.voteNotCounted' });
        expect(state['features/polls'].polls[pollId].lastVote).toBeNull();
        expect(shouldShowResults(pollId)(state)).toBe(true);
    });

    it('registers immediately when answerPoll returns void', () => {
        answerPoll.mockReturnValueOnce(undefined);
        renderForm();
        props.submitAnswer();

        expect(state['features/polls'].polls[pollId].lastVote).toEqual([ false, true ]);
        expect(shouldShowResults(pollId)(state)).toBe(true);
    });
});
