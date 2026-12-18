// @vitest-environment happy-dom
import React, { useEffect } from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import CurrentVisitorsList from './CurrentVisitorsList';

const counters = vi.hoisted(() => {
    return {
        mounts: 0,
        renders: 0
    };
});

vi.mock('../../../base/icons/svg', async (importOriginal: () => Promise<object>) => {
    const icon = () => null;

    return {
        ...await importOriginal(),
        IconArrowDown: icon,
        IconArrowUp: icon
    };
});
vi.mock('../../../base/icons/components/Icon', () => {
    return { default: () => null };
});
vi.mock('../../../visitors/actions', () => {
    return { subscribeVisitorsList: () => ({ type: 'SUBSCRIBE_VISITORS_LIST_TEST' }) };
});
vi.mock('../../../visitors/functions', () => {
    return {
        getVisitorsCount: (state: any) => state.visitors.count,
        getVisitorsList: (state: any) => state.visitors.list,
        isVisitorsListEnabled: () => true,
        isVisitorsListSubscribed: () => true,
        shouldDisplayCurrentVisitorsList: () => true
    };
});
vi.mock('react-virtualized-auto-sizer', () => {
    return {
        default: ({ children }: { children: Function; }) => children({
            height: 400,
            width: 300
        })
    };
});
vi.mock('./ParticipantItem', () => {
    return {
        default: ({ displayName }: { displayName: string; }) => {
            counters.renders++;
            useEffect(() => {
                counters.mounts++;
            }, []);

            return <span className = 'visitor'>{ displayName }</span>;
        }
    };
});

const VISITORS = Array.from({ length: 50 }, (_, i) => {
    return {
        id: `v${i}`,
        name: `Visitor ${i}`
    };
});

describe('CurrentVisitorsList', () => {
    let container: HTMLDivElement;
    let root: Root;
    let store: ReturnType<typeof createStore>;

    /**
     * Renders the list.
     *
     * @param {string} searchString - The participants pane search text.
     * @returns {void}
     */
    function render(searchString: string) {
        flushSync(() => {
            root.render(
                <Provider store = { store }>
                    <CurrentVisitorsList searchString = { searchString } />
                </Provider>
            );
        });
    }

    /**
     * Dispatches an action and renders the result.
     *
     * @param {Object} action - The action.
     * @returns {void}
     */
    function dispatch(action: AnyAction) {
        flushSync(() => {
            store.dispatch(action);
        });
    }

    const shownNames = () => Array.from(container.querySelectorAll('.visitor')).map(e => e.textContent);

    beforeEach(() => {
        counters.mounts = 0;
        counters.renders = 0;
        store = createStore((state: any = {
            'features/base/config': {},
            visitors: {
                count: VISITORS.length,
                list: VISITORS
            }
        }, action: AnyAction) => {
            switch (action.type) {
            case 'SET_COUNT':
                return {
                    ...state,
                    visitors: {
                        ...state.visitors,
                        count: action.count
                    }
                };
            case 'SET_LIST':
                return {
                    ...state,
                    visitors: {
                        ...state.visitors,
                        list: action.list
                    }
                };
            }

            return state;
        });
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        flushSync(() => root.unmount());
        container.remove();
    });

    it('does not remount or re-render the rows when only the visitor count changes', () => {
        render('visitor');

        // The search opens the list in an effect; this update renders the opened list.
        dispatch({
            count: 999,
            type: 'SET_COUNT'
        });

        const mounts = counters.mounts;
        const renders = counters.renders;

        expect(mounts).toBeGreaterThan(0);

        for (let i = 1; i <= 10; i++) {
            dispatch({
                count: 1000 + i,
                type: 'SET_COUNT'
            });
        }

        expect(counters.mounts).toBe(mounts);
        expect(counters.renders).toBe(renders);
    });

    it('keeps the rows of the visitors already shown when a visitor joins', () => {
        render('visitor');
        dispatch({
            count: 999,
            type: 'SET_COUNT'
        });

        const mounts = counters.mounts;

        dispatch({
            list: [ {
                id: 'new',
                name: 'Visitor new'
            }, ...VISITORS ],
            type: 'SET_LIST'
        });

        expect(shownNames()[0]).toBe('Visitor new');
        expect(counters.mounts).toBe(mounts + 1);
    });

    it('shows only the visitors that match the search', () => {
        dispatch({
            list: [
                {
                    id: 'a',
                    name: 'José Álvarez'
                },
                {
                    id: 'b',
                    name: 'Maria'
                },
                { id: 'c' }
            ],
            type: 'SET_LIST'
        });

        render('josé');
        dispatch({
            count: 999,
            type: 'SET_COUNT'
        });
        expect(shownNames()).toEqual([ 'José Álvarez' ]);

        render('fellow');
        expect(shownNames()).toEqual([ 'Fellow Jitster' ]);
    });
});
