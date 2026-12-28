// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AbstractProps } from '../AbstractPollAnswer';

import PollAnswer from './PollAnswer';

vi.mock('react-redux', () => ({ useDispatch: () => vi.fn() }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../AbstractPollAnswer', () => ({ default: (component: Function) => component }));
vi.mock('../../actions', () => ({ editPoll: vi.fn(), removePoll: vi.fn() }));
vi.mock('../../functions', () => ({ isSubmitAnswerDisabled: () => false }));
vi.mock('../../../base/icons/components/Icon', () => ({ default: () => null }));
vi.mock('../../../base/environment/utils', () => ({ isMobileBrowser: () => false }));

const t = (key: string) => key;

const Answer = PollAnswer as unknown as React.ComponentType<AbstractProps>;

describe('PollAnswer', () => {
    let container: HTMLDivElement;
    let root: Root;

    /**
     * Renders the voting card of an open poll.
     *
     * @param {boolean} singleAnswer - Whether only one answer can be chosen.
     * @returns {void}
     */
    function render(singleAnswer: boolean) {
        const poll = {
            answers: [ { name: 'Red' }, { name: 'Blue' } ],
            changingVote: false,
            pollId: 'poll',
            question: 'Which colour?',
            saved: false,
            singleAnswer
        } as unknown as AbstractProps['poll'];

        flushSync(() => root.render(
            <Answer
                canClose = { true }
                checkBoxStates = { [ false, false ] }
                closePoll = { vi.fn() }
                creatorName = 'Ann'
                poll = { poll }
                sendPoll = { vi.fn() }
                setCheckbox = { vi.fn() }
                setCreateMode = { vi.fn() }
                skipAnswer = { vi.fn() }
                skipChangeVote = { vi.fn() }
                submitAnswer = { vi.fn() }
                t = { t } />
        ));
    }

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        root.unmount();
        container.remove();
    });

    it.each([
        [ 'checkbox', false ],
        [ 'radio', true ]
    ])('groups the %s answers under the question', (type, singleAnswer) => {
        render(singleAnswer);

        const group = container.querySelector('fieldset');

        // The first child of the fieldset has to be the legend, or it does not name the group.
        expect(group?.firstElementChild?.tagName).toBe('LEGEND');
        expect(group?.firstElementChild?.textContent).toBe('Which colour?');
        expect(group?.querySelectorAll(`input[type="${type}"]`)).toHaveLength(2);
    });

    it('has no form that Enter on an answer could submit', () => {
        render(false);

        expect(container.querySelector('input')?.form).toBeNull();
    });
});
