// @vitest-environment jsdom

import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useLiveStreamingButton, useRecordingButton } from './hooks.web';

interface ITestState {
    'features/base/config': {
        liveStreaming?: {
            enabled?: boolean;
        };
    };
    'features/toolbox': {
        toolbarButtons: string[];
    };
    recordButtonVisible: boolean;
    unrelated: number;
}

// Like the real one, it returns a new object on every call.
vi.mock('./functions', () => ({
    getRecordButtonProps: (state: ITestState) => ({
        disabled: false,
        tooltip: 'dialog.startRecording',
        visible: state.recordButtonVisible
    }),
    isLiveStreamingButtonVisible: ({ liveStreamingEnabled }: { liveStreamingEnabled: boolean; }) => liveStreamingEnabled
}));
vi.mock('./components/LiveStream/web/LiveStreamButton', () => ({ default: 'LiveStreamButton' }));
vi.mock('./components/Recording/web/RecordButton', () => ({ default: 'RecordButton' }));
vi.mock('../base/jwt/functions', () => ({ isJwtFeatureEnabled: () => true }));
vi.mock('../breakout-rooms/functions', () => ({ isInBreakoutRoom: () => false }));

/**
 * An action no toolbox button depends on, such as the many the conference dispatches while nothing changes for the
 * toolbox.
 */
const UNRELATED_ACTION = 'UNRELATED_ACTION';

const UPDATE_STATE = 'UPDATE_STATE';

const INITIAL_STATE: ITestState = {
    'features/base/config': {
        liveStreaming: {
            enabled: true
        }
    },
    'features/toolbox': {
        toolbarButtons: [ 'recording' ]
    },
    recordButtonVisible: true,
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
 * Renders a component which calls the given hook, and counts its renders.
 *
 * @param {Function} useHook - The hook.
 * @returns {Object}
 */
function renderHook(useHook: () => unknown) {
    const store = createStore(reducer);
    const result: { renders: number; value: unknown; } = {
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

    root = createRoot(document.createElement('div'));
    flushSync(() => root?.render(<Provider store = { store }><Probe /></Provider>));

    return {
        result,
        store
    };
}

afterEach(() => {
    root?.unmount();
    root = undefined;
});

describe('useRecordingButton', () => {
    it('does not render again on an action which changes nothing for the button', () => {
        const { result, store } = renderHook(useRecordingButton);

        expect(result.value).toMatchObject({ key: 'recording' });

        const { renders } = result;

        for (let i = 0; i < 10; i++) {
            flushSync(() => {
                store.dispatch({ type: UNRELATED_ACTION });
            });
        }

        expect(result.renders).toBe(renders);
    });

    it('still hides the button when it is no longer visible', () => {
        const { result, store } = renderHook(useRecordingButton);

        flushSync(() => {
            store.dispatch({
                type: UPDATE_STATE,
                state: { recordButtonVisible: false }
            });
        });

        expect(result.value).toBeUndefined();
    });
});

describe('useLiveStreamingButton', () => {
    it('does not render again on an action which changes nothing for the button', () => {
        const { result, store } = renderHook(useLiveStreamingButton);

        expect(result.value).toMatchObject({ key: 'livestreaming' });

        const { renders } = result;

        for (let i = 0; i < 10; i++) {
            flushSync(() => {
                store.dispatch({ type: UNRELATED_ACTION });
            });
        }

        expect(result.renders).toBe(renders);
    });

    it('still hides the button when live streaming is disabled', () => {
        const { result, store } = renderHook(useLiveStreamingButton);

        flushSync(() => {
            store.dispatch({
                type: UPDATE_STATE,
                state: { 'features/base/config': { liveStreaming: { enabled: false } } }
            });
        });

        expect(result.value).toBeUndefined();
    });
});
