// @vitest-environment jsdom
import React, { useCallback, useState } from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import main from '../../../../../lang/main.json';
import { AbstractProps } from '../AbstractPollResults';

import PollResults from './PollResults';

vi.mock('../../../base/icons/components/Icon', () => ({ default: () => null }));
vi.mock('../AbstractPollResults', () => ({ default: (component: Function) => component }));

const strings: Record<string, string> = main.polls.results;
const Results = PollResults as unknown as React.ComponentType<AbstractProps>;

/**
 * Translates a key with the strings of the English language file.
 *
 * @param {string} key - The key to translate.
 * @param {Object} values - The values to put in the string.
 * @returns {string} The key itself when there is no string for it.
 */
function t(key: string, values: Record<string, string | number> = {}) {
    const text = strings[key.replace('polls.results.', '')] ?? key;

    return text.replace(/{{ (\w+) }}/g, (_match, name) => String(values[name]));
}

describe('PollResults', () => {
    let container: HTMLDivElement;
    let root: Root;
    const changeVote = vi.fn();
    const onToggle = vi.fn();

    /**
     * Keeps the state of the details, as the abstract component does.
     *
     * @param {Object} props - The props of the component.
     * @returns {ReactElement}
     */
    const Poll = ({ closed = false }: { closed?: boolean; }) => {
        const [ showDetails, setShowDetails ] = useState(false);
        const toggleIsDetailed = useCallback(() => {
            onToggle();
            setShowDetails(details => !details);
        }, []);

        return (
            <Results
                answers = { [
                    { name: 'Red', percentage: 67, voterCount: 2, voters: [ { id: 'a', name: 'Ann' }, { id: 'b', name: 'Bob' } ] },
                    { name: 'Blue', percentage: 33, voterCount: 1, voters: [ { id: 'c', name: 'Cid' } ] },
                    { name: 'Green', percentage: 0, voterCount: 0, voters: [] }
                ] }
                canClose = { false }
                changeVote = { changeVote }
                closePoll = { vi.fn() }
                closed = { closed }
                creatorName = 'Ann'
                haveVoted = { true }
                pollId = 'poll'
                question = 'Which colour?'
                showDetails = { showDetails }
                t = { t }
                toggleIsDetailed = { toggleIsDetailed } />
        );
    };

    const getButton = (name: string) => Array.from(container.querySelectorAll('button'))
        .find(button => button.textContent === name) as HTMLButtonElement;

    const getVoterLists = () => Array.from(container.querySelectorAll('ul ul'))
        .map(list => list.getAttribute('aria-label'));

    /**
     * Presses Enter on a button. The browser sends a click when the default of the key press is not prevented, which
     * jsdom does not do.
     *
     * @param {HTMLButtonElement} button - The button.
     * @returns {void}
     */
    function pressEnter(button: HTMLButtonElement) {
        flushSync(() => {
            if (button.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter' }))) {
                button.click();
            }
        });
    }

    beforeEach(() => {
        vi.clearAllMocks();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        flushSync(() => root.render(<Poll />));
    });

    afterEach(() => {
        root.unmount();
        container.remove();
    });

    it('toggles the details once on Enter and exposes the state with a fixed name', () => {
        const button = getButton('Details');

        expect(button.getAttribute('aria-expanded')).toBe('false');
        expect(getVoterLists()).toEqual([]);

        pressEnter(button);

        expect(onToggle).toHaveBeenCalledTimes(1);
        expect(button.getAttribute('aria-expanded')).toBe('true');
        expect(button.textContent).toBe('Details');

        pressEnter(button);

        expect(button.getAttribute('aria-expanded')).toBe('false');
        expect(getVoterLists()).toEqual([]);
    });

    it('names each list of voters after its answer', () => {
        pressEnter(getButton('Details'));

        expect(getVoterLists()).toEqual([ 'Voters for Red', 'Voters for Blue' ]);
    });

    it('changes the vote once on Enter', () => {
        pressEnter(getButton('Change vote'));

        expect(changeVote).toHaveBeenCalledTimes(1);
    });

    it('exposes the votes and the percentage of each answer', () => {
        const bars = Array.from(container.querySelectorAll('[role="progressbar"]'));

        expect(bars.map(bar => bar.getAttribute('aria-valuetext')))
            .toEqual([ 'Votes: 2, 67 percent', 'Votes: 1, 33 percent', 'Votes: 0, 0 percent' ]);
        expect(bars.map(bar => document.getElementById(bar.getAttribute('aria-labelledby') ?? '')?.textContent))
            .toEqual([ 'Red', 'Blue', 'Green' ]);
    });

    it('keeps the details and drops the vote button when the poll is closed', () => {
        flushSync(() => root.render(<Poll closed = { true } />));
        pressEnter(getButton('Details'));

        expect(container.textContent).toContain('Voting has ended');
        expect(getButton('Change vote')).toBeUndefined();
        expect(getVoterLists()).toHaveLength(2);
    });
});
