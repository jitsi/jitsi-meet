// @vitest-environment jsdom

import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../../app/types';
import ReducerRegistry from '../redux/ReducerRegistry';

import {
    CLIENT_RESIZED,
    SAFE_AREA_INSETS_CHANGED,
    SET_ASPECT_RATIO,
    SET_CONTEXT_MENU_OPEN,
    SET_NARROW_LAYOUT,
    SET_REDUCED_UI
} from './actionTypes';
import { ASPECT_RATIO_NARROW, ASPECT_RATIO_WIDE } from './constants';
import './reducer';

type IResponsiveUIState = IReduxState['features/base/responsive-ui'];

describe('Responsive UI Reducer Unit Tests', () => {
    const reducer: Reducer<IResponsiveUIState> = ReducerRegistry._elements['features/base/responsive-ui'];

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({
            aspectRatio: ASPECT_RATIO_NARROW,
            clientHeight: window.innerHeight,
            clientWidth: window.innerWidth,
            contextMenuOpened: false,
            isNarrowLayout: false,
            reducedUI: false,
            videoSpaceWidth: window.innerWidth
        });
    });

    it('ignores unknown actions', () => {
        const initial: IResponsiveUIState = Object.freeze({
            aspectRatio: ASPECT_RATIO_WIDE,
            clientHeight: 720,
            clientWidth: 1280,
            contextMenuOpened: true,
            isNarrowLayout: false,
            reducedUI: false,
            videoSpaceWidth: 1000
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('updates dimensions on CLIENT_RESIZED while preserving other fields', () => {
        const initial: IResponsiveUIState = Object.freeze({
            aspectRatio: ASPECT_RATIO_WIDE,
            clientHeight: 720,
            clientWidth: 1280,
            contextMenuOpened: true,
            isNarrowLayout: true,
            reducedUI: true,
            videoSpaceWidth: 1000
        });

        expect(reducer(initial, {
            clientHeight: 900,
            clientWidth: 1600,
            type: CLIENT_RESIZED,
            videoSpaceWidth: 1400
        })).toStrictEqual({
            ...initial,
            clientHeight: 900,
            clientWidth: 1600,
            videoSpaceWidth: 1400
        });
    });

    it('updates safeAreaInsets on SAFE_AREA_INSETS_CHANGED while preserving other fields', () => {
        const insets = {
            bottom: 20,
            left: 10,
            right: 10,
            top: 40
        };
        const initial: IResponsiveUIState = Object.freeze({
            aspectRatio: ASPECT_RATIO_NARROW,
            clientHeight: 800,
            clientWidth: 400,
            contextMenuOpened: false,
            isNarrowLayout: true,
            reducedUI: false,
            videoSpaceWidth: 400
        });

        expect(reducer(initial, {
            insets,
            type: SAFE_AREA_INSETS_CHANGED
        })).toStrictEqual({
            ...initial,
            safeAreaInsets: insets
        });
    });

    it('updates aspectRatio, reducedUI, contextMenuOpened, and isNarrowLayout', () => {
        const initial: IResponsiveUIState = Object.freeze({
            aspectRatio: ASPECT_RATIO_NARROW,
            clientHeight: 720,
            clientWidth: 1280,
            contextMenuOpened: false,
            isNarrowLayout: false,
            reducedUI: false,
            videoSpaceWidth: 1280
        });

        expect(reducer(initial, {
            aspectRatio: ASPECT_RATIO_WIDE,
            type: SET_ASPECT_RATIO
        })).toStrictEqual({
            ...initial,
            aspectRatio: ASPECT_RATIO_WIDE
        });

        expect(reducer(initial, {
            reducedUI: true,
            type: SET_REDUCED_UI
        })).toStrictEqual({
            ...initial,
            reducedUI: true
        });

        expect(reducer(initial, {
            isOpen: true,
            type: SET_CONTEXT_MENU_OPEN
        })).toStrictEqual({
            ...initial,
            contextMenuOpened: true
        });

        expect(reducer(initial, {
            isNarrow: true,
            type: SET_NARROW_LAYOUT
        })).toStrictEqual({
            ...initial,
            isNarrowLayout: true
        });
    });

    it('resets reducedUI, contextMenuOpened, isNarrowLayout and aspectRatio', () => {
        const initial: IResponsiveUIState = Object.freeze({
            aspectRatio: ASPECT_RATIO_WIDE,
            clientHeight: 720,
            clientWidth: 1280,
            contextMenuOpened: true,
            isNarrowLayout: true,
            reducedUI: true,
            videoSpaceWidth: 1280
        });

        expect(reducer(initial, {
            aspectRatio: ASPECT_RATIO_NARROW,
            type: SET_ASPECT_RATIO
        })).toStrictEqual({
            ...initial,
            aspectRatio: ASPECT_RATIO_NARROW
        });

        expect(reducer(initial, {
            reducedUI: false,
            type: SET_REDUCED_UI
        })).toStrictEqual({
            ...initial,
            reducedUI: false
        });

        expect(reducer(initial, {
            isOpen: false,
            type: SET_CONTEXT_MENU_OPEN
        })).toStrictEqual({
            ...initial,
            contextMenuOpened: false
        });

        expect(reducer(initial, {
            isNarrow: false,
            type: SET_NARROW_LAYOUT
        })).toStrictEqual({
            ...initial,
            isNarrowLayout: false
        });
    });

    it('replaces the previous safeAreaInsets on SAFE_AREA_INSETS_CHANGED', () => {
        const initial: IResponsiveUIState = Object.freeze({
            aspectRatio: ASPECT_RATIO_NARROW,
            clientHeight: 800,
            clientWidth: 400,
            contextMenuOpened: false,
            isNarrowLayout: false,
            reducedUI: false,
            safeAreaInsets: Object.freeze({
                bottom: 34,
                left: 0,
                right: 0,
                top: 47
            }),
            videoSpaceWidth: 400
        });
        const insets = {
            bottom: 21,
            left: 47,
            right: 47,
            top: 0
        };

        expect(reducer(initial, {
            insets,
            type: SAFE_AREA_INSETS_CHANGED
        })).toStrictEqual({
            ...initial,
            safeAreaInsets: insets
        });
    });
});
