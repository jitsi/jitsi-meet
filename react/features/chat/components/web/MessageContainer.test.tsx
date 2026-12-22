// @vitest-environment happy-dom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { CHAT_HEADER_ID, MESSAGE_TYPE_REMOTE } from '../../constants';
import { IMessage } from '../../types';

import MessageContainer from './MessageContainer';

vi.mock('./ChatMessage', () => ({
    default: ({ message }: { message: IMessage; }) => <span>{message.message}</span>
}));
vi.mock('../../../base/avatar/components/Avatar', () => {
    return {
        default: () => null
    };
});
vi.mock('./NewMessagesButton', () => {
    return {
        default: () => null
    };
});

describe('MessageContainer', () => {
    it('labels the message log with the chat header', () => {
        const container = document.createElement('div');

        container.innerHTML = renderToStaticMarkup(<MessageContainer messages = { [] } />);

        expect(container.querySelector('[role="log"]')?.getAttribute('aria-labelledby')).toBe(CHAT_HEADER_ID);
    });

    it('renders virtualized message groups when messages are provided', () => {
        const container = document.createElement('div');
        const messages: IMessage[] = [
            {
                displayName: 'Alice',
                isFromGuest: false,
                isFromVisitor: false,
                isReaction: false,
                lobbyChat: false,
                message: 'Hello',
                messageId: 'm1',
                messageType: MESSAGE_TYPE_REMOTE,
                participantId: 'p1',
                privateMessage: false,
                reactions: new Map(),
                recipient: '',
                timestamp: 1000
            },
            {
                displayName: 'Bob',
                isFromGuest: false,
                isFromVisitor: false,
                isReaction: false,
                lobbyChat: false,
                message: 'World',
                messageId: 'm2',
                messageType: MESSAGE_TYPE_REMOTE,
                participantId: 'p2',
                privateMessage: false,
                reactions: new Map(),
                recipient: '',
                timestamp: 2000
            }
        ];

        container.innerHTML = renderToStaticMarkup(<MessageContainer messages = { messages } />);

        expect(container.querySelector('#chatconversation')).not.toBeNull();
        expect(container.textContent).toContain('Hello');
        expect(container.textContent).toContain('World');
    });

    it('exposes each message as a list item within its sender group', () => {
        const container = document.createElement('div');
        const message: IMessage = {
            displayName: 'Alice',
            isReaction: false,
            lobbyChat: false,
            message: 'Hello',
            messageId: '1',
            messageType: MESSAGE_TYPE_REMOTE,
            participantId: 'alice',
            privateMessage: false,
            reactions: new Map(),
            recipient: '',
            timestamp: 1
        };
        const messages = [
            message,
            { ...message, message: 'Welcome', messageId: '2' },
            { ...message, displayName: 'Bob', message: 'Thanks', messageId: '3', participantId: 'bob' }
        ];

        container.innerHTML = renderToStaticMarkup(<MessageContainer messages = { messages } />);

        const groups = container.querySelectorAll('[role="log"] ul');

        expect(groups).toHaveLength(2);
        expect(Array.from(groups[0].querySelectorAll('li'), item => item.textContent)).toEqual([ 'Hello', 'Welcome' ]);
        expect(groups[1].querySelector('li')?.textContent).toBe('Thanks');
    });
});
