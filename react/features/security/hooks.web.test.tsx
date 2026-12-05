// @vitest-environment jsdom

import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MEETING_PASSWORD_ENABLED } from '../base/flags/constants';

import { useSecurityDialogButton } from './hooks.web';

interface ITestState {
    'features/base/conference': {
        conference: {
            isLobbySupported: () => boolean;
        };
    };
    'features/base/config': {
        securityUi?: {
            hideLobbyButton?: boolean;
        };
    };
    flags: {
        [flag: string]: boolean;
    };
    unrelated: number;
}

vi.mock('../base/flags/functions', () => ({
    getFeatureFlag: (state: ITestState, flag: string, defaultValue: boolean) => state.flags[flag] ?? defaultValue
}));
vi.mock('../base/lib-jitsi-meet', () => ({}));
vi.mock('../base/participants/functions', () => ({ isLocalParticipantModerator: () => true }));
vi.mock('./components/security-dialog/web/SecurityDialogButton', () => ({ default: 'SecurityDialogButton' }));

/**
 * An action no toolbox button depends on, such as the many the conference dispatches while nothing changes for the
 * toolbox.
 */
const UNRELATED_ACTION = 'UNRELATED_ACTION';

const UPDATE_STATE = 'UPDATE_STATE';

/**
 * The state of a meeting where the config has no securityUi, which is the default.
 */
const INITIAL_STATE: ITestState = {
    'features/base/conference': {
        conference: {
            isLobbySupported: () => true
        }
    },
    'features/base/config': {},
    flags: {},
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
 * Renders a component which calls the hook, and counts its renders.
 *
 * @returns {Object}
 */
function renderSecurityDialogButtonHook() {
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
        result.value = useSecurityDialogButton();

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

describe('useSecurityDialogButton', () => {
    it('does not render again on an action which changes nothing for the button', () => {
        const { result, store } = renderSecurityDialogButtonHook();

        expect(result.value).toMatchObject({ key: 'security' });

        const { renders } = result;

        for (let i = 0; i < 10; i++) {
            flushSync(() => {
                store.dispatch({ type: UNRELATED_ACTION });
            });
        }

        expect(result.renders).toBe(renders);
    });

    it('still hides the button when the lobby button is hidden and there is no meeting password', () => {
        const { result, store } = renderSecurityDialogButtonHook();

        flushSync(() => {
            store.dispatch({
                type: UPDATE_STATE,
                state: { flags: { [MEETING_PASSWORD_ENABLED]: false } }
            });
        });

        // The lobby alone still shows the button.
        expect(result.value).toMatchObject({ key: 'security' });

        flushSync(() => {
            store.dispatch({
                type: UPDATE_STATE,
                state: { 'features/base/config': { securityUi: { hideLobbyButton: true } } }
            });
        });

        expect(result.value).toBeUndefined();
    });
});
