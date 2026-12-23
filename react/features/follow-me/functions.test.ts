import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import { MAX_ACTIVE_PARTICIPANTS } from '../filmstrip/constants';

import {
    isFollowMeActive,
    isFollowMeRecorderActive,
    parseMaxStageParticipants,
    parsePinnedStageParticipants
} from './functions';

/**
 * Builds a minimal Redux state for testing follow-me functions.
 *
 * @param {string} moderator - Follow-me moderator ID.
 * @param {boolean} recorder - Whether follow-me is active for recorder.
 * @returns {IReduxState}
 */
function makeState(moderator?: string, recorder?: boolean): IReduxState {
    return {
        'features/follow-me': {
            moderator,
            recorder
        }
    } as unknown as IReduxState;
}

describe('Follow Me Functions Unit Tests', () => {
    describe('isFollowMeActive', () => {
        it('returns false when moderator is unset', () => {
            expect(isFollowMeActive(makeState(undefined, false))).toBe(false);
        });

        it('returns true when moderator is set', () => {
            expect(isFollowMeActive(makeState('mod-1', false))).toBe(true);
        });
    });

    describe('isFollowMeRecorderActive', () => {
        it('returns false when recorder flag is unset or false', () => {
            expect(isFollowMeRecorderActive(makeState('mod-1', false))).toBe(false);
            expect(isFollowMeRecorderActive(makeState('mod-1', undefined))).toBe(false);
        });

        it('returns true when recorder flag is true', () => {
            expect(isFollowMeRecorderActive(makeState('mod-1', true))).toBe(true);
        });
    });

    describe('parseMaxStageParticipants', () => {
        it('returns undefined for wrong types', () => {
            expect(parseMaxStageParticipants(null)).toBeUndefined();
            expect(parseMaxStageParticipants(undefined)).toBeUndefined();
            expect(parseMaxStageParticipants({})).toBeUndefined();
        });

        it('parses valid numeric strings and integers within bounds', () => {
            expect(parseMaxStageParticipants(1)).toBe(1);
            expect(parseMaxStageParticipants('3')).toBe(3);
            expect(parseMaxStageParticipants(MAX_ACTIVE_PARTICIPANTS)).toBe(MAX_ACTIVE_PARTICIPANTS);
        });

        it('returns undefined for non-integers and out-of-range values', () => {
            expect(parseMaxStageParticipants(2.5)).toBeUndefined();
            expect(parseMaxStageParticipants('abc')).toBeUndefined();
            expect(parseMaxStageParticipants(NaN)).toBeUndefined();
            expect(parseMaxStageParticipants(0)).toBeUndefined();
            expect(parseMaxStageParticipants(MAX_ACTIVE_PARTICIPANTS + 1)).toBeUndefined();
        });
    });

    describe('parsePinnedStageParticipants', () => {
        it('returns undefined for non-string or malformed JSON values', () => {
            expect(parsePinnedStageParticipants(undefined)).toBeUndefined();
            expect(parsePinnedStageParticipants(null)).toBeUndefined();
            expect(parsePinnedStageParticipants([])).toBeUndefined();
            expect(parsePinnedStageParticipants('{bad-json')).toBeUndefined();
        });

        it('returns undefined for valid JSON that is not a valid participant array', () => {
            expect(parsePinnedStageParticipants('null')).toBeUndefined();
            expect(parsePinnedStageParticipants('{}')).toBeUndefined();
            expect(parsePinnedStageParticipants('123')).toBeUndefined();
            expect(parsePinnedStageParticipants(JSON.stringify([ null ]))).toBeUndefined();
            expect(parsePinnedStageParticipants(JSON.stringify([ {} ]))).toBeUndefined();
            expect(parsePinnedStageParticipants(JSON.stringify([ { participantId: '' } ]))).toBeUndefined();
        });

        it('parses valid pinnedStageParticipants arrays', () => {
            const payload = [
                { participantId: 'p1', pinned: true },
                { participantId: 'p2', pinned: true }
            ];

            expect(parsePinnedStageParticipants(JSON.stringify(payload))).toEqual(payload);
            expect(parsePinnedStageParticipants('[]')).toEqual([]);
        });
    });
});
