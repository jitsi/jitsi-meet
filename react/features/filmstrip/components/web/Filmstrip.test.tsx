// @vitest-environment jsdom

import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, combineReducers, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ReducerRegistry from '../../../base/redux/ReducerRegistry';
import '../../../keyboard-shortcuts/reducer';
import { SET_FILMSTRIP_VISIBLE } from '../../actionTypes';
import { FILMSTRIP_TYPE } from '../../constants';

import Filmstrip from './Filmstrip';

vi.mock('../../../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../../../base/environment/utils.web', () => ({
    isMobileBrowser: () => false,
    isTouchDevice: () => false,
    shouldEnableResize: () => false
}));
vi.mock('../../../base/i18n/functions', () => {
    return {
        translate: (Component: React.ComponentType<any>) => (props: any) => React.createElement(Component, {
            ...props,
            t: (key: string) => key
        })
    };
});
vi.mock('../../../base/icons/components/Icon', () => ({ default: () => null }));
vi.mock('../../../base/icons/svg', () => ({
    IconArrowDown: 'IconArrowDown',
    IconArrowUp: 'IconArrowUp'
}));
vi.mock('../../../base/responsive-ui/functions', () => ({ isNarrowScreenWithChatOpen: () => false }));
vi.mock('../../../base/settings/functions.any', () => ({ getHideSelfView: () => true }));
vi.mock('../../../keyboard-shortcuts/actions', async () => {
    const { REGISTER_KEYBOARD_SHORTCUT, UNREGISTER_KEYBOARD_SHORTCUT }
        = await import('../../../keyboard-shortcuts/actionTypes');

    return {
        registerShortcut: (shortcut: any) => {
            return {
                shortcut,
                type: REGISTER_KEYBOARD_SHORTCUT
            };
        },
        unregisterShortcut: (character: string) => {
            return {
                character,
                type: UNREGISTER_KEYBOARD_SHORTCUT
            };
        }
    };
});
vi.mock('../../../toolbox/actions.web', () => ({ showToolbox: vi.fn() }));
vi.mock('../../../toolbox/functions.web', () => ({ isToolboxVisible: () => true }));
vi.mock('../../../video-layout/functions.web', () => ({ getCurrentLayout: () => 'stage-filmstrip-view' }));
vi.mock('../../actions.web', async () => {
    const actionTypes = await import('../../actionTypes');

    return {
        setFilmstripVisible: (visible: boolean) => {
            return {
                type: actionTypes.SET_FILMSTRIP_VISIBLE,
                visible
            };
        }
    };
});
vi.mock('../../functions.any', () => ({ calculateFullyVisibleParticipantsCount: () => 0 }));
vi.mock('../../functions.web', () => ({
    getVerticalViewMaxWidth: () => 100,
    isFilmstripDisabled: () => false,
    isStageFilmstripTopPanel: () => false,
    shouldRemoteVideosBeVisible: () => true
}));
vi.mock('./Thumbnail', () => ({ default: () => null }));
vi.mock('./ThumbnailWrapper', () => ({ default: () => null }));

const filmstripState = {
    topPanelHeight: {},
    topPanelVisible: true,
    visible: true,
    width: {}
};

describe('Filmstrip', () => {
    let root: Root;
    let store: any;

    const render = (...types: string[]) => flushSync(() => root.render(
        <Provider store = { store }>
            {
                [ FILMSTRIP_TYPE.STAGE, FILMSTRIP_TYPE.SCREENSHARE, FILMSTRIP_TYPE.MAIN ].map(type =>
                    types.includes(type) && <Filmstrip
                        { ...{ _remoteParticipants: [] } as any }
                        filmstripType = { type }
                        key = { type } />)
            }
        </Provider>));
    const getShortcut = () => store.getState()['features/keyboard-shortcuts'].shortcuts.get('F');

    beforeEach(() => {
        store = createStore(combineReducers<any, AnyAction>({
            'features/base/config': (state = {}) => state,
            'features/base/participants': (state = {}) => state,
            'features/base/responsive-ui': (state = {}) => state,
            'features/chat': (state = {}) => state,
            'features/filmstrip': (state = filmstripState, action) =>
                action.type === SET_FILMSTRIP_VISIBLE ? {
                    ...state,
                    visible: action.visible
                } : state,
            'features/keyboard-shortcuts': ReducerRegistry._elements['features/keyboard-shortcuts'],
            'features/toolbox': (state = {}) => state
        }));
        root = createRoot(document.createElement('div'));
    });

    afterEach(() => root.unmount());

    it.each([ FILMSTRIP_TYPE.STAGE, FILMSTRIP_TYPE.SCREENSHARE ])(
        'keeps the toggle shortcut of the main filmstrip after the %s one is unmounted', type => {
            render(FILMSTRIP_TYPE.MAIN);
            render(FILMSTRIP_TYPE.MAIN, type);
            render(FILMSTRIP_TYPE.MAIN);

            expect(getShortcut()).toBeDefined();

            getShortcut().handler();
            expect(store.getState()['features/filmstrip'].visible).toBe(false);
        });

    it('removes the toggle shortcut with the main filmstrip', () => {
        render(FILMSTRIP_TYPE.MAIN);
        expect(getShortcut()).toBeDefined();

        render();
        expect(getShortcut()).toBeUndefined();
    });
});
