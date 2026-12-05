import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import { PARTICIPANT_LEFT, PARTICIPANT_UPDATED } from '../base/participants/actionTypes';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { DISABLE_MODERATION } from './actionTypes';
import { MEDIA_TYPE, MEDIA_TYPE_TO_WHITELIST_STORE_KEY, type MediaType } from './constants';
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

    describe('DISABLE_MODERATION', () => {
        const createApprovedState = () => createState({
            audioUnmuteApproved: true,
            audioWhitelist: Object.freeze({ p1: true }),
            desktopUnmuteApproved: true,
            desktopWhitelist: Object.freeze({ p2: true }),
            videoUnmuteApproved: true,
            videoWhitelist: Object.freeze({ p3: true })
        });

        it.each(Object.values(MEDIA_TYPE))('resets only the %s moderation state', mediaType => {
            const state = createApprovedState();

            expect(reducer(state, {
                mediaType,
                type: DISABLE_MODERATION
            })).toEqual({
                ...state,
                [`${mediaType}ModerationEnabled`]: false,
                [`${mediaType}UnmuteApproved`]: undefined,
                [MEDIA_TYPE_TO_WHITELIST_STORE_KEY[mediaType]]: {}
            });
        });

        it('returns the same state for an unknown media type', () => {
            const state = createApprovedState();

            expect(reducer(state, {
                mediaType: 'unknown' as unknown as MediaType,
                type: DISABLE_MODERATION
            })).toBe(state);
        });
    });
});
