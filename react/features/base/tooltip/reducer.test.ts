import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../../app/types';
import ReducerRegistry from '../redux/ReducerRegistry';

import { HIDE_TOOLTIP, SHOW_TOOLTIP } from './actionTypes';
import './reducer';

type ITooltipState = IReduxState['features/base/tooltip'];

describe('Tooltip Reducer Unit Tests', () => {
    const reducer: Reducer<ITooltipState> = ReducerRegistry._elements['features/base/tooltip'];

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({
            content: '',
            previousContent: '',
            visible: false
        });
    });

    it('ignores unknown actions', () => {
        const initial: ITooltipState = Object.freeze({
            content: 'Mute',
            previousContent: 'Camera',
            visible: true
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('shows a tooltip and shifts previous content on SHOW_TOOLTIP', () => {
        const initial: ITooltipState = Object.freeze({
            content: 'Mute',
            previousContent: '',
            visible: true
        });

        expect(reducer(initial, {
            content: 'Camera',
            type: SHOW_TOOLTIP
        })).toStrictEqual({
            content: 'Camera',
            previousContent: 'Mute',
            visible: true
        });
    });

    it('hides the tooltip and clears both content fields when HIDE_TOOLTIP matches current content', () => {
        const initial: ITooltipState = Object.freeze({
            content: 'Mute',
            previousContent: 'Camera',
            visible: true
        });

        expect(reducer(initial, {
            content: 'Mute',
            type: HIDE_TOOLTIP
        })).toStrictEqual({
            content: '',
            previousContent: '',
            visible: false
        });
    });

    it('keeps the tooltip state unchanged when HIDE_TOOLTIP content does not match', () => {
        const initial: ITooltipState = Object.freeze({
            content: 'Camera',
            previousContent: 'Mute',
            visible: true
        });

        expect(reducer(initial, {
            content: 'Mute',
            type: HIDE_TOOLTIP
        })).toBe(initial);
    });
});
