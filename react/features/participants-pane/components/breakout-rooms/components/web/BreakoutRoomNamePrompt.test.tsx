// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renameBreakoutRoom } from '../../../../../breakout-rooms/actions';

import BreakoutRoomNamePrompt from './BreakoutRoomNamePrompt';

vi.mock('react-focus-on', () => ({
    FocusOn: ({ children }: { children: React.ReactNode; }) => <div>{ children }</div>
}));
vi.mock('../../../../../base/dialog/actions', () => ({
    hideDialog: () => ({ type: 'HIDE_DIALOG' })
}));
vi.mock('../../../../../base/icons/svg', () => ({
    IconCloseLarge: () => null
}));
vi.mock('../../../../../breakout-rooms/actions', () => ({
    renameBreakoutRoom: vi.fn(() => ({ type: 'RENAME_BREAKOUT_ROOM' }))
}));

describe('BreakoutRoomNamePrompt', () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        flushSync(() => {
            root.render(
                <Provider store = { createStore(() => ({})) }>
                    <BreakoutRoomNamePrompt
                        breakoutRoomJid = 'room-1'
                        initialRoomName = 'Room 1' />
                </Provider>
            );
        });
    });

    afterEach(() => {
        root.unmount();
        container.remove();
    });

    /**
     * Updates the controlled room name input.
     *
     * @param {string} name - The new name.
     * @returns {void}
     */
    function changeName(name: string) {
        const input = container.querySelector('input')!;
        const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;

        flushSync(() => {
            setValue.call(input, name);
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
    }

    it('blocks empty and whitespace-only names and submits the trimmed name on Enter', () => {
        const ok = container.querySelector<HTMLButtonElement>('#modal-dialog-ok-button')!;

        for (const name of [ '', '   ' ]) {
            changeName(name);
            expect(ok.disabled).toBe(true);
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
            expect(renameBreakoutRoom).not.toHaveBeenCalled();
        }

        changeName('  New room  ');
        expect(ok.disabled).toBe(false);
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

        expect(renameBreakoutRoom).toHaveBeenCalledTimes(1);
        expect(renameBreakoutRoom).toHaveBeenCalledWith('room-1', 'New room');
    });
});
