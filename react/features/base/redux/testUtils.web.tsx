import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';

/**
 * An action no hook under test depends on, such as the many the conference dispatches while nothing changes for the
 * component which uses the hook.
 */
const UNRELATED_ACTION = 'UNRELATED_ACTION';

/**
 * Merges {@code action.state} into the top level of the state.
 */
const UPDATE_STATE = 'UPDATE_STATE';

/**
 * The roots rendered by {@link renderHookWithStore} which are still mounted.
 */
const roots: Root[] = [];

/**
 * Renders a component which calls the given hook, inside a redux store which starts with the given state, and counts
 * the renders of that component.
 *
 * @param {Function} useHook - The hook.
 * @param {Object} initialState - The initial state of the store.
 * @returns {Object}
 */
export function renderHookWithStore<T, S extends object>(useHook: () => T, initialState: S) {
    /**
     * The reducer of the store.
     *
     * @param {Object} state - The current state.
     * @param {AnyAction} action - The action.
     * @returns {Object}
     */
    function reducer(state: S = initialState, action: AnyAction): S {
        switch (action.type) {
        case UNRELATED_ACTION:
            // A new state object with the same slices, like a store where another feature's state changed.
            return { ...state };
        case UPDATE_STATE:
            return {
                ...state,
                ...action.state
            };
        }

        return state;
    }

    const store = createStore(reducer);
    const result: { renders: number; value: T | undefined; } = {
        renders: 0,
        value: undefined
    };

    /**
     * Calls the hook.
     *
     * @returns {null}
     */
    function Probe() {
        result.renders++;
        result.value = useHook();

        return null;
    }

    const root = createRoot(document.createElement('div'));

    roots.push(root);
    flushSync(() => root.render(<Provider store = { store }><Probe /></Provider>));

    return {

        /**
         * Dispatches actions which change nothing the hook selects, each in its own render pass.
         *
         * @param {number} count - How many actions to dispatch.
         * @returns {void}
         */
        dispatchUnrelatedActions(count = 10) {
            for (let i = 0; i < count; i++) {
                flushSync(() => {
                    store.dispatch({ type: UNRELATED_ACTION });
                });
            }
        },
        result,
        store,

        /**
         * Merges the given slices into the top level of the state.
         *
         * @param {Object} state - The slices to replace.
         * @returns {void}
         */
        updateState(state: Partial<S>) {
            flushSync(() => {
                store.dispatch({
                    type: UPDATE_STATE,
                    state
                });
            });
        }
    };
}

/**
 * Unmounts everything {@link renderHookWithStore} rendered. Call it in {@code afterEach}.
 *
 * @returns {void}
 */
export function unmountRenderedHooks() {
    for (const root of roots.splice(0)) {
        root.unmount();
    }
}
