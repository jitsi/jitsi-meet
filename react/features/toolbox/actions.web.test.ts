// @vitest-environment happy-dom

import { AnyAction } from 'redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState, IStore } from '../app/types';
import { setPopoverTrigger } from '../base/popover/functions.web';

import { SET_TOOLBOX_TIMEOUT, SET_TOOLBOX_VISIBLE } from './actionTypes';
import { hideToolbox } from './actions.web';

const mocks = vi.hoisted(() => {
    return {
        isKeyboardNavigation: vi.fn()
    };
});

vi.mock('../analytics/AnalyticsEvents', () => ({}));
vi.mock('../analytics/functions', () => ({}));
vi.mock('../base/config/actions', () => ({}));
vi.mock('../base/low-bandwidth-mode/actions', () => ({}));
vi.mock('../base/media/actions', () => ({}));
vi.mock('../base/util/keyboardNavigation.web', () => ({ isKeyboardNavigation: mocks.isKeyboardNavigation }));
vi.mock('../base/environment/utils', () => ({ isMobileBrowser: () => false }));
vi.mock('../video-layout/functions.any', () => ({ isLayoutTileView: () => false }));
vi.mock('./functions.web', () => ({ getToolbarTimeout: () => 4000 }));

type Thunk = (dispatch: IStore['dispatch'], getState: IStore['getState']) => void;

/**
 * Runs the thunk against a mock store and returns the plain actions it dispatched.
 *
 * @param {Object} toolbox - The features/toolbox state.
 * @returns {Array<Object>}
 */
function run(toolbox: object) {
    const actions: AnyAction[] = [];
    const state = {
        'features/base/config': {},
        'features/chat': { isOpen: false },
        'features/invite': { calleeInfoVisible: false },
        'features/toolbox': { hovered: false, pinned: false, ...toolbox }
    };
    const getState = () => state as unknown as IReduxState;
    const dispatch: IStore['dispatch'] = ((action: AnyAction | Thunk) => {
        if (typeof action === 'function') {
            action(dispatch, getState);
        } else {
            actions.push(action);
        }
    }) as IStore['dispatch'];

    dispatch(hideToolbox());

    return actions.map(a => a.type);
}

describe('hideToolbox', () => {
    beforeEach(() => {
        document.body.innerHTML = '<div class="new-toolbox"><button id="mic"></button></div><button id="out"></button>';
        mocks.isKeyboardNavigation.mockReturnValue(true);
    });

    it('hides when nothing keeps it visible', () => {
        expect(run({})).toContain(SET_TOOLBOX_VISIBLE);
    });

    it('stays visible while pinned, even when not hovered', () => {
        const types = run({ pinned: true });

        expect(types).toContain(SET_TOOLBOX_TIMEOUT);
        expect(types).not.toContain(SET_TOOLBOX_VISIBLE);
    });

    it('stays visible with keyboard focus in the toolbar', () => {
        document.getElementById('mic')?.focus();

        expect(run({})).not.toContain(SET_TOOLBOX_VISIBLE);
    });

    it('stays visible with keyboard focus in a portaled popover whose trigger is in the toolbar', () => {
        const portal = document.createElement('div');

        portal.innerHTML = '<button id="device"></button>';
        document.body.appendChild(portal);
        setPopoverTrigger(portal, document.getElementById('mic'));
        document.getElementById('device')?.focus();

        expect(run({})).not.toContain(SET_TOOLBOX_VISIBLE);
    });

    it('hides with keyboard focus in a portaled popover whose trigger is outside the toolbars', () => {
        const portal = document.createElement('div');

        portal.innerHTML = '<button id="device"></button>';
        document.body.appendChild(portal);
        setPopoverTrigger(portal, document.getElementById('out'));
        document.getElementById('device')?.focus();

        expect(run({})).toContain(SET_TOOLBOX_VISIBLE);
    });

    it('hides when the focus in the toolbar came from a pointer', () => {
        document.getElementById('mic')?.focus();
        mocks.isKeyboardNavigation.mockReturnValue(false);

        expect(run({})).toContain(SET_TOOLBOX_VISIBLE);
    });
});
