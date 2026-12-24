// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { registerVote, removePoll, restoreVote, setVoteChanging } from '../actions';
import { IPollData } from '../types';

import AbstractPollAnswer, { AbstractProps } from './AbstractPollAnswer';

const answerPoll = vi.fn();
const createPollApi = vi.fn();
const dispatch = vi.fn();
const conference = { getPolls: () => ({ answerPoll, createPoll: createPollApi }) };

let poll: IPollData;
let props: AbstractProps;
let root: Root | undefined;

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
 * Creates a poll fixture for the tests.
 *
 * @param {Partial<IPollData>} overrides - Fields to override.
 * @returns {IPollData}
 */
function createPoll(overrides: Partial<IPollData> = {}): IPollData {
    return {
        answers: [ { name: 'Yes' }, { name: 'No' } ],
        changingVote: false,
        editing: false,
        lastVote: null,
        pollId: 'poll',
        question: 'Lunch?',
        saved: false,
        senderId: 'sender-1',
        showResults: false,
        singleAnswer: false,
        ...overrides
    };
}

/**
 * Renders the answer form for the current poll fixture.
 *
 * @param {string} pollId - The poll id to pass as prop.
 * @returns {Root}
 */
function render(pollId = 'poll') {
    root = createRoot(document.createElement('div'));

    flushSync(() => root?.render(<PollAnswer
        pollId = { pollId }
        setCreateMode = { vi.fn() } />));

    return root;
}

/**
 * Selects the second answer and submits the vote.
 *
 * @param {?Array<boolean>} lastVote - The previous vote.
 * @param {boolean} changingVote - Whether the form was opened from the results.
 * @returns {void}
 */
function submit(lastVote: boolean[] | null = null, changingVote = false) {
    poll = createPoll({ changingVote, lastVote });

    render();
    flushSync(() => props.setCheckbox(1, true));
    props.submitAnswer();
    root?.unmount();
    root = undefined;
}

describe('AbstractPollAnswer', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        root?.unmount();
        root = undefined;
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

    describe('vote initialisation', () => {
        it('initialises unselected answers when the participant has not voted', () => {
            poll = createPoll({
                answers: [ { name: 'A' }, { name: 'B' }, { name: 'C' } ],
                lastVote: null
            });

            render();

            expect(props.checkBoxStates).toEqual([ false, false, false ]);
        });

        it('initialises checkbox states from an existing vote', () => {
            poll = createPoll({
                answers: [ { name: 'A' }, { name: 'B' }, { name: 'C' } ],
                lastVote: [ true, false, true ]
            });

            render();

            expect(props.checkBoxStates).toEqual([ true, false, true ]);
        });

        it('does not mutate the original lastVote array when changing a selection', () => {
            const originalVote = [ true, false, false ];

            poll = createPoll({
                answers: [ { name: 'A' }, { name: 'B' }, { name: 'C' } ],
                lastVote: originalVote
            });

            render();
            flushSync(() => props.setCheckbox(1, true));

            expect(props.checkBoxStates).toEqual([ true, true, false ]);
            expect(originalVote).toEqual([ true, false, false ]);
        });
    });

    describe('single-answer voting', () => {
        it('selects an answer', () => {
            poll = createPoll({
                answers: [ { name: 'A' }, { name: 'B' }, { name: 'C' } ],
                singleAnswer: true
            });

            render();
            flushSync(() => props.setCheckbox(0, true));

            expect(props.checkBoxStates).toEqual([ true, false, false ]);
        });

        it('clears the previously selected answer when another is selected', () => {
            poll = createPoll({
                answers: [ { name: 'A' }, { name: 'B' }, { name: 'C' } ],
                singleAnswer: true
            });

            render();
            flushSync(() => props.setCheckbox(0, true));
            flushSync(() => props.setCheckbox(2, true));

            expect(props.checkBoxStates).toEqual([ false, false, true ]);
        });

        it('deselects the selected answer', () => {
            poll = createPoll({
                answers: [ { name: 'A' }, { name: 'B' }, { name: 'C' } ],
                lastVote: [ false, true, false ],
                singleAnswer: true
            });

            render();
            flushSync(() => props.setCheckbox(1, false));

            expect(props.checkBoxStates).toEqual([ false, false, false ]);
        });
    });

    describe('multiple-answer voting', () => {
        it('allows multiple answers to be selected simultaneously', () => {
            poll = createPoll({
                answers: [ { name: 'A' }, { name: 'B' }, { name: 'C' } ],
                singleAnswer: false
            });

            render();
            flushSync(() => props.setCheckbox(0, true));
            flushSync(() => props.setCheckbox(2, true));

            expect(props.checkBoxStates).toEqual([ true, false, true ]);
        });

        it('preserves other selected answers when one is deselected', () => {
            poll = createPoll({
                answers: [ { name: 'A' }, { name: 'B' }, { name: 'C' } ],
                lastVote: [ true, true, true ],
                singleAnswer: false
            });

            render();
            flushSync(() => props.setCheckbox(1, false));

            expect(props.checkBoxStates).toEqual([ true, false, true ]);
        });

        it('submits multiple selected answers with the poll id', () => {
            answerPoll.mockReturnValueOnce(Promise.resolve());
            poll = createPoll({
                answers: [ { name: 'A' }, { name: 'B' }, { name: 'C' } ],
                pollId: 'multi-poll',
                singleAnswer: false
            });

            render('multi-poll');
            flushSync(() => props.setCheckbox(0, true));
            flushSync(() => props.setCheckbox(2, true));
            props.submitAnswer();

            expect(answerPoll).toHaveBeenCalledWith('multi-poll', [ true, false, true ]);
            expect(dispatch).toHaveBeenCalledWith(registerVote('multi-poll', [ true, false, true ]));
        });
    });

    describe('skipping and cancelling', () => {
        it('dispatches registerVote with null and does not submit to the conference when skipping', () => {
            poll = createPoll({ pollId: 'skip-poll' });

            render('skip-poll');
            props.skipAnswer();

            expect(dispatch).toHaveBeenCalledWith(registerVote('skip-poll', null));
            expect(answerPoll).not.toHaveBeenCalled();
        });

        it('dispatches setVoteChanging(false) and does not submit to the conference when cancelling a vote change',
            () => {
                poll = createPoll({ changingVote: true, lastVote: [ true, false ], pollId: 'cancel-poll' });

                render('cancel-poll');
                props.skipChangeVote();

                expect(dispatch).toHaveBeenCalledWith(setVoteChanging('cancel-poll', false));
                expect(answerPoll).not.toHaveBeenCalled();
            });
    });

    describe('sending a saved poll', () => {
        it('calls conference.getPolls().createPoll and dispatches removePoll', () => {
            poll = createPoll({
                answers: [ { name: 'Pizza' }, { name: 'Tacos' } ],
                pollId: 'saved-poll',
                question: 'Dinner?',
                saved: true,
                singleAnswer: true
            });

            render('saved-poll');
            props.sendPoll();

            expect(createPollApi).toHaveBeenCalledWith(
                'saved-poll',
                'Dinner?',
                [ { name: 'Pizza' }, { name: 'Tacos' } ],
                { singleAnswer: true }
            );
            expect(dispatch).toHaveBeenCalledWith(removePoll(poll));
        });
    });
});
