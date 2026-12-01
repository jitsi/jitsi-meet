import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import { PARTICIPANT_LEFT, PARTICIPANT_UPDATED } from '../base/participants/actionTypes';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import './reducer';

type IAVModerationState = IReduxState['features/av-moderation'];

const createState = (changes: Partial<IAVModerationState> = {}): IAVModerationState => Object.freeze({
    audioModerationEnabled: true,
    audioWhitelist: {},
    desktopModerationEnabled: true,
    desktopWhitelist: {},
    videoModerationEnabled: true,
    videoWhitelist: {},
    ...changes
});

describe('AV Moderation Reducer Unit Tests', () => {
    const reducer: Reducer<IAVModerationState> = ReducerRegistry._elements['features/av-moderation'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns the same state for unknown action', () => {
        const state = createState();

        expect(reducer(state, { type: 'UNKNOWN_ACTION' })).toBe(state);
    });

    it('returns the same state when a participant is updated', () => {
        const state = createState();

        expect(reducer(state, {
            participant: {
                id: 'p1',
                name: 'Alice'
            },
            type: PARTICIPANT_UPDATED
        })).toBe(state);
    });

    it('returns the same state when a participant leaves', () => {
        const state = createState();

        expect(reducer(state, {
            participant: { id: 'p1' },
            type: PARTICIPANT_LEFT
        })).toBe(state);
    });
});
