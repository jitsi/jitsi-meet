// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import MultiSelect from './MultiSelect';

vi.mock('react-i18next', () => {
    const t = (key: string, options?: { name?: string; }) => (options?.name ? `${key}(${options.name})` : key);

    return {
        useTranslation: () => {
            return { t };
        }
    };
});
vi.mock('../../../icons/svg', async (importOriginal: () => Promise<object>) => {
    const icon = () => null;

    return {
        ...await importOriginal(),
        IconCloseCircle: icon,
        IconCloseLarge: icon
    };
});

const ITEMS = [
    {
        content: 'Alice',
        value: 'alice'
    },
    {
        content: 'Bob',
        isDisabled: true,
        value: 'bob'
    },
    {
        content: 'Carol',
        value: 'carol'
    }
];

describe('MultiSelect', () => {
    let container: HTMLDivElement;
    let onParentKeyDown: Mock<(e: React.KeyboardEvent) => void>;
    let onRemoved: Mock<(item: object) => void>;
    let onSelected: Mock<(item: object) => void>;
    let root: Root;

    /**
     * Renders the select inside a parent which listens for key presses, like the invite form does.
     *
     * @param {Array<Object>} items - The suggestions.
     * @returns {void}
     */
    function render(items: typeof ITEMS) {
        flushSync(() => {
            root.render(
                <div onKeyDown = { onParentKeyDown }>
                    <MultiSelect
                        id = 'invite-input'
                        isOpen = { true }
                        items = { items }
                        noMatchesText = 'No matches'
                        onRemoved = { onRemoved }
                        onSelected = { onSelected }
                        selectedItems = { [ ITEMS[0], ITEMS[2] ] } />
                </div>
            );
        });
    }

    /**
     * Presses a key on the given element.
     *
     * @param {Element | null | undefined} element - The element which has the focus.
     * @param {string} key - The key.
     * @returns {void}
     */
    function press(element: Element | null | undefined, key: string) {
        flushSync(() => {
            element?.dispatchEvent(new KeyboardEvent('keydown', {
                bubbles: true,
                key
            }));
        });
    }

    /**
     * Returns the suggestion with the given text.
     *
     * @param {string} text - The text of the suggestion.
     * @returns {HTMLElement | undefined}
     */
    function option(text: string) {
        return Array.from(container.querySelectorAll<HTMLElement>('[role="option"]'))
            .find(element => element.textContent?.includes(text));
    }

    beforeEach(() => {
        onParentKeyDown = vi.fn();
        onRemoved = vi.fn();
        onSelected = vi.fn();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        render(ITEMS);
    });

    afterEach(() => {
        root.unmount();
        container.remove();
    });

    it('lists the suggestions in a named listbox with a single tab stop', () => {
        expect(container.querySelector('[role="listbox"]')?.getAttribute('aria-label')).toBe('dialog.suggestions');
        expect(option('Alice')?.tabIndex).toBe(-1);
        expect(option('Bob')?.getAttribute('aria-disabled')).toBe('true');
        expect(option('Bob')?.hasAttribute('tabindex')).toBe(false);
    });

    it('moves from the field to the first suggestion with ArrowDown', () => {
        const input = document.getElementById('invite-input');

        input?.focus();
        press(input, 'ArrowDown');

        expect(document.activeElement).toBe(option('Alice'));
    });

    it('skips disabled suggestions with the arrow keys and goes back to the field', () => {
        option('Alice')?.focus();
        press(option('Alice'), 'ArrowDown');

        expect(document.activeElement).toBe(option('Carol'));

        press(option('Carol'), 'ArrowUp');

        expect(document.activeElement).toBe(option('Alice'));

        press(option('Alice'), 'ArrowUp');

        expect(document.activeElement).toBe(document.getElementById('invite-input'));
    });

    it('selects a suggestion with Enter or Space and gives the focus back to the field', () => {
        option('Carol')?.focus();
        press(option('Carol'), 'Enter');

        expect(onSelected).toHaveBeenCalledWith(ITEMS[2]);
        expect(document.activeElement).toBe(document.getElementById('invite-input'));

        press(option('Alice'), ' ');

        expect(onSelected).toHaveBeenCalledWith(ITEMS[0]);
    });

    it('does not let Enter or Space on a suggestion reach the form', () => {
        press(option('Carol'), 'Enter');
        press(option('Alice'), ' ');

        expect(onParentKeyDown).not.toHaveBeenCalled();
    });

    it('does not select a disabled suggestion from the keyboard', () => {
        press(option('Bob'), 'Enter');

        expect(onSelected).not.toHaveBeenCalled();
    });

    it('shows the no matches text outside of a listbox', () => {
        render([]);

        expect(container.textContent).toContain('No matches');
        expect(container.querySelector('[role="listbox"]')).toBeNull();
    });

    it('gives the focus back to the field after removing an item', () => {
        const button = container.querySelector<HTMLElement>('[aria-label="dialog.removeItem(Alice)"]');

        button?.focus();
        expect(document.activeElement).toBe(button);
        flushSync(() => button?.click());

        expect(onRemoved).toHaveBeenCalledTimes(1);
        expect(onRemoved).toHaveBeenCalledWith(ITEMS[0]);
        expect(document.activeElement).toBe(document.getElementById('invite-input'));
    });

    it('names each remove button after its item', () => {
        expect(container.querySelector('[aria-label="dialog.removeItem(Alice)"]')).not.toBeNull();
        expect(container.querySelector('[aria-label="dialog.removeItem(Carol)"]')).not.toBeNull();
        expect(container.querySelector('#modal-header-close-button')).toBeNull();
    });
});
