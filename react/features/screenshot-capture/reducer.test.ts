import { Reducer } from 'redux';
import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { SET_SCREENSHOT_CAPTURE } from './actionTypes';
import './reducer';

vi.mock('../base/redux/PersistenceRegistry', () => ({
    default: {
        register: vi.fn()
    }
}));

type IScreenshotCaptureState = IReduxState['features/screenshot-capture'];

describe('Screenshot Capture Reducer Unit Tests', () => {
    const reducer: Reducer<IScreenshotCaptureState> = ReducerRegistry._elements['features/screenshot-capture'];

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toStrictEqual({ capturesEnabled: false });
        expect(reducer(Object.freeze(initial), { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('handles SET_SCREENSHOT_CAPTURE for true and false', () => {
        const enabled = reducer(Object.freeze({ capturesEnabled: false }), {
            type: SET_SCREENSHOT_CAPTURE,
            payload: true
        });

        expect(enabled).toStrictEqual({ capturesEnabled: true });

        const disabled = reducer(Object.freeze(enabled), {
            type: SET_SCREENSHOT_CAPTURE,
            payload: false
        });

        expect(disabled).toStrictEqual({ capturesEnabled: false });
    });
});
