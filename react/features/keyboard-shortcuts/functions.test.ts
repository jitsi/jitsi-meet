import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';

const { isFirefoxMock } = vi.hoisted(() => ({
    isFirefoxMock: vi.fn(() => false)
}));

vi.mock('../base/lib-jitsi-meet', () => ({
    browser: {
        isFirefox: isFirefoxMock
    }
}));

import {
    areCtrlAltReactionShortcutsEnabled,
    areKeyboardShortcutsEnabled,
    getKeyboardShortcuts,
    getKeyboardShortcutsHelpDescriptions
} from './functions';
import { IKeyboardShortcut, IKeyboardShortcutsState } from './types';

function createState(
        overrides: Partial<IKeyboardShortcutsState> = {}
): IReduxState {
    return {
        'features/keyboard-shortcuts': {
            ctrlAltReactionShortcutsEnabled: true,
            enabled: true,
            shortcuts: new Map(),
            ...overrides
        }
    } as unknown as IReduxState;
}

describe('features/keyboard-shortcuts functions', () => {
    beforeEach(() => {
        isFirefoxMock.mockReset();
        isFirefoxMock.mockReturnValue(false);
    });

    describe('areCtrlAltReactionShortcutsEnabled', () => {
        it('returns false when browser is not Firefox', () => {
            isFirefoxMock.mockReturnValue(false);

            expect(areCtrlAltReactionShortcutsEnabled(createState({ ctrlAltReactionShortcutsEnabled: true }))).toBe(false);
            expect(areCtrlAltReactionShortcutsEnabled(createState({ ctrlAltReactionShortcutsEnabled: false }))).toBe(false);
        });

        it('returns true on Firefox when ctrlAltReactionShortcutsEnabled is true', () => {
            isFirefoxMock.mockReturnValue(true);

            expect(areCtrlAltReactionShortcutsEnabled(createState({ ctrlAltReactionShortcutsEnabled: true }))).toBe(true);
        });

        it('returns true on Firefox when ctrlAltReactionShortcutsEnabled is undefined', () => {
            isFirefoxMock.mockReturnValue(true);

            const state = createState({
                ctrlAltReactionShortcutsEnabled: undefined as unknown as boolean
            });

            expect(areCtrlAltReactionShortcutsEnabled(state)).toBe(true);
        });

        it('returns false on Firefox when ctrlAltReactionShortcutsEnabled is false', () => {
            isFirefoxMock.mockReturnValue(true);

            expect(areCtrlAltReactionShortcutsEnabled(createState({ ctrlAltReactionShortcutsEnabled: false }))).toBe(false);
        });
    });

    describe('areKeyboardShortcutsEnabled', () => {
        it('returns true when keyboard shortcuts are enabled', () => {
            expect(areKeyboardShortcutsEnabled(createState({ enabled: true }))).toBe(true);
        });

        it('returns false when keyboard shortcuts are disabled', () => {
            expect(areKeyboardShortcutsEnabled(createState({ enabled: false }))).toBe(false);
        });
    });

    describe('getKeyboardShortcuts', () => {
        it('returns the shortcuts map from state', () => {
            const shortcuts = new Map<string, IKeyboardShortcut>([
                [ 'm', {
                    character: 'm',
                    handler: vi.fn(),
                    helpDescription: 'Mute'
                } ]
            ]);
            const state = createState({ shortcuts });

            expect(getKeyboardShortcuts(state)).toBe(shortcuts);
        });
    });

    describe('getKeyboardShortcutsHelpDescriptions', () => {
        it('returns an empty map when there are no shortcuts', () => {
            const result = getKeyboardShortcutsHelpDescriptions(createState());

            expect(result).toEqual(new Map());
        });

        it('skips shortcuts without a helpDescription', () => {
            const shortcuts = new Map<string, IKeyboardShortcut>([
                [ 'm', {
                    character: 'm',
                    handler: vi.fn()
                } ],
                [ 'v', {
                    character: 'v',
                    handler: vi.fn(),
                    helpDescription: ''
                } ],
                [ 'c', {
                    character: 'c',
                    handler: vi.fn(),
                    helpDescription: 'Toggle chat'
                } ]
            ]);

            const result = getKeyboardShortcutsHelpDescriptions(createState({ shortcuts }));

            expect(result).toEqual(new Map([
                [ 'c', 'Toggle chat' ]
            ]));
        });

        it('uses helpCharacter when provided and falls back to the shortcut map key otherwise', () => {
            const shortcuts = new Map<string, IKeyboardShortcut>([
                [ ' ', {
                    character: ' ',
                    handler: vi.fn(),
                    helpCharacter: 'Space',
                    helpDescription: 'Push to talk'
                } ],
                [ '-a', {
                    character: 'a',
                    ctrl: true,
                    handler: vi.fn(),
                    helpDescription: 'Select all'
                } ]
            ]);

            const result = getKeyboardShortcutsHelpDescriptions(createState({ shortcuts }));

            expect(result).toEqual(new Map([
                [ 'Space', 'Push to talk' ],
                [ '-a', 'Select all' ]
            ]));
        });
    });
});

