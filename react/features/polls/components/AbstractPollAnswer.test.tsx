// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { registerVote, restoreVote } from '../actions';

import AbstractPollAnswer, { AbstractProps } from './AbstractPollAnswer';

const answerPoll = vi.fn();
const dispatch = vi.fn();
const conference = { getPolls: () => ({ answerPoll }) };

let poll: { answers: string[]; changingVote: boolean; lastVote: boolean[] | null; };
let props: AbstractProps;

vi.mock('react-redux', () => ({
    useDispatch: () => dispatch,
    useSelector: (selector: Function) => selector({ 'features/base/conference': { conference } })
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: vi.fn() }) }));
vi.mock('../../analytics/AnalyticsEvents', () => ({ createPollEvent: vi.fn() }));
vi.mock('../../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../../base/participants/functions', () => ({ getParticipantDisplayName: vi.fn() }));
vi.mock('../../base/util/hooks', () => ({ useBoundSelector: vi.fn() }));
vi.mock('../../notifications/actions', () => ({ showErrorNotification: (notification: object) => notification }));
vi.mock('../hooks.any', () => ({ useClosePoll: () => ({}) }));
vi.mock('../functions', () => ({ getPoll: () => () => poll }));

const PollAnswer = AbstractPollAnswer(current => {
    props = current;

    return null;
});

/**
 * Selects the second answer and submits the vote.
 *
 * @param {?Array<boolean>} lastVote - The previous vote.
 * @param {boolean} changingVote - Whether the form was opened from the results.
 * @returns {void}
 */
function submit(lastVote: boolean[] | null = null, changingVote = false) {
    poll = { answers: [ 'Yes', 'No' ], changingVote, lastVote };

    const root = createRoot(document.createElement('div'));

    flushSync(() => root.render(<PollAnswer
        pollId = 'poll'
        setCreateMode = { vi.fn() } />));
    flushSync(() => props.setCheckbox(1, true));
    props.submitAnswer();
    root.unmount();
}

describe('AbstractPollAnswer', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('registers the vote before the request settles', () => {
        answerPoll.mockReturnValueOnce(new Promise(vi.fn()));
        submit();

        expect(answerPoll).toHaveBeenCalledWith('poll', [ false, true ]);
        expect(dispatch).toHaveBeenCalledWith(registerVote('poll', [ false, true ]));
    });

    it.each([
        { lastVote: null, changingVote: false, error: 'not-allowed', titleKey: 'polls.errors.voteNotCounted' },
        { lastVote: null, changingVote: true, error: 'failed', titleKey: 'polls.errors.voteFailed' },
        { lastVote: [ true, false ], changingVote: true, error: 'failed', titleKey: 'polls.errors.voteFailed' }
    ])('restores $lastVote on rejection when changingVote is $changingVote', async ({
        lastVote, changingVote, error, titleKey
    }) => {
        answerPoll.mockRejectedValueOnce(new Error(error));
        submit(lastVote, changingVote);
        await Promise.resolve();

        expect(dispatch).toHaveBeenCalledWith({ titleKey });
        expect(dispatch).toHaveBeenLastCalledWith(restoreVote('poll', lastVote, changingVote));
    });

    it('registers the vote when answerPoll returns void', () => {
        answerPoll.mockReturnValueOnce(undefined);
        submit();

        expect(dispatch).toHaveBeenCalledWith(registerVote('poll', [ false, true ]));
    });
});
