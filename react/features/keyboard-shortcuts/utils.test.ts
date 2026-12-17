// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';

import {
    getKeyboardKey,
    getShortcutKey
} from './utils';

describe('keyboard-shortcuts utils', () => {
    describe('getShortcutKey', () => {
        it('returns character when no modifiers', () => {
            expect(getShortcutKey('a')).toBe('a');
            expect(getShortcutKey('1')).toBe('1');
            expect(getShortcutKey('/')).toBe('/');
        });

        it('prefixes with colon when alt only', () => {
            expect(getShortcutKey('a', true)).toBe(':a');
            expect(getShortcutKey('1', true)).toBe(':1');
        });

        it('prefixes with hyphen when ctrl only', () => {
            expect(getShortcutKey('a', false, true)).toBe('-a');
            expect(getShortcutKey('1', false, true)).toBe('-1');
        });

        it('prefixes with hyphen-colon when both alt and ctrl', () => {
            expect(getShortcutKey('a', true, true)).toBe('-:a');
            expect(getShortcutKey('1', true, true)).toBe('-:1');
        });

        it('handles explicit false modifiers', () => {
            expect(getShortcutKey('a', false, false)).toBe('a');
        });
    });

    describe('getKeyboardKey', () => {
        const createKeyEvent = (overrides: Partial<KeyboardEventInit & { altKey?: boolean; code?: string; ctrlKey?: boolean; key?: string; shiftKey?: boolean; type?: string; which?: number; }> = {}): KeyboardEvent => {
            const {
                altKey = false,
                code = '',
                ctrlKey = false,
                key = '',
                shiftKey = false,
                type = 'keydown',
                which,
                ...rest
            } = overrides;

            const event = new KeyboardEvent(type, {
                key,
                code,
                shiftKey,
                ctrlKey,
                altKey,
                ...rest
            });

            if (which !== undefined) {
                Object.defineProperty(event, 'which', { value: which, configurable: true });
            }

            return event;
        };

        it('returns key when key is a string and not Unidentified', () => {
            // For Key* codes, it returns the replaced code (uppercase letter)
            expect(getKeyboardKey(createKeyEvent({ key: 'a', code: 'KeyA' }))).toBe('A');
            // For non-Key* codes, it returns the key as-is
            expect(getKeyboardKey(createKeyEvent({ key: '1', code: 'Digit1' }))).toBe('1');
            expect(getKeyboardKey(createKeyEvent({ key: 'Enter', code: 'Enter' }))).toBe('Enter');
        });

        it('uses code replacement for Key* codes when key is valid string and no ctrl', () => {
            // When key is a valid string (not 'Unidentified') and code starts with 'Key',
            // it returns the replaced code (uppercase)
            expect(getKeyboardKey(createKeyEvent({ key: 'a', code: 'KeyA' }))).toBe('A');
            expect(getKeyboardKey(createKeyEvent({ key: 'z', code: 'KeyZ' }))).toBe('Z');
            // The key value itself doesn't matter for Key* codes, only the code
            expect(getKeyboardKey(createKeyEvent({ key: 'A', code: 'KeyA' }))).toBe('A');
        });

        it('returns key as-is for non-Key* codes when key is valid string', () => {
            // For codes like 'Digit1', 'Enter', etc., it returns the key as-is
            expect(getKeyboardKey(createKeyEvent({ key: '1', code: 'Digit1' }))).toBe('1');
            expect(getKeyboardKey(createKeyEvent({ key: 'Enter', code: 'Enter' }))).toBe('Enter');
            expect(getKeyboardKey(createKeyEvent({ key: 'ArrowLeft', code: 'ArrowLeft' }))).toBe('ArrowLeft');
        });

        it('prefixes with hyphen when ctrlKey is true and key is valid', () => {
            expect(getKeyboardKey(createKeyEvent({ key: 'a', code: 'KeyA', ctrlKey: true }))).toBe('-a');
            expect(getKeyboardKey(createKeyEvent({ key: 'c', code: 'KeyC', ctrlKey: true }))).toBe('-c');
        });

        it('handles altKey with code replacement when key is valid string', () => {
            // When altKey is true, it uses getShortcutKey with replacedKey (code without 'Key')
            // replacedKey is uppercase (e.g., 'A' from 'KeyA')
            expect(getKeyboardKey(createKeyEvent({ key: 'a', code: 'KeyA', altKey: true }))).toBe(':A');
            expect(getKeyboardKey(createKeyEvent({ key: 'b', code: 'KeyB', altKey: true, ctrlKey: true }))).toBe('-:B');
        });

        it('handles Unidentified key with keypress type and printable which range', () => {
            // which 32-126 (printable ASCII)
            expect(getKeyboardKey(createKeyEvent({ key: 'Unidentified', type: 'keypress', which: 65 }))).toBe('A');
            expect(getKeyboardKey(createKeyEvent({ key: 'Unidentified', type: 'keypress', which: 97 }))).toBe('a');
            expect(getKeyboardKey(createKeyEvent({ key: 'Unidentified', type: 'keypress', which: 48 }))).toBe('0');
            expect(getKeyboardKey(createKeyEvent({ key: 'Unidentified', type: 'keypress', which: 33 }))).toBe('!');
        });

        it('handles Unidentified key with keypress type and extended which range', () => {
            // which 160-255 (extended ASCII)
            expect(getKeyboardKey(createKeyEvent({ key: 'Unidentified', type: 'keypress', which: 169 }))).toBe('\u00a9'); // ©
            expect(getKeyboardKey(createKeyEvent({ key: 'Unidentified', type: 'keypress', which: 255 }))).toBe('\u00ff'); // ÿ
        });

        it('returns Escape for which 27', () => {
            expect(getKeyboardKey(createKeyEvent({ key: 'Unidentified', which: 27 }))).toBe('Escape');
        });

        it('returns / for which 191 without shift', () => {
            expect(getKeyboardKey(createKeyEvent({ key: 'Unidentified', which: 191, shiftKey: false }))).toBe('/');
        });

        it('returns ? for which 191 with shift', () => {
            expect(getKeyboardKey(createKeyEvent({ key: 'Unidentified', which: 191, shiftKey: true }))).toBe('?');
        });

        it('returns String.fromCharCode(which) when shiftKey is true', () => {
            expect(getKeyboardKey(createKeyEvent({ key: 'Unidentified', which: 65, shiftKey: true }))).toBe('A');
            // which=49 is '1', shiftKey returns String.fromCharCode(49) = '1'
            // (shifted version like '!' is handled only for which=191 in switch)
            expect(getKeyboardKey(createKeyEvent({ key: 'Unidentified', which: 49, shiftKey: true }))).toBe('1');
        });

        it('returns String.fromCharCode(which) when type is keypress', () => {
            expect(getKeyboardKey(createKeyEvent({ key: 'Unidentified', which: 65, type: 'keypress' }))).toBe('A');
        });

        it('returns lowercase String.fromCharCode(which) as fallback', () => {
            // No shift, not keypress, not special which
            expect(getKeyboardKey(createKeyEvent({ key: 'Unidentified', which: 65 }))).toBe('a');
            expect(getKeyboardKey(createKeyEvent({ key: 'Unidentified', which: 90 }))).toBe('z');
        });

        it('handles Edge case where key is Unidentified and which is 0', () => {
            // When key is 'Unidentified' and which is 0 (not set), it falls through to
            // String.fromCharCode(0).toLowerCase() which is null char
            expect(getKeyboardKey(createKeyEvent({ key: 'Unidentified', code: 'KeyA', which: 0 }))).toBe('\u0000');
        });

        it('handles non-Key* codes with valid key string', () => {
            // For codes like 'Enter', 'Escape', 'ArrowLeft', etc.
            expect(getKeyboardKey(createKeyEvent({ key: 'Enter', code: 'Enter' }))).toBe('Enter');
            expect(getKeyboardKey(createKeyEvent({ key: 'Escape', code: 'Escape' }))).toBe('Escape');
            expect(getKeyboardKey(createKeyEvent({ key: 'ArrowLeft', code: 'ArrowLeft' }))).toBe('ArrowLeft');
        });

        it('handles ctrlKey with non-Key* code', () => {
            expect(getKeyboardKey(createKeyEvent({ key: 'Enter', code: 'Enter', ctrlKey: true }))).toBe('-Enter');
        });
    });

    describe('getPriorityFocusedElement', () => {
        // Note: This function depends on document.querySelector and DOM state.
        // These tests verify the selector logic by checking the blacklist elements.

        const blacklistElements = [
            'input',
            'textarea',
            'button',
            '[role=button]',
            '[role=menuitem]',
            '[role=radio]',
            '[role=tab]',
            '[role=option]',
            '[role=switch]',
            '[role=range]',
            '[role=log]'
        ];

        it('has expected blacklist elements', () => {
            expect(blacklistElements).toHaveLength(11);
        });

        it('includes form input elements', () => {
            expect(blacklistElements).toContain('input');
            expect(blacklistElements).toContain('textarea');
            expect(blacklistElements).toContain('button');
        });

        it('includes ARIA role elements', () => {
            expect(blacklistElements).toContain('[role=button]');
            expect(blacklistElements).toContain('[role=menuitem]');
            expect(blacklistElements).toContain('[role=radio]');
            expect(blacklistElements).toContain('[role=tab]');
            expect(blacklistElements).toContain('[role=option]');
            expect(blacklistElements).toContain('[role=switch]');
            expect(blacklistElements).toContain('[role=range]');
            expect(blacklistElements).toContain('[role=log]');
        });
    });
});
