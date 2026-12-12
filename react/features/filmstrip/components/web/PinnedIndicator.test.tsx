// @vitest-environment jsdom

import React, { Profiler } from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';
import { afterEach, describe, expect, it, vi } from 'vitest';

import PinnedIndicator from './PinnedIndicator';

interface ITestState {
    activeParticipants: Array<{ participantId: string; pinned?: boolean; }>;
    participants: {
        [id: string]: {
            id: string;
            pinned?: boolean;
        };
    };
    stageFilmstrip: boolean;
    unrelated: number;
}

vi.mock('../../../base/icons/svg', () => ({ IconPin: 'IconPin' }));
vi.mock('../../../base/participants/functions', () => ({
    getParticipantById: (state: ITestState, id: string) => state.participants[id]
}));
vi.mock('../../../base/react/components/web/BaseIndicator', () => ({ default: () => null }));

// Unlike the real one, this getPinnedActiveParticipants is not memoized and returns a new array on every call, so the
// tests also catch an indicator which depends on the reference of the list.
vi.mock('../../functions.web', () => ({
    getPinnedActiveParticipants: (state: ITestState) => state.activeParticipants.filter(p => p.pinned),
    isStageFilmstripAvailable: (state: ITestState) => state.stageFilmstrip
}));

/**
 * An action which changes nothing for the indicator, such as the many the conference dispatches.
 */
const UNRELATED_ACTION = 'UNRELATED_ACTION';

const UPDATE_STATE = 'UPDATE_STATE';

/**
 * A meeting with the stage filmstrip, where participant 'a' is pinned to the stage and 'b' is not.
 */
const INITIAL_STATE: ITestState = {
    activeParticipants: [
        {
            participantId: 'a',
            pinned: true
        },
        {
            participantId: 'b',
            pinned: false
        }
    ],
    participants: {
        a: { id: 'a' },
        b: { id: 'b' }
    },
    stageFilmstrip: true,
    unrelated: 0
};

/**
 * The reducer of the test store.
 *
 * @param {ITestState} state - The current state.
 * @param {AnyAction} action - The action.
 * @returns {ITestState}
 */
function reducer(state: ITestState = INITIAL_STATE, action: AnyAction): ITestState {
    switch (action.type) {
    case UNRELATED_ACTION:
        return {
            ...state,
            unrelated: state.unrelated + 1
        };
    case UPDATE_STATE:
        return {
            ...state,
            ...action.state
        };
    }

    return state;
}

let root: Root | undefined;

/**
 * The number of renders committed since the indicator was rendered.
 */
let commits = 0;

/**
 * Counts a committed render of the profiled tree.
 *
 * @returns {void}
 */
function onRender() {
    commits++;
}

/**
 * Renders the indicator of a participant.
 *
 * @param {string} participantId - The participant.
 * @returns {Object}
 */
function renderIndicator(participantId: string) {
    const store = createStore(reducer);
    const container = document.createElement('div');

    commits = 0;
    root = createRoot(container);
    flushSync(() => root?.render(
        <Provider store = { store }>
            <Profiler
                id = 'pinned-indicator'
                onRender = { onRender }>
                <PinnedIndicator
                    iconSize = { 12 }
                    participantId = { participantId }
                    tooltipPosition = 'top' />
            </Profiler>
        </Provider>
    ));

    return {
        container,
        store
    };
}

afterEach(() => {
    root?.unmount();
    root = undefined;
});

describe('PinnedIndicator', () => {
    it('does not render again on an action which changes nothing for the participant', () => {
        for (const participantId of [ 'a', 'b' ]) {
            const { store } = renderIndicator(participantId);
            const commitsAfterMount = commits;

            for (let i = 0; i < 10; i++) {
                flushSync(() => {
                    store.dispatch({ type: UNRELATED_ACTION });
                });
            }

            expect(commits).toBe(commitsAfterMount);

            root?.unmount();
            root = undefined;
        }
    });

    it('does not render again when another participant is pinned to the stage', () => {
        for (const participantId of [ 'a', 'b' ]) {
            const { store } = renderIndicator(participantId);
            const commitsAfterMount = commits;

            flushSync(() => {
                store.dispatch({
                    type: UPDATE_STATE,
                    state: {
                        activeParticipants: [
                            ...INITIAL_STATE.activeParticipants,
                            {
                                participantId: 'c',
                                pinned: true
                            }
                        ]
                    }
                });
            });

            expect(commits).toBe(commitsAfterMount);

            root?.unmount();
            root = undefined;
        }
    });

    it('shows the pin only while the participant is pinned to the stage', () => {
        const { container, store } = renderIndicator('a');

        expect(container.querySelector('#pin-indicator-a')).not.toBeNull();

        flushSync(() => {
            store.dispatch({
                type: UPDATE_STATE,
                state: {
                    activeParticipants: [ {
                        participantId: 'a',
                        pinned: false
                    } ]
                }
            });
        });

        expect(container.querySelector('#pin-indicator-a')).toBeNull();
    });

    it('follows the pinned participant without the stage filmstrip', () => {
        const { container, store } = renderIndicator('b');

        flushSync(() => {
            store.dispatch({
                type: UPDATE_STATE,
                state: { stageFilmstrip: false }
            });
        });

        expect(container.querySelector('#pin-indicator-b')).toBeNull();

        flushSync(() => {
            store.dispatch({
                type: UPDATE_STATE,
                state: {
                    participants: {
                        b: {
                            id: 'b',
                            pinned: true
                        }
                    }
                }
            });
        });

        expect(container.querySelector('#pin-indicator-b')).not.toBeNull();
    });
});
