// @vitest-environment jsdom
/* eslint-disable react/no-multi-comp */

import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, Store, createStore } from 'redux';
import { afterEach, describe, expect, it, vi } from 'vitest';

import PollCreate from './PollCreate';

const question = vi.hoisted(() => {
    return { autoFocus: undefined as boolean | undefined };
});

// Render the form without React Native. The tests only need the props of the question input.
vi.mock('react-native', () => {
    const Box = ({ children }: { children?: React.ReactNode; }) => <>{ children }</>;

    return {
        FlatList: ({ ListHeaderComponent }: { ListHeaderComponent: React.ReactNode; }) => <>{ ListHeaderComponent }</>,
        Platform: { OS: 'ios' },
        SafeAreaView: Box,
        Text: Box,
        View: Box
    };
});
vi.mock('react-native-paper', () => ({ Divider: () => null }));
vi.mock('../../../base/modal/hooks.native', () => ({ useKeyboardVisible: () => false }));
vi.mock('../../../base/ui/components/BaseTheme.native', () => ({ default: { palette: {} } }));
vi.mock('../../../base/ui/components/native/Button', () => ({ default: () => null }));
vi.mock('../../../base/ui/components/native/Input', () => ({ default: (props: { autoFocus?: boolean; id: string; }) => {
    if (props.id === 'polls.create.pollQuestion') {
        question.autoFocus = props.autoFocus;
    }

    return null;
} }));
vi.mock('../../../base/ui/components/native/Switch', () => ({ default: () => null }));
vi.mock('../../../base/ui/constants.native', () => ({ BUTTON_TYPES: {} }));
vi.mock('../../actions', () => ({ editPoll: vi.fn() }));
vi.mock('../../functions', () => ({ isIdenticalToPreviousAnswer: () => false }));
vi.mock('./styles', () => ({
    dialogStyles: {},
    pollsStyles: {}
}));

/* eslint-disable react/jsx-no-bind */
vi.mock('../AbstractPollCreate', () => {
    const noop = () => undefined;
    const t = (key: string) => key;

    return {
        default: (Component: React.ComponentType<any>) => () => (
            <Component
                addAnswer = { noop }
                answers = { [] }
                isSubmitDisabled = { false }
                onSubmit = { noop }
                question = ''
                removeAnswer = { noop }
                setAnswer = { noop }
                setCreateMode = { noop }
                setQuestion = { noop }
                setSingleAnswer = { noop }
                showSingleAnswer = { false }
                singleAnswer = { false }
                t = { t } />
        )
    };
});
/* eslint-enable react/jsx-no-bind */

interface ITestState {
    'features/chat': { focusedTab: string; };
}

describe('PollCreate (native)', () => {
    let root: Root | undefined;

    /**
     * Renders the form with the given chat tab on screen.
     *
     * @param {string} focusedTab - The chat tab on screen.
     * @returns {Store}
     */
    function render(focusedTab: string) {
        const store: Store<ITestState, AnyAction> = createStore((state: ITestState = {
            'features/chat': { focusedTab }
        }, action: AnyAction) => (action.type === 'FOCUS' ? { 'features/chat': { focusedTab: action.tab } } : state));

        root = createRoot(document.createElement('div'));
        flushSync(() => root?.render(
            <Provider store = { store }>
                <PollCreate setCreateMode = { vi.fn() } />
            </Provider>
        ));

        return store;
    }

    afterEach(() => {
        root?.unmount();
        root = undefined;
        question.autoFocus = undefined;
    });

    it('focuses the question when the Polls tab is on screen', () => {
        render('polls-tab');

        expect(question.autoFocus).toBe(true);
    });

    it('does not take the keyboard while the form is behind the Chat tab', () => {
        render('chat-tab');

        expect(question.autoFocus).toBe(false);
    });

    it('lets the question take focus once the user switches to the Polls tab', () => {
        const store = render('chat-tab');

        flushSync(() => {
            store.dispatch({
                type: 'FOCUS',
                tab: 'polls-tab'
            });
        });

        expect(question.autoFocus).toBe(true);
    });
});
