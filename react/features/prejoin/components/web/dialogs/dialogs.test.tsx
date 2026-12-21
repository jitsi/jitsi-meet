// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import CallingDialog from './CallingDialog';
import DialInDialog from './DialInDialog';
import DialOutDialog from './DialOutDialog';

vi.mock('../../../../base/i18n/functions', () => {
    // The translation function returns the key, so the tests can check which string is used.
    const t = (key: string) => key;

    return {
        translate: (C: React.ComponentType<any>) => (props: any) => <C { ...{ ...props, t } } />
    };
});
vi.mock('../../../../base/icons/svg', () => {
    return {
        IconArrowLeft: 'svg',
        IconCloseLarge: 'svg'
    };
});
vi.mock('../../../../base/avatar/components/Avatar', () => {
    return { default: () => <span /> };
});
vi.mock('../../../../base/ui/components/web/Button', () => {
    return { default: () => <span /> };
});
vi.mock('../country-picker/CountryPicker', () => {
    return { default: () => <span /> };
});
vi.mock('tss-react/mui', () => {
    return {
        makeStyles: () => () => () => {
            return { classes: new Proxy({}, { get: (_target, name) => String(name) }) };
        }
    };
});

let container: HTMLDivElement;
let root: Root;

/**
 * Renders the given element.
 *
 * @param {React.ReactElement} element - The element to render.
 * @returns {void}
 */
function render(element: React.ReactElement) {
    flushSync(() => root.render(element));
}

/**
 * Returns the icon button with the given accessible name.
 *
 * @param {string} label - The aria-label.
 * @returns {HTMLElement}
 */
function getControl(label: string) {
    return container.querySelector(`[role="button"][aria-label="${label}"]`) as HTMLElement;
}

/**
 * Dispatches a native keyboard event, as a browser would. Icon handles Enter and Space on keypress, which React only
 * dispatches when the event has a charCode.
 *
 * @param {HTMLElement} target - The event target.
 * @param {string} type - The event type.
 * @param {KeyboardEventInit} init - The event properties.
 * @returns {KeyboardEvent} The dispatched event.
 */
function fireKey(target: HTMLElement, type: string, init: KeyboardEventInit) {
    const event = new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init });

    flushSync(() => target.dispatchEvent(event));

    return event;
}

/**
 * Presses a key on the target: keydown, keypress and keyup.
 *
 * @param {HTMLElement} target - The event target.
 * @param {string} key - The key.
 * @param {number} code - The key and char code.
 * @returns {KeyboardEvent} The keypress event.
 */
function press(target: HTMLElement, key: string, code: number) {
    fireKey(target, 'keydown', { key, keyCode: code });

    const keypress = fireKey(target, 'keypress', { key, charCode: code, keyCode: code });

    fireKey(target, 'keyup', { key, keyCode: code });

    return keypress;
}

beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    flushSync(() => root.unmount());
    container.remove();
});

const CASES = [
    {
        name: 'CallingDialog close icon',
        label: 'dialog.accessibilityLabel.close',
        renderWith: (onActivate: () => void) => (
            <CallingDialog
                number = '+1 555 0100'
                onClose = { onActivate }
                status = 'prejoin.calling' />
        )
    },
    {
        name: 'DialInDialog back icon',
        label: 'dialog.Back',
        renderWith: (onActivate: () => void) => (
            <DialInDialog
                number = '+1 555 0100'
                onBack = { onActivate }
                onPrimaryButtonClick = { vi.fn() }
                onSmallTextClick = { vi.fn() }
                onTextButtonClick = { vi.fn() }
                passCode = '1234' />
        )
    },
    {
        name: 'DialOutDialog close icon',
        label: 'dialog.accessibilityLabel.close',
        renderWith: (onActivate: () => void) => (
            <DialOutDialog
                onClose = { onActivate }
                onSubmit = { vi.fn() }
                onTextButtonClick = { vi.fn() } />
        )
    }
];

describe.each(CASES)('$name', ({ label, renderWith }) => {
    let onActivate: ReturnType<typeof vi.fn<() => void>>;

    beforeEach(() => {
        onActivate = vi.fn<() => void>();
        render(renderWith(onActivate));
    });

    it('is a focusable button with an accessible name', () => {
        const control = getControl(label);

        expect(control).not.toBeNull();
        expect(control.getAttribute('tabindex')).toBe('0');

        control.focus();
        expect(document.activeElement).toBe(control);
    });

    it('is the only extra tab stop in its header', () => {
        const header = getControl(label).parentElement as HTMLElement;

        expect(header.querySelectorAll('[tabindex]').length).toBe(1);
    });

    it('activates once on click', () => {
        flushSync(() => getControl(label).click());

        expect(onActivate).toHaveBeenCalledTimes(1);
    });

    it.each([
        [ 'Enter', 'Enter', 13 ],
        [ 'Space', ' ', 32 ]
    ])('activates once on %s, and prevents the default action', (_name, key, code) => {
        const keypress = press(getControl(label), key, code);

        expect(keypress.defaultPrevented).toBe(true);
        expect(onActivate).toHaveBeenCalledTimes(1);
    });

    it.each([ 'Tab', 'a', 'Escape' ])('ignores %s', key => {
        fireKey(getControl(label), 'keydown', { key });

        expect(onActivate).not.toHaveBeenCalled();
    });
});
