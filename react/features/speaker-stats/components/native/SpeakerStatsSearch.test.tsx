// @vitest-environment happy-dom

import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import SpeakerStatsSearch from './SpeakerStatsSearch';

const input = vi.hoisted(() => {
    return { props: {} as { onChange: (text: string) => void; value: string; } };
});

// Render the component without React Native: keep the props given to the input, which is all the test needs.
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('react-native-paper', () => ({ withTheme: (component: unknown) => component }));
vi.mock('../../../base/icons/svg', () => ({ IconSearch: 'IconSearch' }));
vi.mock('../../../base/ui/components/native/Input', () => {
    return {
        default: (props: { onChange: (text: string) => void; value: string; }) => {
            input.props = props;

            return null;
        }
    };
});
vi.mock('../../actions.native', () => ({ initSearch: (criteria: string) => ({ type: 'INIT_SEARCH', criteria }) }));
vi.mock('../../functions', () => ({ isSpeakerStatsSearchDisabled: () => false }));
vi.mock('./styles', () => ({ default: {} }));

describe('SpeakerStatsSearch (native)', () => {
    let criteria: string;
    let root: Root;

    /**
     * Changes the text in the input. Like the native input, it reports the whole new text.
     *
     * @param {string} text - The new text.
     * @returns {void}
     */
    function change(text: string) {
        flushSync(() => input.props.onChange(text));
    }

    /**
     * Types the text one character at a time.
     *
     * @param {string} text - The text to type.
     * @returns {void}
     */
    function type(text: string) {
        for (const char of text) {
            change(input.props.value + char);
        }
    }

    /**
     * Whether the search criteria matches the text, and only the text, as the speaker stats list uses it.
     *
     * @param {string} text - The text.
     * @returns {boolean}
     */
    function searchesFor(text: string) {
        return new RegExp(`^${criteria}$`, 'i').test(text);
    }

    beforeEach(() => {
        const store = createStore((state = {}, action: AnyAction) => {
            if (action.type === 'INIT_SEARCH') {
                criteria = action.criteria;
            }

            return state;
        });

        criteria = '';
        root = createRoot(document.createElement('div'));
        flushSync(() => root.render(<Provider store = { store }><SpeakerStatsSearch /></Provider>));
    });

    afterEach(() => {
        root.unmount();
    });

    it.each([ 'john', 'john.doe', 'a+b (c)', 'x|y\\z' ])('shows %s as typed and searches for it literally', name => {
        type(name);

        expect(input.props.value).toBe(name);
        expect(searchesFor(name)).toBe(true);
    });

    it('follows backspacing and clearing', () => {
        type('a.b');
        change('a.');

        expect(input.props.value).toBe('a.');
        expect(searchesFor('a.')).toBe(true);

        change('');

        expect(input.props.value).toBe('');
        expect(criteria).toBe('');
    });
});
