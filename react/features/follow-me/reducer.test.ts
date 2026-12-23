import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    SET_FOLLOW_ME,
    SET_FOLLOW_ME_MAX_STAGE_PARTICIPANTS,
    SET_FOLLOW_ME_MODERATOR,
    SET_FOLLOW_ME_RECORDER,
    SET_FOLLOW_ME_STATE
} from './actionTypes';
import './reducer';

type IFollowMeState = IReduxState['features/follow-me'];

describe('Follow Me Reducer Unit Tests', () => {
    const reducer: Reducer<IFollowMeState> = ReducerRegistry._elements['features/follow-me'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({});
        expect(reducer(Object.freeze(initial), { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('handles SET_FOLLOW_ME', () => {
        const initial: IFollowMeState = Object.freeze({});
        const enabled = reducer(initial, {
            type: SET_FOLLOW_ME,
            enabled: true
        });

        expect(enabled).toEqual({ followMeEnabled: true });

        const disabled = reducer(Object.freeze(enabled), {
            type: SET_FOLLOW_ME,
            enabled: false
        });

        expect(disabled).toEqual({ followMeEnabled: false });
    });

    it('handles SET_FOLLOW_ME_MODERATOR when setting and clearing moderator', () => {
        const active = reducer(Object.freeze({}), {
            type: SET_FOLLOW_ME_MODERATOR,
            forRecorder: true,
            id: 'mod-1'
        });

        expect(active).toEqual({
            moderator: 'mod-1',
            recorder: true
        });

        const withState: IFollowMeState = Object.freeze({
            ...active,
            maxStageParticipants: 3,
            state: { tileViewEnabled: 'true' }
        });
        const cleared = reducer(withState, {
            type: SET_FOLLOW_ME_MODERATOR,
            id: undefined
        });

        expect(cleared).toEqual({
            maxStageParticipants: undefined,
            moderator: undefined,
            recorder: undefined,
            state: undefined
        });
        expect(cleared.maxStageParticipants).toBeUndefined();
    });

    it('handles SET_FOLLOW_ME_MAX_STAGE_PARTICIPANTS', () => {
        const state = reducer(Object.freeze({}), {
            type: SET_FOLLOW_ME_MAX_STAGE_PARTICIPANTS,
            maxStageParticipants: 4
        });

        expect(state).toEqual({
            maxStageParticipants: 4
        });
    });

    it('handles SET_FOLLOW_ME_RECORDER', () => {
        const enabled = reducer(Object.freeze({}), {
            type: SET_FOLLOW_ME_RECORDER,
            enabled: true
        });

        expect(enabled).toEqual({
            followMeEnabled: true,
            followMeRecorderEnabled: true
        });

        const disabled = reducer(Object.freeze(enabled), {
            type: SET_FOLLOW_ME_RECORDER,
            enabled: false
        });

        expect(disabled).toEqual({
            followMeEnabled: false,
            followMeRecorderEnabled: false
        });
    });

    it('handles SET_FOLLOW_ME_STATE', () => {
        const followMeState = { filmstripVisible: 'false' };
        const state = reducer(Object.freeze({}), {
            type: SET_FOLLOW_ME_STATE,
            state: followMeState
        });

        expect(state).toEqual({
            state: followMeState
        });
    });
});
