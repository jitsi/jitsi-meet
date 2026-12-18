// @vitest-environment happy-dom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { CHAT_HEADER_ID } from '../../constants';

import MessageContainer from './MessageContainer';

vi.mock('./ChatMessageGroup', () => {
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
});
