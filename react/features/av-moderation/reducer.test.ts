import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import {
    CONFERENCE_JOINED,
    CONFERENCE_LEFT,
    CONFERENCE_WILL_JOIN,
    CONFERENCE_WILL_LEAVE
} from '../base/conference/actionTypes';
import { PARTICIPANT_LEFT, PARTICIPANT_UPDATED } from '../base/participants/actionTypes';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    DISABLE_MODERATION,
    ENABLE_MODERATION,
    LOCAL_PARTICIPANT_APPROVED,
    PARTICIPANT_APPROVED
} from './actionTypes';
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

    describe('conference switch', () => {
        const previousConference = {};
        const nextConference = {};

        // Everything the previous conference could have left behind, for all three media types.
        const createPreviousConferenceState = () => createState({
            audioUnmuteApproved: true,
            audioWhitelist: Object.freeze({ p1: true, p2: false }),
            desktopUnmuteApproved: true,
            desktopWhitelist: Object.freeze({ p1: true, p2: false }),
            videoUnmuteApproved: true,
            videoWhitelist: Object.freeze({ p1: true, p2: false })
        });

        const resetState = {
            audioModerationEnabled: false,
            audioWhitelist: {},
            desktopModerationEnabled: false,
            desktopWhitelist: {},
            videoModerationEnabled: false,
            videoWhitelist: {}
        };

        // The order moveToRoom dispatches when going to or from a breakout room.
        const switchConference = (state: IAVModerationState) => [
            { conference: previousConference, type: CONFERENCE_WILL_LEAVE },
            { conference: previousConference, type: CONFERENCE_LEFT },
            { conference: nextConference, type: CONFERENCE_WILL_JOIN },
            { conference: nextConference, type: CONFERENCE_JOINED }
        ].reduce(reducer, state);

        it('resets the previous conference\'s state on CONFERENCE_WILL_JOIN', () => {
            expect(reducer(createPreviousConferenceState(), {
                conference: nextConference,
                type: CONFERENCE_WILL_JOIN
            })).toStrictEqual(resetState);
        });

        // A leave that times out never emits MUC_LEFT, so CONFERENCE_LEFT can be missing, e.g. on a native hangup
        // followed by joining another meeting.
        it('resets the previous conference\'s state when CONFERENCE_LEFT is not dispatched', () => {
            expect([
                { conference: previousConference, type: CONFERENCE_WILL_LEAVE },
                { conference: nextConference, type: CONFERENCE_WILL_JOIN },
                { conference: nextConference, type: CONFERENCE_JOINED }
            ].reduce(reducer, createPreviousConferenceState())).toStrictEqual(resetState);
        });

        it.each(Object.values(MEDIA_TYPE))('applies only the new conference\'s %s moderation and whitelist', mediaType => {
            const state = [
                { actor: {}, mediaType, type: ENABLE_MODERATION },
                { id: 'p3', mediaType, type: PARTICIPANT_APPROVED }
            ].reduce(reducer, switchConference(createPreviousConferenceState()));

            expect(state).toStrictEqual({
                ...resetState,
                [`${mediaType}ModerationEnabled`]: true,
                [MEDIA_TYPE_TO_WHITELIST_STORE_KEY[mediaType]]: { p3: true }
            });
        });

        it.each(Object.values(MEDIA_TYPE))('applies only the new conference\'s %s local approval', mediaType => {
            const state = [
                { actor: {}, mediaType, type: ENABLE_MODERATION },
                { mediaType, type: LOCAL_PARTICIPANT_APPROVED }
            ].reduce(reducer, switchConference(createPreviousConferenceState()));

            expect(state).toStrictEqual({
                ...resetState,
                [`${mediaType}ModerationEnabled`]: true,
                [`${mediaType}UnmuteApproved`]: true
            });
        });
    });
});
