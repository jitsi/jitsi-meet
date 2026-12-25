// @vitest-environment happy-dom
/* eslint-disable react/jsx-no-bind, react/no-multi-comp */
import React, { useState } from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IMessage } from '../../types';

import ChatInput from './ChatInput';

vi.mock('../../../base/i18n/functions', () => ({
    translate: (Component: React.ComponentType<any>) => (props: object) => (<Component
        { ...props }
        t = { (key: string) => key } />)
}));
vi.mock('../../../base/environment/utils', () => ({ isMobileBrowser: () => false }));
vi.mock('../../../base/ui/components/web/Button', () => ({
    default: ({ onClick }: { onClick: () => void; }) => (<button
        id = 'send'
        onClick = { onClick } />)
}));
vi.mock('../../../base/ui/components/web/Input', () => ({
    default: React.forwardRef<HTMLTextAreaElement, any>(({ onChange, onKeyDown, onKeyPress, value }, ref) => (<textarea
        onChange = { e => onChange(e.target.value) }
        onKeyDown = { onKeyDown }
        onKeyPress = { onKeyPress }
        ref = { ref }
        value = { value } />))
}));
vi.mock('../../functions', () => ({
    areSmileysDisabled: () => true,
    isSendGroupChatDisabled: () => false,
    isSendPrivateChatDisabled: () => false
}));
vi.mock('./SmileysPanel', () => ({ default: () => null }));

const DRAFT = 'an unsent draft';
const FIRST = { message: 'first message', messageId: '1' } as IMessage;
const SECOND = { message: 'second message', messageId: '2' } as IMessage;

describe('ChatInput', () => {
    const onSend = vi.fn();
    let container: HTMLDivElement;
    let root: Root;
    let edit: (message?: IMessage) => void;

    /**
     * Holds the edited message the way the chat panel does.
     *
     * @returns {ReactElement}
     */
    function Panel() {
        const [ editingMessage, setEditingMessage ] = useState<IMessage | undefined>();

        edit = message => flushSync(() => setEditingMessage(message));

        return (
            <ChatInput
                editingMessage = { editingMessage }
                onCancelEdit = { () => setEditingMessage(undefined) }
                onSend = { (text: string) => {
                    onSend(text);
                    setEditingMessage(undefined);
                } } />
        );
    }

    const getTextArea = () => container.querySelector('textarea') as HTMLTextAreaElement;

    /**
     * Types a text in the message input.
     *
     * @param {string} text - The text.
     * @returns {void}
     */
    function type(text: string) {
        const textArea = getTextArea();

        // Goes around the value tracking of React, which otherwise drops the event.
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(textArea, text);
        flushSync(() => {
            textArea.dispatchEvent(new Event('input', { bubbles: true }));
        });
    }

    const send = () => flushSync(() => (container.querySelector('#send') as HTMLButtonElement).click());

    beforeEach(() => {
        const store = createStore(() => ({ 'features/chat': { width: {} } }));

        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        flushSync(() => root.render(
            <Provider store = { store }>
                <Panel />
            </Provider>
        ));
        type(DRAFT);
        expect(getTextArea().value).toBe(DRAFT);
    });

    afterEach(() => {
        flushSync(() => root.unmount());
        container.remove();
        vi.clearAllMocks();
    });

    it('restores the draft when the edit is cancelled', () => {
        edit(FIRST);
        expect(getTextArea().value).toBe(FIRST.message);

        edit(undefined);
        expect(getTextArea().value).toBe(DRAFT);
    });

    it('restores the draft when the edit is cancelled with Escape', () => {
        edit(FIRST);
        flushSync(() => {
            getTextArea().dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
        });

        expect(getTextArea().value).toBe(DRAFT);
    });

    it('restores the draft after the edit is sent', () => {
        edit(FIRST);
        type('corrected');
        send();

        expect(onSend).toHaveBeenCalledExactlyOnceWith('corrected');
        expect(getTextArea().value).toBe(DRAFT);
    });

    it('keeps the draft when another message is edited before the first edit ends', () => {
        edit(FIRST);
        type('half corrected');
        edit(SECOND);
        expect(getTextArea().value).toBe(SECOND.message);

        edit(undefined);
        expect(getTextArea().value).toBe(DRAFT);
    });

    it('does not bring back a draft that was sent', () => {
        edit(FIRST);
        edit(undefined);
        send();
        expect(onSend).toHaveBeenCalledExactlyOnceWith(DRAFT);
        expect(getTextArea().value).toBe('');

        edit(SECOND);
        edit(undefined);
        expect(getTextArea().value).toBe('');
    });
});
