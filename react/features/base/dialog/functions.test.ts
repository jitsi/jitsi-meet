import type { ComponentType } from 'react';
import { describe, expect, it, vi } from 'vitest';

const { mockGetColorScheme } = vi.hoisted(() => ({
    mockGetColorScheme: vi.fn(() => ({ backgroundColor: '#000' }))
}));

vi.mock('../color-scheme/ColorSchemeRegistry', () => ({
    default: {
        get: mockGetColorScheme
    }
}));

import type { IReduxState } from '../../app/types';

import { _abstractMapStateToProps, isAnyDialogOpen, isDialogOpen } from './functions';

const DialogA = (() => null) as unknown as ComponentType;
const DialogB = (() => null) as unknown as ComponentType;

const createState = (component?: ComponentType) => ({
    'features/base/dialog': { component }
}) as unknown as IReduxState;

describe('base/dialog functions', () => {
    it('isAnyDialogOpen returns true when a dialog component is set and false otherwise', () => {
        expect(isAnyDialogOpen(createState())).toBe(false);
        expect(isAnyDialogOpen(createState(DialogA))).toBe(true);
        expect(isAnyDialogOpen(() => createState(DialogA))).toBe(true);
    });

    it('isDialogOpen returns true only for the matching dialog component', () => {
        const state = createState(DialogA);

        expect(isDialogOpen(state, DialogA)).toBe(true);
        expect(isDialogOpen(state, DialogB)).toBe(false);
        expect(isDialogOpen(() => createState(), DialogA)).toBe(false);
    });

    it('_abstractMapStateToProps retrieves Dialog styles from ColorSchemeRegistry', () => {
        const state = createState();

        expect(_abstractMapStateToProps(state)).toEqual({
            _dialogStyles: { backgroundColor: '#000' }
        });
        expect(mockGetColorScheme).toHaveBeenCalledWith(state, 'Dialog');
    });
});
