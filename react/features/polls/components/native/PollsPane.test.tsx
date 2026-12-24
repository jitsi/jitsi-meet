// @vitest-environment jsdom

import React from 'react';
import { Root, createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { Provider } from 'react-redux';
import { Store, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ReducerRegistry from '../../../base/redux/ReducerRegistry';
import { resetUnreadPollsCount } from '../../actions';
import '../../reducer';

import PollsPane from './PollsPane';

const pane = vi.hoisted(() => {
    return {
        isFocused: true,
        onCreate: undefined as (() => void) | undefined,
        setCreateMode: undefined as ((mode: boolean) => void) | undefined
    };
});

// Render the pane without React Native: the tests only need its effects and the real polls reducer.
vi.mock('@react-navigation/native', () => ({
    useIsFocused: () => pane.isFocused,
    useNavigation: () => ({ setOptions: () => undefined })
}));
vi.mock('react-i18next', async importOriginal => ({
    ...await importOriginal<typeof import('react-i18next')>(),
    useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('../../../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../../../notifications/actions', () => ({ showErrorNotification: vi.fn() }));
vi.mock('../../../notifications/constants', () => ({ NOTIFICATION_TIMEOUT_TYPE: {} }));
vi.mock('../../functions', () => ({
    getEditingPoll: () => undefined,
    isCreatePollDisabled: () => false
}));
vi.mock('../../../base/modal/components/JitsiScreen', () => ({
    default: ({ children, footerComponent }: { children: React.ReactNode; footerComponent: () => React.ReactNode; }) =>
        <>{ footerComponent() }{ children }</>
}));
vi.mock('../../../base/ui/components/native/Button', () => ({
    default: ({ onClick }: { onClick: () => void; }) => {
        pane.onCreate = onClick;

        return null;
    }
}));
vi.mock('../../../base/ui/constants.native', () => ({ BUTTON_TYPES: {} }));
vi.mock('../../../mobile/navigation/components/TabBarLabelCounter', () => ({ TabBarLabelCounter: () => null }));
vi.mock('./PollCreate', () => ({
    default: ({ setCreateMode }: { setCreateMode: (mode: boolean) => void; }) => {
        pane.setCreateMode = setCreateMode;

        return null;
    }
}));
vi.mock('./PollsList', () => ({ default: () => null }));
vi.mock('./styles', () => ({ pollsStyles: {} }));

let root: Root | undefined;
let store: Store;

/**
 * The unread polls count of the test store.
 *
 * @returns {number}
 */
function unreadPollsCount(): number {
    return store.getState()['features/polls'].unreadPollsCount;
}

/**
 * Lets a poll arrive which has not been seen yet, as the polls middleware does.
 *
 * @returns {void}
 */
function receiveUnseenPoll() {
    act(() => {
        store.dispatch({
            type: 'RECEIVE_POLL',
            notify: true,
            poll: { pollId: 'poll-1' },
            unread: true
        });
    });
}

/**
 * Renders the pane, or renders it again after a change of focus.
 *
 * @param {boolean} isFocused - Whether the Polls tab is on screen.
 * @returns {void}
 */
function render(isFocused = true) {
    pane.isFocused = isFocused;
    act(() => root?.render(
        <Provider store = { store }>
            <PollsPane />
        </Provider>
    ));
}

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

    const reducer = ReducerRegistry._elements['features/polls'];

    store = createStore((state: any, action: any) => {
        return {
            'features/chat': { focusedTab: 'polls-tab' },
            'features/polls': reducer(state?.['features/polls'], action)
        };
    });
    root = createRoot(document.createElement('div'));
});

afterEach(() => {
    act(() => root?.unmount());
    root = undefined;
});

describe('PollsPane (native) unread polls', () => {
    it('does not count a poll that arrives while the list is on screen', () => {
        render();
        receiveUnseenPoll();

        expect(unreadPollsCount()).toBe(0);
    });

    it('keeps a poll unread while the pane is behind another tab', () => {
        render(false);
        receiveUnseenPoll();

        expect(unreadPollsCount()).toBe(1);
    });

    it('clears the polls that were unread before the pane opened when it is left', () => {
        receiveUnseenPoll();
        render();
        render(false);

        expect(unreadPollsCount()).toBe(0);
    });

    it('keeps a poll unread while the form hides the list, also after a switch of tabs', () => {
        render();
        act(() => pane.onCreate?.());
        receiveUnseenPoll();
        render(false);
        act(() => {
            store.dispatch(resetUnreadPollsCount());
        });

        expect(unreadPollsCount()).toBe(1);
    });

    it('clears the count when Save or Cancel brings the list back', () => {
        render();
        act(() => pane.onCreate?.());
        receiveUnseenPoll();
        act(() => pane.setCreateMode?.(false));

        expect(unreadPollsCount()).toBe(0);
    });

    it('keeps a poll unread when the chat screen closes with the form open', () => {
        render();
        act(() => pane.onCreate?.());
        receiveUnseenPoll();
        act(() => root?.unmount());
        root = undefined;

        expect(unreadPollsCount()).toBe(1);
    });
});
