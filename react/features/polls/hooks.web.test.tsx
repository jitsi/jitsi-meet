// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { Store, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';

import PollsButton from './components/web/PollsButton';
import { usePollsButton } from './hooks.web';

const mocks = vi.hoisted(() => ({
    arePollsDisabled: vi.fn()
}));

vi.mock('../conference/functions.any', () => ({
    arePollsDisabled: mocks.arePollsDisabled
}));
vi.mock('./components/web/PollsButton', () => ({
    default: () => null
}));

interface ITestState {
    disabled: boolean;
}

type TestAction = { disabled: boolean; type: 'SET_DISABLED'; } | { type: string; };

/**
 * Creates a minimal Redux store to drive polls-disabled updates.
 *
 * @param {boolean} initialDisabled - Initial disabled state.
 * @returns {Store<ITestState, TestAction>}
 */
function createTestStore(initialDisabled: boolean): Store<ITestState, TestAction> {
    const initialState: ITestState = { disabled: initialDisabled };

    return createStore((state: ITestState = initialState, action: TestAction): ITestState => {
        if (action.type === 'SET_DISABLED') {
            return { disabled: (action as { disabled: boolean; }).disabled };
        }

        return state;
    });
}

let pollsButtonResult: ReturnType<typeof usePollsButton>;

const PollsButtonHarness = () => {
    pollsButtonResult = usePollsButton();

    return null;
};

describe('usePollsButton', () => {
    let container: HTMLDivElement;
    let root: Root;

    /**
     * Renders usePollsButton inside a Redux Provider.
     *
     * @param {Store<ITestState, TestAction>} store - Redux store.
     * @returns {void}
     */
    function renderHook(store: Store<ITestState, TestAction>) {
        flushSync(() => {
            root.render(
                <Provider store = { store as unknown as Store<IReduxState> }>
                    <PollsButtonHarness />
                </Provider>
            );
        });
    }

    beforeEach(() => {
        vi.clearAllMocks();
        mocks.arePollsDisabled.mockImplementation((state: ITestState) => state.disabled);
        container = document.createElement('div');
        root = createRoot(container);
    });

    afterEach(() => {
        root.unmount();
    });

    it('returns the expected button configuration when polls are enabled', () => {
        const store = createTestStore(false);

        renderHook(store);

        expect(pollsButtonResult).toEqual({
            key: 'polls',
            Content: PollsButton,
            group: 2
        });
    });

    it('returns undefined when polls are disabled', () => {
        const store = createTestStore(true);

        renderHook(store);

        expect(pollsButtonResult).toBeUndefined();
    });

    it('updates when the polls-disabled state changes', () => {
        const store = createTestStore(true);

        renderHook(store);
        expect(pollsButtonResult).toBeUndefined();

        flushSync(() => {
            store.dispatch({ type: 'SET_DISABLED', disabled: false });
        });
        expect(pollsButtonResult).toEqual({
            key: 'polls',
            Content: PollsButton,
            group: 2
        });

        flushSync(() => {
            store.dispatch({ type: 'SET_DISABLED', disabled: true });
        });
        expect(pollsButtonResult).toBeUndefined();
    });
});
