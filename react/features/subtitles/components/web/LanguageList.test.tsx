// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import LanguageList from './LanguageList';

vi.mock('../../../base/i18n/functions', () => {
    const t = (key: string) => key;

    return {
        translate: (Component: React.ComponentType<any>) => (props: object) =>
            React.createElement(Component, {
                ...props,
                t
            })
    };
});
vi.mock('../../../base/icons/svg', async (importOriginal: () => Promise<object>) => {
    return {
        ...await importOriginal(),
        IconCheck: () => null
    };
});

const ITEMS = [
    {
        id: 'off',
        lang: 'transcribing.subtitlesOff',
        selected: false
    },
    {
        id: 'en',
        lang: 'translation-languages:en',
        selected: true
    },
    {
        id: 'de',
        lang: 'translation-languages:de',
        selected: false
    }
];

describe('LanguageList', () => {
    let container: HTMLDivElement;
    let onLanguageSelected: Mock<(lang: string) => void>;
    let root: Root;

    /**
     * Returns the radio buttons of the list.
     *
     * @returns {Array<HTMLElement>}
     */
    function radios() {
        return Array.from(container.querySelectorAll<HTMLElement>('[role="radio"]'));
    }

    /**
     * Presses a key on the given element.
     *
     * @param {Element} element - The element which has the focus.
     * @param {string} key - The key.
     * @returns {void}
     */
    function press(element: Element, key: string) {
        flushSync(() => {
            element.dispatchEvent(new KeyboardEvent('keydown', {
                bubbles: true,
                key
            }));
        });
    }

    beforeEach(() => {
        onLanguageSelected = vi.fn();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        flushSync(() => {
            root.render(
                <LanguageList
                    items = { ITEMS }
                    onLanguageSelected = { onLanguageSelected }
                    selectedLanguage = 'translation-languages:en' />
            );
        });
    });

    afterEach(() => {
        root.unmount();
        container.remove();
    });

    it('renders the languages as a group of focusable radio buttons', () => {
        expect(container.querySelector('[role="radiogroup"]')?.getAttribute('aria-label')).toBe('transcribing.subtitles');
        expect(radios().map(radio => radio.getAttribute('aria-checked'))).toEqual([ 'false', 'true', 'false' ]);
        expect(radios().map(radio => radio.tabIndex)).toEqual([ 0, 0, 0 ]);
    });

    it('selects a language with Enter or Space', () => {
        press(radios()[2], 'Enter');
        press(radios()[0], ' ');

        expect(onLanguageSelected.mock.calls).toEqual([
            [ 'translation-languages:de' ],
            [ 'transcribing.subtitlesOff' ]
        ]);
    });

    it('moves between languages with the arrow keys', () => {
        radios()[1].focus();
        press(radios()[1], 'ArrowDown');

        expect(document.activeElement).toBe(radios()[2]);

        press(radios()[2], 'ArrowUp');

        expect(document.activeElement).toBe(radios()[1]);
        expect(onLanguageSelected).not.toHaveBeenCalled();
    });

    it('selects with the latest callback after a re-render', () => {
        const latest = vi.fn();

        flushSync(() => {
            root.render(
                <LanguageList
                    items = { ITEMS }
                    onLanguageSelected = { latest }
                    selectedLanguage = 'translation-languages:en' />
            );
        });
        flushSync(() => radios()[2].click());

        expect(latest).toHaveBeenCalledWith('translation-languages:de');
        expect(onLanguageSelected).not.toHaveBeenCalled();
    });
});
