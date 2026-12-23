// @vitest-environment happy-dom

import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider, useSelector } from 'react-redux';
import { AnyAction, combineReducers, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ReducerRegistry from '../base/redux/ReducerRegistry';
import '../keyboard-shortcuts/reducer';

import { SET_TOOLBAR_BUTTONS } from './actionTypes';
import { useKeyboardShortcuts } from './hooks.web';
import './reducer';

// hooks.web.ts imports every toolbar button, which needs lib-jitsi-meet, i18next and the legacy UI to load.
vi.hoisted(() => {
    (globalThis as any).config = {};
    (globalThis as any).interfaceConfig = {};
});
vi.mock('../base/lib-jitsi-meet/_', () => {
    const stub: any = new Proxy(() => stub, {
        get: (_, key) => {
            if (key === Symbol.toPrimitive) {
                return () => '';
            }

            return typeof key === 'symbol' || key === 'then' ? undefined : stub;
        }
    });

    return { default: stub };
});
vi.mock('../base/i18n/i18next', () => ({ default: {} }));
vi.mock('../base/i18n/functions', () => ({ translate: (Component: unknown) => Component }));
vi.mock('../../../modules/UI/UI', () => ({ default: {} }));
vi.mock('../../../modules/UI/videolayout/VideoLayout', () => ({ default: {} }));

// The state read by the hook, other than the toolbar buttons.
vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: vi.fn(),
    hasRaisedHand: () => false
}));
vi.mock('../chat/functions', () => ({ isChatDisabled: () => false }));
vi.mock('../gifs/function.any', () => ({ isGifEnabled: () => false }));
vi.mock('../participants-pane/functions', () => ({
    getParticipantsPaneOpen: () => false,
    isParticipantsPaneEnabled: () => true
}));
vi.mock('../reactions/functions.any', () => ({ shouldDisplayReactionsButtons: () => false }));
vi.mock('../screen-share/functions', () => ({ isScreenVideoShared: () => false }));
vi.mock('../speaker-stats/functions', () => ({ isSpeakerStatsDisabled: () => false }));
vi.mock('../video-layout/functions.web', () => ({ shouldDisplayTileView: () => false }));
vi.mock('./functions.web', () => ({
    isButtonEnabled: (name: string, buttons: string[]) => buttons.includes(name),
    isDesktopShareButtonDisabled: () => false
}));

describe('useKeyboardShortcuts', () => {
    let root: Root;
    let store: any;

    /**
     * Uses the hook like the toolbox in the meeting, or, when it has buttons, like the one of the pre-meeting screen,
     * which gets them in a new array on every render.
     *
     * @param {Object} props - The props.
     * @returns {null}
     */
    function Toolbox({ buttons }: { buttons?: string[]; }) {
        useSelector((state: any) => state.unrelated);
        useKeyboardShortcuts((buttons && [ ...buttons ]) as string[]);

        return null;
    }

    const render = (buttons?: string[]) => flushSync(() => root.render(
        <Provider store = { store }>
            <Toolbox buttons = { buttons } />
        </Provider>));
    const setToolbarButtons = (toolbarButtons: string[]) => flushSync(() => store.dispatch({
        toolbarButtons,
        type: SET_TOOLBAR_BUTTONS
    }));
    const getShortcuts = () => store.getState()['features/keyboard-shortcuts'].shortcuts;

    beforeEach(() => {
        store = createStore(combineReducers<any, AnyAction>({
            'features/chat': (state = { isOpen: false }) => state,
            'features/keyboard-shortcuts': ReducerRegistry._elements['features/keyboard-shortcuts'],
            'features/toolbox': ReducerRegistry._elements['features/toolbox'],
            'unrelated': (state = 0, action) => action.type === 'UNRELATED' ? state + 1 : state
        }));
        root = createRoot(document.createElement('div'));
    });

    afterEach(() => root.unmount());

    it('follows the toolbar buttons when they change', () => {
        setToolbarButtons([ 'chat', 'desktop' ]);
        render();
        expect([ ...getShortcuts().keys() ]).toEqual([ 'C', 'D' ]);

        setToolbarButtons([ 'microphone' ]);
        expect([ ...getShortcuts().keys() ]).toEqual([]);

        setToolbarButtons([ 'chat', 'tileview' ]);
        expect([ ...getShortcuts().keys() ]).toEqual([ 'C', 'W' ]);
    });

    it('does not register the shortcuts again when the same buttons come in a new array', () => {
        render([ 'chat', 'raisehand' ]);
        const shortcuts = getShortcuts();

        expect([ ...shortcuts.keys() ]).toEqual([ 'C', 'R' ]);

        flushSync(() => store.dispatch({ type: 'UNRELATED' }));
        expect(getShortcuts()).toBe(shortcuts);
    });
});
