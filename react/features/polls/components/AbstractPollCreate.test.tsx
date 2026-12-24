// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { setPollEditDraft } from '../actions';
import { IPollData } from '../types';

import AbstractPollCreate, { AbstractProps } from './AbstractPollCreate';

const dispatch = vi.fn();
let polls: { [pollId: string]: IPollData; };
let props: AbstractProps;

/**
 * Returns the redux state the form reads.
 *
 * @returns {Object}
 */
function getState() {
    return {
        'features/base/conference': {},
        'features/base/config': {},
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
vi.mock('../../base/connection/functions', () => ({ isServerFeatureSupported: () => false }));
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
 * @returns {Root}
 */
function render() {
    const root = createRoot(document.createElement('div'));

    flushSync(() => root.render(<PollCreate setCreateMode = { vi.fn() } />));

    return root;
}

describe('AbstractPollCreate', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('keeps the typed changes when the form closes during an edit', () => {
        polls = { 'poll-1': createPoll() };

        const root = render();

        flushSync(() => props.setQuestion('Lunch at noon?'));
        root.unmount();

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

        const root = render();

        expect(props.question).toBe('When?');
        expect(props.answers).toEqual([ { name: 'Noon' }, { name: 'One' } ]);
        expect(props.singleAnswer).toBe(true);
        expect(props.editingPollId).toBe('poll-1');
        root.unmount();
    });

    it('keeps nothing when the edit has ended before the form closes', () => {
        polls = { 'poll-1': createPoll() };

        const root = render();

        polls = { 'poll-1': createPoll({ editing: false }) };
        root.unmount();

        expect(dispatch).not.toHaveBeenCalled();
    });

    it('keeps nothing for a new poll', () => {
        polls = { 'poll-1': createPoll({ editing: false }) };

        const root = render();

        flushSync(() => props.setQuestion('New?'));
        root.unmount();

        expect(props.question).toBe('New?');
        expect(dispatch).not.toHaveBeenCalled();
    });
});
