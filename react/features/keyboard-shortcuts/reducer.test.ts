// @vitest-environment jsdom
import { Reducer } from 'redux';
import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    DISABLE_KEYBOARD_SHORTCUTS,
    ENABLE_KEYBOARD_SHORTCUTS,
    REGISTER_KEYBOARD_SHORTCUT,
    SET_CTRL_ALT_REACTION_SHORTCUTS_ENABLED,
    UNREGISTER_KEYBOARD_SHORTCUT
} from './actionTypes';
import './reducer';
import { IKeyboardShortcut, IKeyboardShortcutsState } from './types';

function createShortcut(overrides: Partial<IKeyboardShortcut> = {}): IKeyboardShortcut {
    return {
        character: 'm',
        handler: vi.fn(),
        ...overrides
    };
}

function createState(overrides: Partial<IKeyboardShortcutsState> = {}): IKeyboardShortcutsState {
    return Object.freeze({
        ctrlAltReactionShortcutsEnabled: true,
        enabled: true,
        shortcuts: new Map(),
        ...overrides
    });
}

describe('features/keyboard-shortcuts reducer', () => {
    const reducer: Reducer<IReduxState['features/keyboard-shortcuts']>
        = ReducerRegistry._elements['features/keyboard-shortcuts'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns the default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toEqual({
            ctrlAltReactionShortcutsEnabled: true,
            enabled: true,
            shortcuts: new Map()
        });
    });

    it('returns the current state for an unknown action', () => {
        const state = createState({ enabled: false });

        expect(reducer(state, { type: 'UNKNOWN_ACTION' })).toBe(state);
    });

    describe('enabled and ctrlAltReactionShortcutsEnabled state', () => {
        it('handles ENABLE_KEYBOARD_SHORTCUTS', () => {
            const shortcuts = new Map<string, IKeyboardShortcut>([ [ 'm', createShortcut() ] ]);
            const state = createState({
                ctrlAltReactionShortcutsEnabled: false,
                enabled: false,
                shortcuts
            });

            const nextState = reducer(state, { type: ENABLE_KEYBOARD_SHORTCUTS });

            expect(nextState).not.toBe(state);
            expect(nextState).toEqual({
                ctrlAltReactionShortcutsEnabled: false,
                enabled: true,
                shortcuts
            });
        });

        it('handles DISABLE_KEYBOARD_SHORTCUTS', () => {
            const shortcuts = new Map<string, IKeyboardShortcut>([ [ 'm', createShortcut() ] ]);
            const state = createState({
                enabled: true,
                shortcuts
            });

            const nextState = reducer(state, { type: DISABLE_KEYBOARD_SHORTCUTS });

            expect(nextState).not.toBe(state);
            expect(nextState).toEqual({
                ctrlAltReactionShortcutsEnabled: true,
                enabled: false,
                shortcuts
            });
        });

        it('handles SET_CTRL_ALT_REACTION_SHORTCUTS_ENABLED', () => {
            const state = createState({ ctrlAltReactionShortcutsEnabled: true });

            const disabledState = reducer(state, {
                type: SET_CTRL_ALT_REACTION_SHORTCUTS_ENABLED,
                enabled: false
            });

            expect(disabledState.ctrlAltReactionShortcutsEnabled).toBe(false);
            expect(disabledState.enabled).toBe(true);

            const enabledState = reducer(disabledState, {
                type: SET_CTRL_ALT_REACTION_SHORTCUTS_ENABLED,
                enabled: true
            });

            expect(enabledState.ctrlAltReactionShortcutsEnabled).toBe(true);
        });
    });

    describe('REGISTER_KEYBOARD_SHORTCUT', () => {
        it('registers a shortcut using its normalized key', () => {
            const ctrlAltShortcut = createShortcut({ character: 'm', alt: true, ctrl: true });

            const state = createState();
            const initialShortcuts = state.shortcuts;

            const nextState = reducer(state, {
                type: REGISTER_KEYBOARD_SHORTCUT,
                shortcut: ctrlAltShortcut
            });

            expect(initialShortcuts.size).toBe(0);
            expect(nextState.shortcuts).not.toBe(initialShortcuts);
            expect(Array.from(nextState.shortcuts.entries())).toEqual([
                [ '-:m', ctrlAltShortcut ]
            ]);
        });

        it('overwrites an existing shortcut with the same normalized key without mutating input state', () => {
            const original = createShortcut({ character: 'c', helpDescription: 'Old' });
            const replacement = createShortcut({ character: 'c', helpDescription: 'New' });
            const originalMap = new Map<string, IKeyboardShortcut>([ [ 'c', original ] ]);
            const state = createState({ shortcuts: originalMap });

            const nextState = reducer(state, {
                type: REGISTER_KEYBOARD_SHORTCUT,
                shortcut: replacement
            });

            expect(originalMap.get('c')).toBe(original);
            expect(nextState.shortcuts).not.toBe(originalMap);
            expect(nextState.shortcuts.get('c')).toBe(replacement);
        });
    });

    describe('UNREGISTER_KEYBOARD_SHORTCUT', () => {
        it('unregisters a shortcut using its normalized key', () => {
            const ctrlAltShortcut = createShortcut({ character: '1', alt: true, ctrl: true });

            const initialMap = new Map<string, IKeyboardShortcut>([
                [ '-:1', ctrlAltShortcut ]
            ]);
            const state = createState({ shortcuts: initialMap });

            const nextState = reducer(state, {
                type: UNREGISTER_KEYBOARD_SHORTCUT,
                character: '1',
                alt: true,
                ctrl: true
            });

            expect(nextState.shortcuts).not.toBe(initialMap);
            expect(nextState.shortcuts.size).toBe(0);
            expect(initialMap.size).toBe(1);
        });

        it('keeps existing shortcuts intact when unregistering a non-existent shortcut', () => {
            const existing = createShortcut({ character: 'm' });
            const initialMap = new Map<string, IKeyboardShortcut>([ [ 'm', existing ] ]);
            const state = createState({ shortcuts: initialMap });

            const nextState = reducer(state, {
                type: UNREGISTER_KEYBOARD_SHORTCUT,
                character: 'x',
                ctrl: true
            });

            expect(nextState.shortcuts).not.toBe(initialMap);
            expect(Array.from(nextState.shortcuts.entries())).toEqual([ [ 'm', existing ] ]);
        });
    });
});
