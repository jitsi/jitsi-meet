// @vitest-environment jsdom

import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, applyMiddleware, combineReducers, createStore } from 'redux';
import thunk from 'redux-thunk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ReducerRegistry from '../../../base/redux/ReducerRegistry';
import { setReactionQueue } from '../../actions.any';
import '../../reducer';

import ReactionsAnimations from './ReactionsAnimations';

vi.mock('../../functions.any', () => ({
    getReactionsQueue: (state: any) => state['features/reactions'].queue,
    isReactionsEnabled: () => true,
    shouldDisplayReactionsButtons: () => false
}));

const createReactions = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => {
    return {
        reaction: 'clap',
        uid: `${prefix}${i}`
    };
});

describe('ReactionsAnimations', () => {
    let container: HTMLDivElement;
    let root: Root;
    let store: any;

    const setQueue = (queue: ReturnType<typeof createReactions>) =>
        flushSync(() => store.dispatch(setReactionQueue(queue)));
    const getEmojis = () => Array.from(container.querySelectorAll('.reaction-emoji'));

    beforeEach(() => {
        vi.useFakeTimers();
        store = createStore(
            combineReducers<any, AnyAction>({
                'features/reactions': ReducerRegistry._elements['features/reactions']
            }),
            applyMiddleware(thunk));
        container = document.createElement('div');
        root = createRoot(container);
        flushSync(() => root.render(<Provider store = { store }><ReactionsAnimations /></Provider>));
    });

    afterEach(() => {
        root.unmount();
        vi.useRealTimers();
    });

    it('removes the reactions which arrived together with a single store update', () => {
        const onStoreUpdate = vi.fn();
        const first = createReactions('a', 10);
        const second = createReactions('b', 5);

        setQueue(first);
        vi.advanceTimersByTime(1000);
        setQueue([ ...first, ...second ]);
        store.subscribe(onStoreUpdate);

        vi.advanceTimersByTime(3999);
        expect(onStoreUpdate).not.toHaveBeenCalled();

        vi.advanceTimersByTime(1);
        expect(store.getState()['features/reactions'].queue).toEqual(second);
        expect(onStoreUpdate).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(1000);
        expect(store.getState()['features/reactions'].queue).toEqual([]);
        expect(onStoreUpdate).toHaveBeenCalledTimes(2);
    });

    it('does not update the store for reactions which are no longer queued', () => {
        const onStoreUpdate = vi.fn();
        const newer = createReactions('b', 5);

        setQueue(createReactions('a', 5));
        vi.advanceTimersByTime(1000);
        setQueue(newer);
        store.subscribe(onStoreUpdate);

        vi.advanceTimersByTime(4000);
        expect(onStoreUpdate).not.toHaveBeenCalled();
        expect(store.getState()['features/reactions'].queue).toEqual(newer);
    });

    it('keeps the animation of a reaction when the ones before it are removed', () => {
        const queue = createReactions('a', 3);

        setQueue(queue);
        const last = getEmojis()[2];

        expect(last.className).toBe('reaction-emoji reaction-2');

        setQueue(queue.slice(2));
        expect(getEmojis()).toEqual([ last ]);
        expect(last.className).toBe('reaction-emoji reaction-2');
    });
});
