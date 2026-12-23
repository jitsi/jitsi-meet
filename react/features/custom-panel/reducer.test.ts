// @vitest-environment jsdom

import { jitsiLocalStorage } from '@jitsi/js-utils';
import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import { CONFERENCE_LEFT } from '../base/conference/actionTypes';
import PersistenceRegistry from '../base/redux/PersistenceRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    CUSTOM_PANEL_CLOSE,
    CUSTOM_PANEL_OPEN,
    SET_CUSTOM_PANEL_ADVISOR_AVAILABLE,
    SET_CUSTOM_PANEL_IS_RESIZING,
    SET_CUSTOM_PANEL_WIDTH,
    SET_USER_CUSTOM_PANEL_WIDTH
} from './actionTypes';
import { DEFAULT_CUSTOM_PANEL_WIDTH } from './constants';
import './reducer';

type ICustomPanelState = IReduxState['features/custom-panel'];

describe('Custom panel Reducer Unit Tests', () => {
    const reducer: Reducer<ICustomPanelState> = ReducerRegistry._elements['features/custom-panel'];

    it('persists only the width', () => {
        const width = {
            current: 480,
            userSet: 480
        };

        expect(PersistenceRegistry._getFilteredState({
            'features/custom-panel': {
                isAdvisorAvailable: true,
                isOpen: true,
                isResizing: true,
                width
            }
        })).toStrictEqual({
            'features/custom-panel': { width }
        });
    });

    it('restores the width and the defaults of the other fields on rehydration', () => {
        const width = {
            current: 480,
            userSet: 480
        };

        jitsiLocalStorage.setItem('features/custom-panel', JSON.stringify({ width }));

        expect(PersistenceRegistry.getPersistedState()['features/custom-panel']).toStrictEqual({
            isAdvisorAvailable: false,
            isOpen: false,
            isResizing: false,
            width
        });
    });

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({
            isAdvisorAvailable: false,
            isOpen: false,
            isResizing: false,
            width: {
                current: DEFAULT_CUSTOM_PANEL_WIDTH,
                userSet: null
            }
        });
    });

    it('ignores unknown actions', () => {
        const initial: ICustomPanelState = Object.freeze({
            isAdvisorAvailable: true,
            isOpen: true,
            isResizing: false,
            width: Object.freeze({
                current: 400,
                userSet: 420
            })
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('clears isAdvisorAvailable on CONFERENCE_LEFT while preserving other fields', () => {
        const width = Object.freeze({
            current: 400,
            userSet: 420
        });
        const initial: ICustomPanelState = Object.freeze({
            isAdvisorAvailable: true,
            isOpen: true,
            isResizing: true,
            width
        });

        const result = reducer(initial, { type: CONFERENCE_LEFT });

        expect(result).toStrictEqual({
            isAdvisorAvailable: false,
            isOpen: true,
            isResizing: true,
            width
        });
        expect(result.width).toBe(width);
    });

    it('opens and closes the panel while preserving other fields', () => {
        const width = Object.freeze({
            current: 400,
            userSet: 420
        });
        const closed: ICustomPanelState = Object.freeze({
            isAdvisorAvailable: true,
            isOpen: false,
            isResizing: true,
            width
        });

        const opened = reducer(closed, { type: CUSTOM_PANEL_OPEN });

        expect(opened).toStrictEqual({
            isAdvisorAvailable: true,
            isOpen: true,
            isResizing: true,
            width
        });
        expect(opened.width).toBe(width);

        expect(reducer(opened, { type: CUSTOM_PANEL_CLOSE })).toStrictEqual({
            isAdvisorAvailable: true,
            isOpen: false,
            isResizing: true,
            width
        });
    });

    it('keeps isOpen unchanged when dispatching open on open or close on closed', () => {
        const opened: ICustomPanelState = Object.freeze({
            isAdvisorAvailable: false,
            isOpen: true,
            isResizing: false,
            width: Object.freeze({
                current: DEFAULT_CUSTOM_PANEL_WIDTH,
                userSet: null
            })
        });
        const closed: ICustomPanelState = Object.freeze({
            isAdvisorAvailable: false,
            isOpen: false,
            isResizing: false,
            width: Object.freeze({
                current: DEFAULT_CUSTOM_PANEL_WIDTH,
                userSet: null
            })
        });

        expect(reducer(opened, { type: CUSTOM_PANEL_OPEN })).toStrictEqual(opened);
        expect(reducer(closed, { type: CUSTOM_PANEL_CLOSE })).toStrictEqual(closed);
    });

    it.each([ true, false ])('sets isAdvisorAvailable to %s while preserving other fields', available => {
        const initial: ICustomPanelState = Object.freeze({
            isAdvisorAvailable: !available,
            isOpen: true,
            isResizing: true,
            width: Object.freeze({
                current: 400,
                userSet: 420
            })
        });

        expect(reducer(initial, {
            available,
            type: SET_CUSTOM_PANEL_ADVISOR_AVAILABLE
        })).toStrictEqual({
            ...initial,
            isAdvisorAvailable: available
        });
    });

    it('updates width.current on SET_CUSTOM_PANEL_WIDTH while preserving width.userSet and other fields', () => {
        const initial: ICustomPanelState = Object.freeze({
            isAdvisorAvailable: true,
            isOpen: true,
            isResizing: true,
            width: Object.freeze({
                current: 360,
                userSet: 420
            })
        });

        expect(reducer(initial, {
            type: SET_CUSTOM_PANEL_WIDTH,
            width: 500
        })).toStrictEqual({
            isAdvisorAvailable: true,
            isOpen: true,
            isResizing: true,
            width: {
                current: 500,
                userSet: 420
            }
        });
    });

    it('updates both width.current and width.userSet on SET_USER_CUSTOM_PANEL_WIDTH', () => {
        const initial: ICustomPanelState = Object.freeze({
            isAdvisorAvailable: true,
            isOpen: true,
            isResizing: true,
            width: Object.freeze({
                current: 360,
                userSet: null
            })
        });

        expect(reducer(initial, {
            type: SET_USER_CUSTOM_PANEL_WIDTH,
            width: 480
        })).toStrictEqual({
            isAdvisorAvailable: true,
            isOpen: true,
            isResizing: true,
            width: {
                current: 480,
                userSet: 480
            }
        });
    });

    it.each([ true, false ])('sets isResizing to %s while preserving other fields', resizing => {
        const initial: ICustomPanelState = Object.freeze({
            isAdvisorAvailable: true,
            isOpen: true,
            isResizing: !resizing,
            width: Object.freeze({
                current: 400,
                userSet: 420
            })
        });

        expect(reducer(initial, {
            resizing,
            type: SET_CUSTOM_PANEL_IS_RESIZING
        })).toStrictEqual({
            ...initial,
            isResizing: resizing
        });
    });
});
