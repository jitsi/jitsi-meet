// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import MultiSelect from './MultiSelect';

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
    let onSelected: Mock<(item: object) => void>;
    let root: Root;

    /**
     * Presses a key on the given element.
     *
     * @param {Element | null} element - The element which has the focus.
     * @param {string} key - The key.
     * @returns {void}
     */
    function press(element: Element | null, key: string) {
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
        onSelected = vi.fn();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        flushSync(() => {
            root.render(
                <MultiSelect
                    id = 'invite-input'
                    isOpen = { true }
                    items = { ITEMS }
                    onRemoved = { vi.fn() }
                    onSelected = { onSelected }
                    selectedItems = { [ ITEMS[0] ] } />
            );
        });
    });

    afterEach(() => {
        root.unmount();
        container.remove();
    });

    it('lists the suggestions as options and keeps disabled ones out of the tab order', () => {
        expect(container.querySelector('[role="listbox"]')).not.toBeNull();
        expect(option('Alice')?.tabIndex).toBe(0);
        expect(option('Bob')?.getAttribute('aria-disabled')).toBe('true');
        expect(option('Bob')?.hasAttribute('tabindex')).toBe(false);
    });

    it('moves from the field to the first suggestion with ArrowDown', () => {
        const input = document.getElementById('invite-input');

        input?.focus();
        press(input, 'ArrowDown');

        expect(document.activeElement).toBe(option('Alice'));
    });

    it('moves between suggestions with the arrow keys and back to the field', () => {
        const input = document.getElementById('invite-input');

        option('Alice')?.focus();
        press(option('Alice') ?? null, 'ArrowDown');

        expect(document.activeElement).toBe(option('Bob'));

        option('Alice')?.focus();
        press(option('Alice') ?? null, 'ArrowUp');

        expect(document.activeElement).toBe(input);
    });

    it('selects a suggestion with Enter or Space and gives the focus back to the field', () => {
        option('Carol')?.focus();
        press(option('Carol') ?? null, 'Enter');

        expect(onSelected).toHaveBeenCalledWith(ITEMS[2]);
        expect(document.activeElement).toBe(document.getElementById('invite-input'));

        press(option('Alice') ?? null, ' ');

        expect(onSelected).toHaveBeenCalledWith(ITEMS[0]);
    });

    it('does not select a disabled suggestion from the keyboard', () => {
        press(option('Bob') ?? null, 'Enter');

        expect(onSelected).not.toHaveBeenCalled();
    });

    it('gives the remove button a name and no duplicate dialog id', () => {
        const remove = container.querySelector('[aria-label="dialog.Remove"]');

        expect(remove).not.toBeNull();
        expect(container.querySelector('#modal-header-close-button')).toBeNull();
    });
});
