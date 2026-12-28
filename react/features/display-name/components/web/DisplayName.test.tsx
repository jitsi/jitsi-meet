// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { updateSettings } from '../../../base/settings/actions';

import DisplayName from './DisplayName';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../base/participants/functions', () => ({
    getParticipantById: () => ({ name: 'Alice' }),
    getParticipantDisplayName: () => 'Alice'
}));
vi.mock('../../../base/settings/actions', () => ({
    updateSettings: vi.fn(() => ({ type: 'UPDATE' }))
}));
vi.mock('../../../base/tooltip/components/Tooltip', () => ({
    default: ({ children }: { children: React.ReactNode; }) => <>{ children }</>
}));
vi.mock('../../../filmstrip/functions.web', () => ({ getIndicatorsTooltipPosition: () => 'top' }));
vi.mock('../../functions', () => ({ appendSuffix: (name: string) => name }));

describe('DisplayName', () => {
    let container: HTMLDivElement;
    let input: HTMLInputElement;
    let root: Root;

    /**
     * Presses a key in the name input.
     *
     * @param {string} key - The key.
     * @param {KeyboardEventInit} init - Additional keyboard event properties.
     * @returns {KeyboardEvent}
     */
    function press(key: string, init?: KeyboardEventInit) {
        const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init, key });

        flushSync(() => {
            input.dispatchEvent(event);
        });

        return event;
    }

    /**
     * Updates the name through React's input event handler.
     *
     * @param {string} value - The new display name.
     * @returns {void}
     */
    function enterName(value: string) {
        flushSync(() => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
    }

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        flushSync(() => root.render(
            <Provider store = { createStore(() => ({})) }>
                <DisplayName
                    allowEditing = { true }
                    displayNameSuffix = ''
                    elementID = 'name'
                    participantID = 'alice' />
            </Provider>
        ));

        flushSync(() => container.querySelector('button')?.click());
        input = container.querySelector('input') as HTMLInputElement;
        enterName('Bob');
    });

    afterEach(() => {
        flushSync(() => root.unmount());
        container.remove();
        vi.clearAllMocks();
    });

    it('keeps the display name label when the input is cleared', () => {
        expect(input.value).toBe('Bob');
        expect(input.getAttribute('aria-label')).toBe('settingsView.displayName');

        enterName('');

        expect(input.value).toBe('');
        expect(input.getAttribute('aria-label')).toBe('settingsView.displayName');
    });

    it.each([ { isComposing: true }, { keyCode: 229 } ])('leaves Enter and Escape to the IME with %o', init => {
        for (const key of [ 'Enter', 'Escape' ]) {
            expect(press(key, init).defaultPrevented).toBe(false);
            expect(updateSettings).not.toHaveBeenCalled();
            expect(container.querySelector('input')).toBe(input);
            expect(input.value).toBe('Bob');
        }
    });

    it('saves the name on Enter after composition ends', () => {
        press('Enter', { isComposing: true });
        press('Enter');

        expect(updateSettings).toHaveBeenCalledTimes(1);
        expect(updateSettings).toHaveBeenCalledWith({ displayName: 'Bob' });
        expect(container.querySelector('input')).toBeNull();
    });

    it('drops the edit on Escape', () => {
        press('Escape');

        expect(updateSettings).not.toHaveBeenCalled();
        expect(container.querySelector('input')).toBeNull();
    });

    it('keeps editing on other keys', () => {
        expect(press('a').defaultPrevented).toBe(false);
        expect(updateSettings).not.toHaveBeenCalled();
        expect(container.querySelector('input')).toBe(input);
    });
});
