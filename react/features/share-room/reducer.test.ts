import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { TOGGLE_SHARE_DIALOG } from './actionTypes';
import './reducer';

type IShareRoomState = IReduxState['features/share-room'];

describe('Share Room Reducer Unit Tests', () => {
    const reducer: Reducer<IShareRoomState> = ReducerRegistry._elements['features/share-room'];

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toStrictEqual({ shareDialogVisible: false });
        expect(reducer(Object.freeze(initial), { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('handles TOGGLE_SHARE_DIALOG for true and false', () => {
        const opened = reducer(Object.freeze({ shareDialogVisible: false }), {
            type: TOGGLE_SHARE_DIALOG,
            visible: true
        });

        expect(opened).toStrictEqual({ shareDialogVisible: true });

        const closed = reducer(Object.freeze(opened), {
            type: TOGGLE_SHARE_DIALOG,
            visible: false
        });

        expect(closed).toStrictEqual({ shareDialogVisible: false });
    });

    it('keeps the value when it is already set', () => {
        const closed = Object.freeze({ shareDialogVisible: false });
        const opened = Object.freeze({ shareDialogVisible: true });

        expect(reducer(closed, { type: TOGGLE_SHARE_DIALOG, visible: false })).toStrictEqual(closed);
        expect(reducer(opened, { type: TOGGLE_SHARE_DIALOG, visible: true })).toStrictEqual(opened);
    });
});
