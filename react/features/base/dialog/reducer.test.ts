import type { ComponentType } from 'react';
import { describe, expect, it } from 'vitest';

import ReducerRegistry from '../redux/ReducerRegistry';

import {
    HIDE_DIALOG,
    HIDE_SHEET,
    OPEN_DIALOG,
    OPEN_SHEET
} from './actionTypes';
import './reducer';
// eslint-disable-next-line no-duplicate-imports
import type { IDialogState } from './reducer';

const reducer = ReducerRegistry._elements['features/base/dialog'];

const DialogA = (() => null) as unknown as ComponentType;
const DialogB = (() => null) as unknown as ComponentType;
const SheetA = (() => null) as unknown as ComponentType;

describe('base/dialog reducer', () => {
    it('returns initial empty state for unknown action', () => {
        expect(reducer(undefined, { type: 'UNKNOWN' })).toEqual({});
    });

    it('handles OPEN_DIALOG and HIDE_DIALOG with matching, omitted, or non-matching component', () => {
        const opened = reducer(
            Object.freeze({ sheet: SheetA }) as IDialogState,
            {
                type: OPEN_DIALOG,
                component: DialogA,
                componentProps: { title: 'Hello' }
            }
        );

        expect(opened).toEqual({
            component: DialogA,
            componentProps: { title: 'Hello' },
            sheet: SheetA
        });

        // Hiding a different component leaves the open dialog untouched.
        const frozenOpened = Object.freeze(opened);

        expect(reducer(frozenOpened, { type: HIDE_DIALOG, component: DialogB })).toBe(frozenOpened);

        // Hiding the matching component clears dialog fields while preserving sheet.
        expect(reducer(frozenOpened, { type: HIDE_DIALOG, component: DialogA })).toEqual({
            component: undefined,
            componentProps: undefined,
            sheet: SheetA
        });

        // Hiding with undefined component clears any open dialog.
        expect(reducer(frozenOpened, { type: HIDE_DIALOG })).toEqual({
            component: undefined,
            componentProps: undefined,
            sheet: SheetA
        });
    });

    it('handles OPEN_SHEET and HIDE_SHEET without clearing open dialog', () => {
        const state = Object.freeze({
            component: DialogA,
            componentProps: { id: 1 }
        }) as IDialogState;

        const opened = reducer(state, {
            type: OPEN_SHEET,
            component: SheetA,
            componentProps: { option: 'x' }
        });

        expect(opened).toEqual({
            component: DialogA,
            componentProps: { id: 1 },
            sheet: SheetA,
            sheetProps: { option: 'x' }
        });

        expect(reducer(Object.freeze(opened), { type: HIDE_SHEET })).toEqual({
            component: DialogA,
            componentProps: { id: 1 },
            sheet: undefined,
            sheetProps: undefined
        });
    });
});
