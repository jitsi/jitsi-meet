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

vi.mock('../../../visitors/actions', () => {
    return { subscribeVisitorsList: () => ({ type: 'SUBSCRIBE_VISITORS_LIST_TEST' }) };
});
vi.mock('../../../visitors/functions', () => {
    return {
        getVisitorsCount: (state: any) => state.count,
        getVisitorsList: (state: any) => state.list,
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

    const shownNames = () => Array.from(container.querySelectorAll('.visitor'), e => e.textContent);
    const update = (changes: object) => flushSync(() => store.dispatch({
        changes,
        type: 'UPDATE'
    }));

    // A search opens the list in an effect, so the count update renders the opened list.
    const render = (searchString: string) => {
        flushSync(() => root.render(
            <Provider store = { store }>
                <CurrentVisitorsList searchString = { searchString } />
            </Provider>
        ));
        update({ count: 999 });
    };

    beforeEach(() => {
        counters.mounts = 0;
        counters.renders = 0;
        store = createStore((state: any = {
            'features/base/config': {},
            count: VISITORS.length,
            list: VISITORS
        }, { changes }: AnyAction) => {
            return {
                ...state,
                ...changes
            };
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

        const { mounts, renders } = counters;

        expect(mounts).toBeGreaterThan(0);

        for (let i = 1; i <= 10; i++) {
            update({ count: 1000 + i });
        }

        expect(counters.mounts).toBe(mounts);
        expect(counters.renders).toBe(renders);
    });

    it('keeps the rows of the visitors already shown when a visitor joins', () => {
        render('visitor');

        const { mounts } = counters;

        update({ list: [ {
            id: 'new',
            name: 'Visitor new'
        }, ...VISITORS ] });

        expect(shownNames()[0]).toBe('Visitor new');
        expect(counters.mounts).toBe(mounts + 1);
    });

    it('shows only the visitors that match the search', () => {
        update({ list: [ {
            id: 'a',
            name: 'José Álvarez'
        }, {
            id: 'b',
            name: 'Maria'
        }, { id: 'c' } ] });

        render('josé');
        expect(shownNames()).toEqual([ 'José Álvarez' ]);

        render('fellow');
        expect(shownNames()).toEqual([ 'Fellow Jitster' ]);
    });
});
