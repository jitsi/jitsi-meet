import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    CLEAR_TOOLBOX_TIMEOUT,
    FULL_SCREEN_CHANGED,
    SET_BUTTONS_WITH_NOTIFY_CLICK,
    SET_HANGUP_MENU_VISIBLE,
    SET_MAIN_TOOLBAR_BUTTONS_THRESHOLDS,
    SET_OVERFLOW_DRAWER,
    SET_OVERFLOW_MENU_VISIBLE,
    SET_PARTICIPANT_MENU_BUTTONS_WITH_NOTIFY_CLICK,
    SET_TOOLBAR_BUTTONS,
    SET_TOOLBAR_HOVERED,
    SET_TOOLBOX_ENABLED,
    SET_TOOLBOX_PINNED,
    SET_TOOLBOX_SHIFT_UP,
    SET_TOOLBOX_TIMEOUT,
    SET_TOOLBOX_VISIBLE,
    TOGGLE_TOOLBOX_VISIBLE
} from './actionTypes';
import './reducer';
import { NOTIFY_CLICK_MODE } from './types';

type IToolboxState = IReduxState['features/toolbox'];

describe('Toolbox Reducer Unit Tests', () => {
    const reducer: Reducer<IToolboxState> = ReducerRegistry._elements['features/toolbox'];
    const baseState = reducer(undefined, { type: 'UNKNOWN_ACTION' });

    const createState = (changes: Partial<IToolboxState> = {}): IToolboxState => Object.freeze({
        ...baseState,
        ...changes,
        toolbarButtons: Object.freeze([ ...(changes.toolbarButtons ?? baseState.toolbarButtons) ]) as string[]
    });

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state for unknown action', () => {
        const state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(state.enabled).toBe(true);
        expect(state.visible).toBe(false);
        expect(state.hovered).toBe(false);
        expect(state.pinned).toBe(false);
        expect(state.timeoutID).toBeNull();
        expect(state.toolbarButtons).toEqual([]);
    });

    describe('CLEAR_TOOLBOX_TIMEOUT & SET_TOOLBOX_TIMEOUT', () => {
        it('sets and clears timeoutID', () => {
            const withTimeout = reducer(createState(), { timeoutID: 42, type: SET_TOOLBOX_TIMEOUT });

            expect(withTimeout.timeoutID).toBe(42);

            const cleared = reducer(createState(withTimeout), { type: CLEAR_TOOLBOX_TIMEOUT });

            expect(cleared.timeoutID).toBeUndefined();
        });
    });

    describe('FULL_SCREEN_CHANGED', () => {
        it('updates fullScreen', () => {
            const state = reducer(createState(), { fullScreen: true, type: FULL_SCREEN_CHANGED });

            expect(state.fullScreen).toBe(true);
        });
    });

    describe('SET_HANGUP_MENU_VISIBLE', () => {
        it('updates hangupMenuVisible', () => {
            const state = reducer(createState(), { type: SET_HANGUP_MENU_VISIBLE, visible: true });

            expect(state.hangupMenuVisible).toBe(true);
        });
    });

    describe('SET_OVERFLOW_DRAWER', () => {
        it('updates overflowDrawer', () => {
            const state = reducer(createState(), { displayAsDrawer: true, type: SET_OVERFLOW_DRAWER });

            expect(state.overflowDrawer).toBe(true);
        });
    });

    describe('SET_OVERFLOW_MENU_VISIBLE', () => {
        it('updates overflowMenuVisible', () => {
            const state = reducer(createState(), { type: SET_OVERFLOW_MENU_VISIBLE, visible: true });

            expect(state.overflowMenuVisible).toBe(true);
        });
    });

    describe('SET_TOOLBAR_BUTTONS', () => {
        it('updates toolbarButtons', () => {
            const buttons = [ 'microphone', 'camera', 'hangup' ];
            const state = reducer(createState(), { toolbarButtons: buttons, type: SET_TOOLBAR_BUTTONS });

            expect(state.toolbarButtons).toEqual(buttons);
        });
    });

    describe('SET_BUTTONS_WITH_NOTIFY_CLICK', () => {
        it('updates buttonsWithNotifyClick', () => {
            const map = new Map<string, NOTIFY_CLICK_MODE>([ [ 'hangup', NOTIFY_CLICK_MODE.PREVENT_AND_NOTIFY ] ]);
            const state = reducer(createState(), {
                buttonsWithNotifyClick: map,
                type: SET_BUTTONS_WITH_NOTIFY_CLICK
            });

            expect(state.buttonsWithNotifyClick).toBe(map);
        });
    });

    describe('SET_PARTICIPANT_MENU_BUTTONS_WITH_NOTIFY_CLICK', () => {
        it('updates participantMenuButtonsWithNotifyClick', () => {
            const map = new Map<string, NOTIFY_CLICK_MODE>([ [ 'kick', NOTIFY_CLICK_MODE.ONLY_NOTIFY ] ]);
            const state = reducer(createState(), {
                participantMenuButtonsWithNotifyClick: map,
                type: SET_PARTICIPANT_MENU_BUTTONS_WITH_NOTIFY_CLICK
            });

            expect(state.participantMenuButtonsWithNotifyClick).toBe(map);
        });
    });

    describe('SET_MAIN_TOOLBAR_BUTTONS_THRESHOLDS', () => {
        it('updates mainToolbarButtonsThresholds', () => {
            const thresholds = [ { order: [ 'microphone', 'camera' ], width: 500 } ];
            const state = reducer(createState(), {
                mainToolbarButtonsThresholds: thresholds,
                type: SET_MAIN_TOOLBAR_BUTTONS_THRESHOLDS
            });

            expect(state.mainToolbarButtonsThresholds).toBe(thresholds);
        });
    });

    describe('SET_TOOLBAR_HOVERED', () => {
        it('updates hovered', () => {
            const state = reducer(createState(), { hovered: true, type: SET_TOOLBAR_HOVERED });

            expect(state.hovered).toBe(true);
        });
    });

    describe('SET_TOOLBOX_PINNED', () => {
        it('updates pinned', () => {
            const state = reducer(createState(), { pinned: true, type: SET_TOOLBOX_PINNED });

            expect(state.pinned).toBe(true);
        });
    });

    describe('SET_TOOLBOX_ENABLED', () => {
        it('updates enabled', () => {
            const state = reducer(createState(), { enabled: false, type: SET_TOOLBOX_ENABLED });

            expect(state.enabled).toBe(false);
        });
    });

    describe('SET_TOOLBOX_SHIFT_UP', () => {
        it('updates shiftUp', () => {
            const state = reducer(createState(), { shiftUp: true, type: SET_TOOLBOX_SHIFT_UP });

            expect(state.shiftUp).toBe(true);
        });
    });

    describe('SET_TOOLBOX_VISIBLE & TOGGLE_TOOLBOX_VISIBLE', () => {
        it('sets visible explicitly, returns same state when unchanged, and toggles visible', () => {
            const initial = createState({ visible: false });

            expect(reducer(initial, { type: SET_TOOLBOX_VISIBLE, visible: false })).toBe(initial);

            const shown = reducer(initial, { type: SET_TOOLBOX_VISIBLE, visible: true });

            expect(shown.visible).toBe(true);

            const toggledOff = reducer(createState(shown), { type: TOGGLE_TOOLBOX_VISIBLE });

            expect(toggledOff.visible).toBe(false);
        });
    });
});
