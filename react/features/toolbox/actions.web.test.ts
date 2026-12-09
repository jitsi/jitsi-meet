// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest';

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

/**
 * Runs the thunk against a mock store and returns the plain actions it dispatched.
 *
 * @param {Object} toolbox - The features/toolbox state.
 * @returns {Array<Object>}
 */
function run(toolbox: object) {
    const actions: any[] = [];
    const state = {
        'features/base/config': {},
        'features/chat': { isOpen: false },
        'features/invite': { calleeInfoVisible: false },
        'features/toolbox': { hovered: false, pinned: false, ...toolbox }
    };
    const getState = () => state;
    const dispatch = (action: any): any =>
        typeof action === 'function' ? action(dispatch, getState) : actions.push(action);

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

    it('hides when the focus in the toolbar came from a pointer', () => {
        document.getElementById('mic')?.focus();
        mocks.isKeyboardNavigation.mockReturnValue(false);

        expect(run({})).toContain(SET_TOOLBOX_VISIBLE);
    });
});
