// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { joinWithPassword, startKnocking } from '../../actions';
import { IProps } from '../AbstractLobbyScreen';

import LobbyScreen from './LobbyScreen';

// The screen and its base class are rendered for real. Only the modules that need the app (redux, conference, chat)
// are replaced.
vi.mock('react-redux', () => {
    return { connect: () => (C: React.ComponentType<any>) => C };
});
vi.mock('../../../base/i18n/functions', () => {
    // The translation function returns the key, so the tests can check which string is used.
    const t = (key: string) => key;

    return {
        translate: (C: React.ComponentType<any>) => (props: any) => <C { ...{ ...props, t } } />
    };
});
vi.mock('../../../base/icons/svg', () => {
    return { IconCloseLarge: () => <svg /> };
});
vi.mock('../../../base/premeeting/components/web/PreMeetingScreen', () => {
    return { default: ({ children }: { children: React.ReactNode; }) => <div>{ children }</div> };
});
vi.mock('../../../base/react/components/web/LoadingIndicator', () => {
    return { default: () => <span /> };
});
vi.mock('../../../chat/components/web/ChatInput', () => {
    return { default: () => <span /> };
});
vi.mock('../../../chat/components/web/MessageContainer', () => {
    // LobbyScreen only scrolls the messages when its ref is set, which a function component does not set.
    return { default: () => <span /> };
});
vi.mock('../../../authentication/actions.any', () => {
    return { login: vi.fn() };
});
vi.mock('../../../base/conference/actions', () => {
    return { leaveConference: vi.fn() };
});
vi.mock('../../../base/conference/actions.any', () => {
    return { conferenceWillJoin: vi.fn() };
});
vi.mock('../../../base/conference/functions', () => {
    return { getConferenceName: vi.fn() };
});
vi.mock('../../../base/config/functions.any', () => {
    return { getSecurityUiConfig: vi.fn(() => {
        return {};
    }) };
});
vi.mock('../../../base/flags/functions', () => {
    return { getFeatureFlag: vi.fn() };
});
vi.mock('../../../base/participants/functions', () => {
    return { getLocalParticipant: vi.fn() };
});
vi.mock('../../../base/react/functions', () => {
    return { getFieldValue: (value: string) => value };
});
vi.mock('../../../base/settings/actions', () => {
    return { updateSettings: vi.fn() };
});
vi.mock('../../../prejoin/functions', () => {
    return { isDeviceStatusVisible: vi.fn() };
});
vi.mock('../../actions', () => {
    return {
        cancelKnocking: vi.fn(),
        joinWithPassword: vi.fn(),
        onSendMessage: vi.fn(),
        setPasswordJoinFailed: vi.fn(),
        startKnocking: vi.fn()
    };
});

const CLOSE_CHAT = '[role="button"][aria-label="toolbar.closeChat"]';

let container: HTMLDivElement;
let root: Root;

/**
 * Returns the close chat icon.
 *
 * @returns {HTMLElement}
 */
function getCloseChat() {
    return container.querySelector(CLOSE_CHAT) as HTMLElement;
}

/**
 * Returns whether the lobby chat container has the class that the close icon toggles.
 *
 * @returns {boolean}
 */
function isHiddenClassSet() {
    return (container.querySelector('.lobby-chat-container') as HTMLElement).classList.contains('hidden');
}

/**
 * Dispatches a native keyboard event, as a browser would.
 *
 * @param {string} type - The event type.
 * @param {KeyboardEventInit} init - The event properties.
 * @returns {KeyboardEvent} The dispatched event.
 */
function fireKey(type: string, init: KeyboardEventInit) {
    const event = new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init });

    flushSync(() => getCloseChat().dispatchEvent(event));

    return event;
}

/**
 * Renders the lobby with the supplied participant and lobby state.
 *
 * @param {Object} overrides - The props to override.
 * @returns {void}
 */
function renderLobby(overrides: Partial<IProps>) {
    const props: any = {
        _isLobbyChatActive: true,
        _knocking: true,
        _lobbyChatMessages: [],
        _lobbyMessageRecipient: 'Moderator',
        _participantName: 'Guest',
        dispatch: vi.fn(),
        ...overrides
    };

    flushSync(() => root.render(<LobbyScreen { ...props } />));
}

beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    flushSync(() => root.unmount());
    container.remove();
    vi.clearAllMocks();
});

describe('LobbyScreen display name', () => {
    it.each([
        { name: '', disabled: true },
        { name: '   ', disabled: true },
        { name: ' Ada ', disabled: false }
    ])('checks the required name "$name" before knocking', ({ name, disabled }) => {
        renderLobby({ _isDisplayNameRequiredActive: true, _knocking: false, _participantName: name });

        const knock = container.querySelector<HTMLButtonElement>('[data-testid="lobby.knockButton"]')!;
        const error = container.querySelector('[data-testid="lobby.errorMessage"]');

        expect(knock.disabled).toBe(disabled);
        expect(Boolean(error)).toBe(disabled);
    });
});

describe('LobbyScreen Enter key', () => {
    /**
     * Presses a key in a field.
     *
     * @param {string} testId - The test id of the field.
     * @param {KeyboardEventInit} init - The event properties.
     * @returns {void}
     */
    function pressIn(testId: string, init: KeyboardEventInit) {
        const field = container.querySelector(`[data-testid="${testId}"]`)!;

        flushSync(() => field.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init })));
    }

    /**
     * Opens the password form and types a password.
     *
     * @param {string} password - The password to type.
     * @returns {void}
     */
    function typePassword(password: string) {
        renderLobby({ _knocking: false, _renderPassword: true });
        flushSync(() =>
            container.querySelector<HTMLElement>('[data-testid="lobby.enterPasswordButton"]')!.click());

        const field = container.querySelector<HTMLInputElement>('[data-testid="lobby.password"]')!;

        // React tracks the value property of the element, so set it with the native setter.
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, password);
        flushSync(() => field.dispatchEvent(new Event('input', { bubbles: true })));
    }

    const ignoredKeys = [
        { key: 'a' },
        { key: 'Enter', repeat: true },
        { key: 'Enter', isComposing: true },
        { key: 'Enter', keyCode: 229 }
    ];

    it('asks to join from the name field', () => {
        renderLobby({ _knocking: false, _participantName: 'Ada' });
        pressIn('lobby.nameField', { key: 'Enter' });

        expect(startKnocking).toHaveBeenCalledTimes(1);
    });

    it.each([ '', '   ' ])('does not ask to join with the name "%s"', name => {
        renderLobby({ _knocking: false, _participantName: name });
        pressIn('lobby.nameField', { key: 'Enter' });

        expect(startKnocking).not.toHaveBeenCalled();
    });

    it.each(ignoredKeys)('does not ask to join on %o', init => {
        renderLobby({ _knocking: false, _participantName: 'Ada' });
        pressIn('lobby.nameField', init);

        expect(startKnocking).not.toHaveBeenCalled();
    });

    it('joins with the typed password from the password field', () => {
        typePassword('secret');
        pressIn('lobby.password', { key: 'Enter' });

        expect(joinWithPassword).toHaveBeenCalledTimes(1);
        expect(joinWithPassword).toHaveBeenCalledWith('secret');
        expect(startKnocking).not.toHaveBeenCalled();
    });

    it('does not join without a password', () => {
        typePassword('');
        pressIn('lobby.password', { key: 'Enter' });

        expect(joinWithPassword).not.toHaveBeenCalled();
    });

    it.each(ignoredKeys)('does not join with the password on %o', init => {
        typePassword('secret');
        pressIn('lobby.password', init);

        expect(joinWithPassword).not.toHaveBeenCalled();
    });
});

describe('LobbyScreen chat close icon', () => {
    beforeEach(() => renderLobby({}));

    it('is a focusable button with an accessible name', () => {
        const closeChat = getCloseChat();

        expect(closeChat).not.toBeNull();
        expect(closeChat.getAttribute('tabindex')).toBe('0');

        closeChat.focus();
        expect(document.activeElement).toBe(closeChat);
    });

    it('toggles the chat once on click', () => {
        const before = isHiddenClassSet();

        flushSync(() => getCloseChat().click());

        expect(isHiddenClassSet()).toBe(!before);
    });

    it.each([
        [ 'Enter', 'Enter', 13 ],
        [ 'Space', ' ', 32 ]
    ])('toggles the chat once on %s, and prevents the default action', (_name, key, code) => {
        const before = isHiddenClassSet();

        fireKey('keydown', { key, keyCode: code });

        const keypress = fireKey('keypress', { key, charCode: code, keyCode: code });

        fireKey('keyup', { key, keyCode: code });

        // A second activation would toggle the chat back.
        expect(keypress.defaultPrevented).toBe(true);
        expect(isHiddenClassSet()).toBe(!before);
    });
});
