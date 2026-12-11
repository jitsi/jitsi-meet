// @vitest-environment happy-dom

import { AnyAction, Reducer, createStore } from 'redux';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { APP_STATE_CHANGED } from '../../mobile/background/actionTypes';

import MiddlewareRegistry from './MiddlewareRegistry';
import PersistenceRegistry from './PersistenceRegistry';

import './middleware';

/**
 * Longer than the delay with which the middleware persists the state, so that advancing the clock by it leaves no
 * persist pending and the throttle idle.
 */
const LONGER_THAN_PERSIST_DELAY = 10000;

/**
 * The state of the store used by the tests.
 */
interface ICounterState {

    /**
     * The app state the mobile app last reported.
     */
    appState?: string;

    /**
     * The number of INCREMENT actions that were dispatched.
     */
    count: number;
}

/**
 * A reducer that produces a new state on every INCREMENT action and keeps the app state, as the mobile background
 * feature does.
 *
 * @param {ICounterState} state - The current state.
 * @param {AnyAction} action - The dispatched action.
 * @returns {ICounterState}
 */
const reducer: Reducer<ICounterState, AnyAction> = (state = { count: 0 }, action) => {
    switch (action.type) {
    case 'INCREMENT':
        return { ...state, count: state.count + 1 };
    case APP_STATE_CHANGED:
        return { ...state, appState: action.appState };
    }

    return state;
};

describe('state persistence middleware on mobile', () => {
    const persistState = vi.spyOn(PersistenceRegistry, 'persistState');

    beforeAll(() => {
        // The throttle of the middleware lives as long as the module, so all the tests share one clock.
        vi.useFakeTimers();
    });

    afterAll(() => {
        vi.useRealTimers();
    });

    beforeEach(() => {
        // Nothing is pending and the throttle is idle, so the first state change of a test is persisted right away.
        vi.advanceTimersByTime(LONGER_THAN_PERSIST_DELAY);
        persistState.mockReset();
        persistState.mockImplementation(() => undefined);
    });

    it.each([ 'background', 'inactive' ])('persists a pending state change when the app goes %s', appState => {
        const store = createStore(reducer, MiddlewareRegistry.applyMiddleware());

        store.dispatch({ type: 'INCREMENT' });

        // A setting changed right before the app is left, e.g. the language, waits for the delay.
        store.dispatch({ type: 'INCREMENT' });
        expect(persistState).toHaveBeenCalledTimes(1);

        store.dispatch({ appState, type: APP_STATE_CHANGED });

        expect(persistState).toHaveBeenCalledTimes(2);
        expect(persistState).toHaveBeenLastCalledWith({ appState, count: 2 });
    });

    it('leaves a pending state change to the delay when the app becomes active', () => {
        const store = createStore(reducer, MiddlewareRegistry.applyMiddleware());

        store.dispatch({ type: 'INCREMENT' });
        store.dispatch({ type: 'INCREMENT' });
        store.dispatch({ appState: 'active', type: APP_STATE_CHANGED });

        expect(persistState).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(LONGER_THAN_PERSIST_DELAY);
        expect(persistState).toHaveBeenCalledTimes(2);
        expect(persistState).toHaveBeenLastCalledWith({ appState: 'active', count: 2 });
    });
});
