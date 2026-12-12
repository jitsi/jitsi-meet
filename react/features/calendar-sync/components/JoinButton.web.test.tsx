// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import JoinButton from './JoinButton.web';

vi.mock('../../base/i18n/functions', () => {
    // The translation function returns the key, so the tests can check which string is used.
    const t = (key: string) => key;

    return {
        translate: (C: React.ComponentType<any>) => (props: any) => <C { ...{ ...props, t } } />
    };
});
vi.mock('../../base/icons/components/Icon', () => {
    return { default: () => <span /> };
});
vi.mock('../../base/icons/svg', () => {
    return { IconPlus: 'IconPlus' };
});
vi.mock('../../base/tooltip/components/Tooltip', () => {
    return { default: ({ children }: { children: React.ReactNode; }) => children };
});

const URL = 'https://example.com/room';

let container: HTMLDivElement;
let root: Root;
let joined: string[];
let rowClicks: number;

/**
 * Returns the rendered button element.
 *
 * @returns {HTMLElement}
 */
function getButton() {
    return container.querySelector('[role="button"]') as HTMLElement;
}

/**
 * Dispatches a native keyboard event on the button, as a browser would.
 *
 * @param {string} type - The event type.
 * @param {KeyboardEventInit} init - The event properties.
 * @returns {KeyboardEvent} The dispatched event.
 */
function fireKey(type: string, init: KeyboardEventInit) {
    const event = new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init });

    flushSync(() => getButton().dispatchEvent(event));

    return event;
}

beforeEach(() => {
    joined = [];
    rowClicks = 0;

    // Like CalendarListContent#_onJoinPress, which stops the event so the list row does not handle it too.
    const onPress = vi.fn((event: React.SyntheticEvent, url: string) => {
        event.stopPropagation();
        joined.push(url);
    });
    const onRowClick = vi.fn(() => {
        rowClicks++;
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    flushSync(() => root.render(
        <div onClick = { onRowClick }>
            <JoinButton
                onPress = { onPress }
                url = { URL } />
        </div>
    ));
});

afterEach(() => {
    flushSync(() => root.unmount());
    container.remove();
});

describe('JoinButton', () => {
    it('is a focusable, labelled button', () => {
        const button = getButton();

        expect(button.getAttribute('tabindex')).toBe('0');
        expect(button.getAttribute('aria-label')).toBe('calendarSync.joinTooltip');

        button.focus();
        expect(document.activeElement).toBe(button);
    });

    it('joins on click, without the click reaching the row', () => {
        flushSync(() => getButton().click());

        expect(joined).toEqual([ URL ]);
        expect(rowClicks).toBe(0);
    });

    it.each([
        [ 'Enter', 'Enter', 13 ],
        [ 'Space', ' ', 32 ]
    ])('joins once on %s, and prevents the default action', (_name, key, keyCode) => {
        const keydown = fireKey('keydown', { key, keyCode });

        expect(keydown.defaultPrevented).toBe(true);
        expect(joined).toEqual([ URL ]);

        // The rest of the key press must not activate the button again.
        fireKey('keypress', { key, charCode: keyCode, keyCode });
        fireKey('keyup', { key, keyCode });

        expect(joined).toEqual([ URL ]);
    });

    it.each([
        [ 'Enter', 'Enter', 13 ],
        [ 'Space', ' ', 32 ]
    ])('ignores auto-repeated %s key events from a held key, but still prevents scrolling', (_name, key, keyCode) => {
        fireKey('keydown', { key, keyCode });

        const repeated = [ 1, 2, 3 ].map(() => fireKey('keydown', { key, keyCode, repeat: true }));

        expect(repeated.every(e => e.defaultPrevented)).toBe(true);
        expect(joined).toEqual([ URL ]);
    });

    it.each([ 'Tab', 'a', 'Escape', 'ArrowDown' ])('ignores %s', key => {
        const keydown = fireKey('keydown', { key });

        expect(keydown.defaultPrevented).toBe(false);
        expect(joined).toEqual([]);
    });
});
