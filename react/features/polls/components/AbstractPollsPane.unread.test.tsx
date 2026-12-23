// @vitest-environment jsdom

import React from 'react';
import { Root, createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { Provider } from 'react-redux';
import { Store, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ReducerRegistry from '../../base/redux/ReducerRegistry';
import { resetUnreadPollsCount } from '../actions';
import { usePollFormOpen } from '../hooks.form';
import '../reducer';

import AbstractPollsPane, { AbstractProps } from './AbstractPollsPane';

vi.mock('react-i18next', async importOriginal => ({
    ...await importOriginal<typeof import('react-i18next')>(),
    useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('../../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../../notifications/actions', () => ({ showErrorNotification: vi.fn() }));
vi.mock('../../notifications/constants', () => ({ NOTIFICATION_TIMEOUT_TYPE: {} }));
vi.mock('../functions', () => ({
    getEditingPoll: () => undefined,
    isCreatePollDisabled: () => false
}));

let props: AbstractProps;
let root: Root;
let store: Store;

const Pane = AbstractPollsPane((received: AbstractProps) => {
    props = received;
    usePollFormOpen(received.createMode);

    return null;
});

/**
 * The polls state of the test store.
 *
 * @returns {Object}
 */
function polls(): any {
    return store.getState()['features/polls'];
}

/**
 * Lets a poll arrive which has not been seen.
 *
 * @returns {void}
 */
function receiveUnseenPoll() {
    act(() => {
        store.dispatch({
            type: 'RECEIVE_POLL',
            poll: { pollId: 'poll-1' },
            unread: true
        });
    });
}

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

    const reducer = ReducerRegistry._elements['features/polls'];

    store = createStore((state: any, action: any) => {
        return { 'features/polls': reducer(state?.['features/polls'], action) };
    });
    root = createRoot(document.createElement('div'));
    act(() => root.render(
        <Provider store = { store }>
            <Pane />
        </Provider>
    ));
});

afterEach(() => {
    act(() => root.unmount());
});

describe('AbstractPollsPane unread polls', () => {
    it('keeps a poll unread while the form hides the list, also across a switch of tabs', () => {
        act(() => props.onCreate());
        receiveUnseenPoll();

        expect(polls().isPollFormOpen).toBe(true);

        // Switching to the Polls tab or closing the panel resets the count.
        act(() => {
            store.dispatch(resetUnreadPollsCount());
        });

        expect(polls().unreadPollsCount).toBe(1);
    });

    it('clears the count once Save or Cancel brings the list back', () => {
        act(() => props.onCreate());
        receiveUnseenPoll();
        act(() => props.setCreateMode(false));

        expect(polls()).toMatchObject({ isPollFormOpen: false, unreadPollsCount: 0 });
    });

    it('keeps the count when the pane closes with the form still open', () => {
        act(() => props.onCreate());
        receiveUnseenPoll();
        act(() => root.render(<Provider store = { store }>{null}</Provider>));

        expect(polls()).toMatchObject({ isPollFormOpen: false, unreadPollsCount: 1 });
    });
});
