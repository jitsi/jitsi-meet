// @vitest-environment jsdom

import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, Store, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import PollsPane from './PollsPane';

const navigation = vi.hoisted(() => {
    return {
        isFocused: true,
        setOptions: () => undefined
    };
});

// Render the pane without React Native: the tests only need its effects.
vi.mock('@react-navigation/native', () => ({
    useIsFocused: () => navigation.isFocused,
    useNavigation: () => navigation
}));
vi.mock('../../../base/modal/components/JitsiScreen', () => ({ default: () => null }));
vi.mock('../../../base/ui/components/native/Button', () => ({ default: () => null }));
vi.mock('../../../base/ui/constants.native', () => ({ BUTTON_TYPES: {} }));
vi.mock('../../../mobile/navigation/components/TabBarLabelCounter', () => ({ TabBarLabelCounter: () => null }));
vi.mock('../../actions', () => ({ resetUnreadPollsCount: () => ({ type: 'RESET_UNREAD_POLLS_COUNT' }) }));
/* eslint-disable react/jsx-no-bind */
vi.mock('../AbstractPollsPane', () => {
    const noop = () => undefined;
    const t = (key: string) => key;

    return {
        default: (Component: React.ComponentType<any>) => (props: any) => (
            <Component
                { ...props }
                createMode = { false }
                isCreatePollsDisabled = { false }
                onCreate = { noop }
                setCreateMode = { noop }
                t = { t } />
        )
    };
});
/* eslint-enable react/jsx-no-bind */
vi.mock('./PollCreate', () => ({ default: () => null }));
vi.mock('./PollsList', () => ({ default: () => null }));
vi.mock('./styles', () => ({ pollsStyles: {} }));

const SET_UNREAD = 'SET_UNREAD';

interface ITestState {
    'features/chat': { focusedTab: string; };
    'features/polls': { unreadPollsCount: number; };
}

/**
 * The reducer of the test store: it keeps the unread polls count and records nothing else.
 *
 * @param {ITestState} state - The current state.
 * @param {AnyAction} action - The action.
 * @returns {ITestState}
 */
function reducer(state: ITestState = {
    'features/chat': { focusedTab: 'polls-tab' },
    'features/polls': { unreadPollsCount: 0 }
}, action: AnyAction): ITestState {
    switch (action.type) {
    case SET_UNREAD:
        return {
            ...state,
            'features/polls': { unreadPollsCount: action.count }
        };
    case 'RESET_UNREAD_POLLS_COUNT':
        return {
            ...state,
            'features/polls': { unreadPollsCount: 0 }
        };
    }

    return state;
}

describe('PollsPane (native)', () => {
    let root: Root | undefined;
    let resets: number;
    let store: Store<ITestState, AnyAction>;

    /**
     * Renders the pane, or renders it again after a change of focus.
     *
     * @returns {void}
     */
    function render() {
        flushSync(() => root?.render(
            <Provider store = { store }>
                <PollsPane />
            </Provider>
        ));
    }

    /**
     * Sets the unread polls count, as the reducer does when a poll arrives.
     *
     * @param {number} count - The new count.
     * @returns {void}
     */
    function setUnread(count: number) {
        flushSync(() => {
            store.dispatch({
                type: SET_UNREAD,
                count
            });
        });
    }

    beforeEach(() => {
        navigation.isFocused = true;
        resets = 0;
        store = createStore(reducer);
        const dispatch = store.dispatch;

        store.dispatch = ((action: AnyAction) => {
            if (action.type === 'RESET_UNREAD_POLLS_COUNT') {
                resets++;
            }

            return dispatch(action);
        }) as typeof store.dispatch;
        root = createRoot(document.createElement('div'));
    });

    afterEach(() => {
        root?.unmount();
        root = undefined;
    });

    it('clears a poll that arrives while the Polls tab is on screen', () => {
        render();
        setUnread(1);

        expect(store.getState()['features/polls'].unreadPollsCount).toBe(0);
    });

    it('clears the unread polls when the Polls tab loses focus', () => {
        render();
        resets = 0;

        navigation.isFocused = false;
        render();

        expect(resets).toBe(1);
    });

    it('clears the unread polls when the pane is unmounted while on screen', () => {
        render();
        resets = 0;

        flushSync(() => root?.unmount());
        root = undefined;

        expect(resets).toBe(1);
    });

    it('keeps a poll unread while the pane is mounted behind another tab', () => {
        navigation.isFocused = false;
        render();
        setUnread(1);

        expect(store.getState()['features/polls'].unreadPollsCount).toBe(1);
        expect(resets).toBe(0);
    });
});
