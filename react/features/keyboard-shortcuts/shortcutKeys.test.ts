// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { disposeKeyboardShortcuts, initKeyboardShortcuts } from './actions';

const mocks = vi.hoisted(() => {
    return {
        shortcuts: new Map<string, { handler: Function; }>(),
        visitor: false
    };
});

// Keep the import graph away from the conference and i18n code, which need a running app.
vi.mock('../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../filmstrip/actions.web', () => ({ clickOnVideo: () => ({ type: 'CLICK_ON_VIDEO' }) }));
vi.mock('../settings/actions.web', () => ({ openSettingsDialog: () => ({ type: 'OPEN_SETTINGS' }) }));
vi.mock('../settings/constants', () => ({ SETTINGS_TABS: { SHORTCUTS: 'shortcuts_tab' } }));
vi.mock('../visitors/functions', () => ({ iAmVisitor: () => mocks.visitor }));
vi.mock('./functions', () => {
    return {
        areKeyboardShortcutsEnabled: () => true,
        getKeyboardShortcuts: () => mocks.shortcuts
    };
});
vi.mock('./logger', () => ({ default: { log: vi.fn() } }));

const send = (type: 'keydown' | 'keyup', code: string, key: string, options: KeyboardEventInit = {}) =>
    window.dispatchEvent(new KeyboardEvent(type, { code, key, ...options }));

describe('shortcut keys', () => {
    const dispatch = vi.fn();
    const video = vi.fn();
    const stats = vi.fn();
    const like = vi.fn();
    const help = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
        mocks.visitor = false;
        mocks.shortcuts = new Map([
            [ 'V', { handler: video } ],
            [ 'T', { handler: stats } ],
            [ ':T', { handler: like } ],
            [ '?', { handler: help } ]
        ]);
        initKeyboardShortcuts()(dispatch, () => ({}) as any);
    });

    afterEach(() => {
        disposeKeyboardShortcuts()(dispatch);
        document.body.innerHTML = '';
    });

    it('runs the shortcut once, when the key is released', () => {
        send('keydown', 'KeyV', 'v');
        send('keydown', 'KeyV', 'v', { repeat: true });
        expect(video).not.toHaveBeenCalled();

        send('keyup', 'KeyV', 'v');
        expect(video).toHaveBeenCalledTimes(1);
    });

    it('runs the shortcut for a visitor', () => {
        mocks.visitor = true;
        send('keydown', 'KeyV', 'v');
        send('keyup', 'KeyV', 'v');
        expect(video).toHaveBeenCalledTimes(1);
    });

    it('ignores Ctrl+V when Ctrl is released first', () => {
        send('keydown', 'ControlLeft', 'Control', { ctrlKey: true });
        send('keydown', 'KeyV', 'v', { ctrlKey: true });
        send('keyup', 'ControlLeft', 'Control');
        send('keyup', 'KeyV', 'v');
        expect(video).not.toHaveBeenCalled();
    });

    it.each([ true, false ])('ignores Meta+V, Meta still held on release: %s', metaKey => {
        send('keydown', 'KeyV', 'v', { metaKey: true });
        send('keyup', 'KeyV', 'v', { metaKey });
        expect(video).not.toHaveBeenCalled();
    });

    it('sends the reaction when Alt is released first', () => {
        send('keydown', 'KeyT', 't', { altKey: true });
        send('keyup', 'AltLeft', 'Alt');
        send('keyup', 'KeyT', 't');
        expect(like).toHaveBeenCalledTimes(1);
        expect(stats).not.toHaveBeenCalled();
    });

    it('opens the help when Shift is released first', () => {
        send('keydown', 'Slash', '?', { shiftKey: true });
        send('keyup', 'ShiftLeft', 'Shift');
        send('keyup', 'Slash', '/');
        expect(help).toHaveBeenCalledTimes(1);
    });

    it('ignores a key pressed before the window got the focus', () => {
        send('keyup', 'KeyV', 'v');

        // The key may also be held long enough to repeat here.
        send('keydown', 'KeyV', 'v', { repeat: true });
        send('keyup', 'KeyV', 'v');
        expect(video).not.toHaveBeenCalled();
    });

    it('forgets the pressed keys when the window loses the focus', () => {
        send('keydown', 'KeyV', 'v');
        window.dispatchEvent(new Event('blur'));
        send('keyup', 'KeyV', 'v');
        expect(video).not.toHaveBeenCalled();
    });

    it('ignores a key typed into an input which loses the focus before the release', () => {
        const input = document.createElement('input');

        document.body.appendChild(input);
        input.focus();
        send('keydown', 'KeyV', 'v');
        input.blur();
        send('keyup', 'KeyV', 'v');
        expect(video).not.toHaveBeenCalled();
    });
});
