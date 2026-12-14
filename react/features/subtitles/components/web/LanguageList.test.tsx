// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import LanguageList from './LanguageList';

vi.mock('react-i18next', () => {
    const t = (key: string) => key;

    return {
        useTranslation: () => {
            return { t };
        }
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
     * Renders the list.
     *
     * @param {Array<Object>} items - The languages.
     * @param {Function} callback - The callback for a selected language.
     * @returns {void}
     */
    function render(items: typeof ITEMS, callback: (lang: string) => void) {
        flushSync(() => {
            root.render(
                <LanguageList
                    items = { items }
                    onLanguageSelected = { callback }
                    selectedLanguage = 'translation-languages:en' />
            );
        });
    }

    /**
     * Returns the items of the list.
     *
     * @returns {Array<HTMLElement>}
     */
    function options() {
        return Array.from(container.querySelectorAll<HTMLElement>('[role="menuitemradio"]'));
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
        render(ITEMS, onLanguageSelected);
    });

    afterEach(() => {
        root.unmount();
        container.remove();
    });

    it('renders the languages as a named menu of radio items', () => {
        expect(container.querySelector('[role="menu"]')?.getAttribute('aria-label')).toBe('transcribing.subtitles');
        expect(options().map(option => option.getAttribute('aria-checked'))).toEqual([ 'false', 'true', 'false' ]);
    });

    it('keeps a single tab stop on the selected language', () => {
        expect(options().map(option => option.tabIndex)).toEqual([ -1, 0, -1 ]);
    });

    it('puts the tab stop on the first language when none is selected', () => {
        render(ITEMS.map(item => {
            return {
                ...item,
                selected: false
            };
        }), onLanguageSelected);

        expect(options().map(option => option.tabIndex)).toEqual([ 0, -1, -1 ]);
    });

    it('selects a language with Enter or Space', () => {
        press(options()[2], 'Enter');
        press(options()[0], ' ');

        expect(onLanguageSelected.mock.calls).toEqual([
            [ 'translation-languages:de' ],
            [ 'transcribing.subtitlesOff' ]
        ]);
    });

    it('moves between languages with the arrow keys and wraps around', () => {
        options()[1].focus();
        press(options()[1], 'ArrowDown');

        expect(document.activeElement).toBe(options()[2]);

        press(options()[2], 'ArrowDown');

        expect(document.activeElement).toBe(options()[0]);

        press(options()[0], 'ArrowUp');

        expect(document.activeElement).toBe(options()[2]);
        expect(onLanguageSelected).not.toHaveBeenCalled();
    });

    it('moves to the first and last language with Home and End', () => {
        options()[1].focus();
        press(options()[1], 'End');

        expect(document.activeElement).toBe(options()[2]);

        press(options()[2], 'Home');

        expect(document.activeElement).toBe(options()[0]);
    });

    it('selects with the latest callback after a re-render', () => {
        const latest = vi.fn();

        render(ITEMS, latest);
        flushSync(() => options()[2].click());

        expect(latest).toHaveBeenCalledWith('translation-languages:de');
        expect(onLanguageSelected).not.toHaveBeenCalled();
    });
});
