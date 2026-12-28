// @vitest-environment jsdom
import React, { FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { savePoll, setPollEditDraft } from '../actions';
import { ANSWERS_LIMIT, POLLS_SINGLE_ANSWER_FEATURE } from '../constants';
import { IPollData } from '../types';

import AbstractPollCreate, { AbstractProps } from './AbstractPollCreate';

const dispatch = vi.fn();
let polls: { [pollId: string]: IPollData; };
let props: AbstractProps;
let serverFeatureSupported = false;
let showPollSingleAnswerSetting = false;
let root: Root | undefined;

/**
 * Returns the redux state the form reads.
 *
 * @returns {Object}
 */
function getState() {
    return {
        'features/base/conference': {},
        'features/base/config': { showPollSingleAnswerSetting },
        'features/polls': { polls }
    };
}

vi.mock('react-redux', () => ({
    shallowEqual: (a: unknown, b: unknown) => a === b,
    useDispatch: () => dispatch,
    useSelector: (selector: Function) => selector(getState()),
    useStore: () => ({ dispatch, getState })
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: vi.fn() }) }));
vi.mock('../../analytics/AnalyticsEvents', () => ({ createPollEvent: vi.fn() }));
vi.mock('../../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../../base/connection/functions', () => ({
    isServerFeatureSupported: (_state: unknown, feature: string) =>
        feature === POLLS_SINGLE_ANSWER_FEATURE && serverFeatureSupported
}));
vi.mock('../../base/participants/functions', () => ({ getLocalParticipant: () => ({ id: 'local' }) }));

const PollCreate = AbstractPollCreate(current => {
    props = current;

    return null;
});

/**
 * Creates a poll for the tests.
 *
 * @param {Partial<IPollData>} overrides - Fields to override.
 * @returns {IPollData}
 */
function createPoll(overrides: Partial<IPollData> = {}): IPollData {
    return {
        answers: [ { name: 'Yes' }, { name: 'No' } ],
        changingVote: false,
        editing: true,
        lastVote: null,
        pollId: 'poll-1',
        question: 'Lunch?',
        saved: true,
        senderId: 'local',
        showResults: false,
        ...overrides
    };
}

/**
 * Renders the create form.
 *
 * @param {Function} setCreateMode - Callback to exit create mode.
 * @returns {Root}
 */
function render(setCreateMode = vi.fn()) {
    root = createRoot(document.createElement('div'));

    flushSync(() => root?.render(<PollCreate setCreateMode = { setCreateMode } />));

    return root;
}

/**
 * Sets the question and answers for the currently mounted form.
 *
 * @param {string} question - The poll question.
 * @param {Array<string>} answerNames - The answer texts.
 * @returns {void}
 */
function fillForm(question: string, answerNames: string[]) {
    flushSync(() => props.setQuestion(question));
    answerNames.forEach((name, index) => {
        if (index >= props.answers.length) {
            flushSync(() => props.addAnswer());
        }
        flushSync(() => props.setAnswer(index, { name }));
    });
}

describe('AbstractPollCreate', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        polls = {};
        serverFeatureSupported = false;
        showPollSingleAnswerSetting = false;
    });

    afterEach(() => {
        root?.unmount();
        root = undefined;
    });

    it('keeps the typed changes when the form closes during an edit', () => {
        polls = { 'poll-1': createPoll() };

        const mounted = render();

        flushSync(() => props.setQuestion('Lunch at noon?'));
        mounted.unmount();
        root = undefined;

        expect(dispatch).toHaveBeenCalledWith(setPollEditDraft('poll-1', {
            answers: [ { name: 'Yes' }, { name: 'No' } ],
            question: 'Lunch at noon?',
            singleAnswer: false
        }));
    });

    it('opens the edit with the kept changes', () => {
        polls = {
            'poll-1': createPoll({
                editDraft: { answers: [ { name: 'Noon' }, { name: 'One' } ], question: 'When?', singleAnswer: true }
            })
        };

        render();

        expect(props.question).toBe('When?');
        expect(props.answers).toEqual([ { name: 'Noon' }, { name: 'One' } ]);
        expect(props.singleAnswer).toBe(true);
        expect(props.editingPollId).toBe('poll-1');
    });

    it('keeps nothing when the edit has ended before the form closes', () => {
        polls = { 'poll-1': createPoll() };

        const mounted = render();

        polls = { 'poll-1': createPoll({ editing: false }) };
        mounted.unmount();
        root = undefined;

        expect(dispatch).not.toHaveBeenCalled();
    });

    it('keeps nothing for a new poll', () => {
        polls = { 'poll-1': createPoll({ editing: false }) };

        const mounted = render();

        flushSync(() => props.setQuestion('New?'));
        mounted.unmount();
        root = undefined;

        expect(props.question).toBe('New?');
        expect(dispatch).not.toHaveBeenCalled();
    });

    describe('form validation', () => {
        it('prevents submission when the question is empty or whitespace-only', () => {
            render();

            fillForm('   ', [ 'Yes', 'No' ]);

            expect(props.isSubmitDisabled).toBe(true);
        });

        it('prevents submission when fewer than two valid answers are provided', () => {
            render();

            fillForm('Lunch?', [ 'Yes', '   ' ]);

            expect(props.isSubmitDisabled).toBe(true);
        });

        it('prevents submission when answers are duplicated', () => {
            render();

            fillForm('Lunch?', [ 'Yes', ' Yes ' ]);

            expect(props.isSubmitDisabled).toBe(true);
        });

        it('enables submission with a valid question and distinct answers', () => {
            render();

            fillForm('Lunch?', [ 'Pizza', 'Salad' ]);

            expect(props.isSubmitDisabled).toBe(false);
        });

        it('does not dispatch savePoll or exit create mode on invalid submission', () => {
            const setCreateMode = vi.fn();

            render(setCreateMode);
            fillForm('', [ 'Yes', 'No' ]);

            const preventDefault = vi.fn();

            props.onSubmit({ preventDefault } as unknown as FormEvent<HTMLFormElement>);

            expect(preventDefault).toHaveBeenCalled();
            expect(dispatch).not.toHaveBeenCalled();
            expect(setCreateMode).not.toHaveBeenCalled();
        });
    });

    describe('answer management', () => {
        it('initialises a new poll with two empty answers', () => {
            render();

            expect(props.answers).toEqual([ { name: '' }, { name: '' } ]);
        });

        it('adds an answer at the end', () => {
            render();
            fillForm('Lunch?', [ 'Pizza', 'Salad' ]);

            flushSync(() => props.addAnswer());

            expect(props.answers).toEqual([ { name: 'Pizza' }, { name: 'Salad' }, { name: '' } ]);
        });

        it('inserts an answer at a specified position', () => {
            render();
            fillForm('Lunch?', [ 'Pizza', 'Salad' ]);

            flushSync(() => props.addAnswer(1));

            expect(props.answers).toEqual([ { name: 'Pizza' }, { name: '' }, { name: 'Salad' } ]);
        });

        it('does not add answers beyond ANSWERS_LIMIT', () => {
            polls = {
                'poll-1': createPoll({
                    answers: Array.from({ length: ANSWERS_LIMIT }, (_, i) => ({ name: `Option ${i}` }))
                })
            };

            render();

            flushSync(() => props.addAnswer());

            expect(props.answers).toHaveLength(ANSWERS_LIMIT);
        });

        it('removes the answer at the specified position', () => {
            polls = {
                'poll-1': createPoll({
                    answers: [ { name: 'Pizza' }, { name: 'Pasta' }, { name: 'Salad' } ]
                })
            };

            render();

            flushSync(() => props.removeAnswer(1));

            expect(props.answers).toEqual([ { name: 'Pizza' }, { name: 'Salad' } ]);
        });

        it('does not remove answers below the minimum of two', () => {
            render();
            fillForm('Lunch?', [ 'Pizza', 'Salad' ]);

            flushSync(() => props.removeAnswer(0));

            expect(props.answers).toEqual([ { name: 'Pizza' }, { name: 'Salad' } ]);
        });

        it('updates one answer while preserving the others', () => {
            render();
            fillForm('Lunch?', [ 'Pizza', 'Salad' ]);

            flushSync(() => props.setAnswer(1, { name: 'Soup' }));

            expect(props.answers).toEqual([ { name: 'Pizza' }, { name: 'Soup' } ]);
        });
    });

    describe('saving a poll', () => {
        it('dispatches savePoll with normalised answers, initialised flags and generated id', () => {
            const setCreateMode = vi.fn();
            const preventDefault = vi.fn();

            render(setCreateMode);
            fillForm('Lunch?', [ '  Pizza  ', '   ', 'Salad' ]);

            props.onSubmit({ preventDefault } as unknown as FormEvent<HTMLFormElement>);

            expect(preventDefault).toHaveBeenCalled();
            expect(dispatch).toHaveBeenCalledTimes(1);

            const dispatchedAction = dispatch.mock.calls[0][0];

            expect(dispatchedAction.type).toBe(savePoll(dispatchedAction.poll).type);
            expect(dispatchedAction.poll).toEqual({
                answers: [ { name: 'Pizza' }, { name: 'Salad' } ],
                changingVote: false,
                editing: false,
                lastVote: null,
                pollId: expect.any(String),
                question: 'Lunch?',
                saved: true,
                senderId: 'local',
                showResults: false,
                singleAnswer: false
            });
            expect(dispatchedAction.poll.pollId.length).toBeGreaterThan(0);
            expect(setCreateMode).toHaveBeenCalledWith(false);
        });

        it('preserves the poll id when editing an existing poll', () => {
            const setCreateMode = vi.fn();

            polls = {
                'existing-poll': createPoll({
                    answers: [ { name: 'Yes' }, { name: 'No' } ],
                    pollId: 'existing-poll',
                    question: 'Original?'
                })
            };

            render(setCreateMode);
            flushSync(() => props.setQuestion('Updated?'));

            props.onSubmit();

            expect(dispatch).toHaveBeenCalledWith(savePoll({
                answers: [ { name: 'Yes' }, { name: 'No' } ],
                changingVote: false,
                editing: false,
                lastVote: null,
                pollId: 'existing-poll',
                question: 'Updated?',
                saved: true,
                senderId: 'local',
                showResults: false,
                singleAnswer: false
            }));
            expect(setCreateMode).toHaveBeenCalledWith(false);
        });
    });

    describe('single-answer configuration', () => {
        it('enables single-answer option when config and server support both allow it', () => {
            showPollSingleAnswerSetting = true;
            serverFeatureSupported = true;

            render();

            expect(props.showSingleAnswer).toBe(true);
        });

        it('hides single-answer option when config disables it', () => {
            showPollSingleAnswerSetting = false;
            serverFeatureSupported = true;

            render();

            expect(props.showSingleAnswer).toBe(false);
        });

        it('hides single-answer option when server support is unavailable', () => {
            showPollSingleAnswerSetting = true;
            serverFeatureSupported = false;

            render();

            expect(props.showSingleAnswer).toBe(false);
        });

        it('updates the saved poll payload when singleAnswer is changed', () => {
            showPollSingleAnswerSetting = true;
            serverFeatureSupported = true;

            render();
            fillForm('Lunch?', [ 'Pizza', 'Salad' ]);
            flushSync(() => props.setSingleAnswer(true));

            props.onSubmit();

            expect(dispatch).toHaveBeenCalledTimes(1);
            expect(dispatch.mock.calls[0][0].poll.singleAnswer).toBe(true);
        });
    });
});
