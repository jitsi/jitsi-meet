// @vitest-environment happy-dom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { CHAT_HEADER_ID, MESSAGE_TYPE_REMOTE } from '../../constants';
import { IMessage } from '../../types';

import MessageContainer from './MessageContainer';

vi.mock('./ChatMessageGroup', () => {
    return {
        default: ({ messages }: { messages: IMessage[]; }) => (
            <div data-testid = 'group'>
                {messages.map(m => <span key = { m.messageId }>{m.message}</span>)}
            </div>
        )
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
});
