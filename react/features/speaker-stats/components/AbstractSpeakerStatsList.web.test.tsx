// @vitest-environment happy-dom
import React, { useState } from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import abstractSpeakerStatsList from './AbstractSpeakerStatsList';

vi.mock('react-i18next', () => {
    return {
        useTranslation: () => ({ t: (key: string) => key })
    };
});
vi.mock('../../base/participants/functions', () => {
    return {
        getLocalParticipant: () => ({ id: 'local', name: 'Local' })
    };
});
vi.mock('../actions.any', () => {
    return {
        initUpdateStats: () => ({ type: 'TEST_INIT_UPDATE_STATS' })
    };
});

const SET_HIDDEN = 'TEST_SET_HIDDEN';

function makeStats(name: string, hidden = false) {
    return {
        hidden,
        getDisplayName: () => name,
        getFaceLandmarks: () => [],
        getTotalDominantSpeakerTime: () => 0,
        hasLeft: () => false,
        isDominantSpeaker: () => false,
        isLocalStats: () => false
    };
}

function reducer(state: any, action: AnyAction) {
    if (action.type === SET_HIDDEN) {
        return {
            ...state,
            'features/speaker-stats': {
                ...state['features/speaker-stats'],
                stats: {
                    a: makeStats('Alice', action.hidden.includes('a')),
                    b: makeStats('Bob', action.hidden.includes('b'))
                }
            }
        };
    }

    return state;
}

function Item({ displayName }: { displayName: string; }) {
    const [ label ] = useState(displayName);

    return <span className = 'speaker'>{ label }</span>;
}

// eslint-disable-next-line react/no-multi-comp
function List() {
    return <div>{ abstractSpeakerStatsList(Item) }</div>;
}

describe('abstractSpeakerStatsList', () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        flushSync(() => root.unmount());
        container.remove();
    });

    it('keeps rendering when a search changes how many speakers are shown', () => {
        const store = createStore(reducer, {
            'features/base/conference': {},
            'features/base/config': {},
            'features/face-landmarks': { faceLandmarks: [] },
            'features/speaker-stats': {
                showFaceExpressions: false,
                sortedSpeakerStatsIds: [ 'a', 'b' ],
                stats: { a: makeStats('Alice'), b: makeStats('Bob') }
            }
        });

        flushSync(() => {
            root.render(
                <Provider store = { store }>
                    <List />
                </Provider>
            );
        });
        expect(container.querySelectorAll('.speaker')).toHaveLength(2);

        flushSync(() => {
            store.dispatch({ type: SET_HIDDEN, hidden: [ 'b' ] });
        });
        expect(Array.from(container.querySelectorAll('.speaker'), e => e.textContent)).toEqual([ 'Alice' ]);

        flushSync(() => {
            store.dispatch({ type: SET_HIDDEN, hidden: [] });
        });
        expect(container.querySelectorAll('.speaker')).toHaveLength(2);
    });
});
