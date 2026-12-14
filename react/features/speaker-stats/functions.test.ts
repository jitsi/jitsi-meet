import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { getConferenceTimestamp } from '../base/conference/functions';
import { PARTICIPANT_ROLE } from '../base/participants/constants';
import { getParticipantById } from '../base/participants/functions';
import { IParticipant } from '../base/participants/types';

import { THRESHOLD_FIXED_AXIS } from './constants';
import {
    getPendingReorder,
    getSearchCriteria,
    getSortedSpeakerStatsIds,
    getSpeakerStats,
    getSpeakerStatsOrder,
    getTimelineBoundaries,
    isSpeakerStatsDisabled,
    isSpeakerStatsSearchDisabled
} from './functions';
import { ISpeaker, ISpeakerStats } from './reducer';

vi.mock('../base/conference/functions', () => ({
    getConferenceTimestamp: vi.fn(() => 0)
}));
vi.mock('../base/participants/functions', () => ({
    getParticipantById: vi.fn()
}));

const defaultConfig: Partial<IReduxState['features/base/config']> = {};
const defaultSpeakerStats: Partial<IReduxState['features/speaker-stats']> = {
    criteria: null,
    pendingReorder: true,
    stats: {}
};

const createState = (overrides: {
    'features/base/config'?: Partial<IReduxState['features/base/config']>;
    'features/speaker-stats'?: Partial<IReduxState['features/speaker-stats']>;
} = {}): IReduxState => ({
    'features/base/config': {
        ...defaultConfig,
        ...overrides['features/base/config']
    },
    'features/speaker-stats': {
        ...defaultSpeakerStats,
        ...overrides['features/speaker-stats']
    }
}) as unknown as IReduxState;

const createSpeaker = (id: string, name: string, left = false) => ({
    _hasLeft: left,
    addFaceLandmarks: vi.fn(),
    displayName: name,
    getDisplayName: () => name,
    getFaceLandmarks: () => [],
    getTotalDominantSpeakerTime: () => 0,
    getUserId: () => id,
    hasLeft: () => left,
    isDominantSpeaker: () => false,
    isLocalStats: () => false,
    markAsHasLeft: vi.fn(),
    setDisplayName: vi.fn(),
    setDominantSpeaker: vi.fn(),
    setFaceLandmarks: vi.fn()
}) as ISpeaker;

describe('Speaker Stats Functions Unit Tests', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.mocked(getParticipantById).mockReturnValue(undefined);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('config and state selectors', () => {
        it('reads speakerStats config flags and state fields', () => {
            const stats: ISpeakerStats = { p1: createSpeaker('p1', 'Alice') };
            const state = createState({
                'features/base/config': {
                    speakerStats: {
                        disableSearch: true,
                        disabled: true,
                        order: [ 'name' ]
                    }
                },
                'features/speaker-stats': {
                    criteria: 'ali',
                    pendingReorder: false,
                    stats
                }
            });

            expect(isSpeakerStatsSearchDisabled(state)).toBe(true);
            expect(isSpeakerStatsDisabled(state)).toBe(true);
            expect(getSpeakerStatsOrder(state)).toEqual([ 'name' ]);
            expect(getSpeakerStats(state)).toBe(stats);
            expect(getSearchCriteria(state)).toBe('ali');
            expect(getPendingReorder(state)).toBe(false);
        });

        it('returns default order when speakerStats.order is not configured', () => {
            expect(getSpeakerStatsOrder(createState())).toEqual([ 'role', 'name', 'hasLeft' ]);
        });
    });

    describe('getSortedSpeakerStatsIds', () => {
        it('sorts active participants before those who left, moderators first, then by display name', () => {
            vi.mocked(getParticipantById).mockImplementation((_state, id) => {
                if (id === 'mod') {
                    return { id: 'mod', name: 'Zara', role: PARTICIPANT_ROLE.MODERATOR } as IParticipant;
                }

                return { id, name: id, role: PARTICIPANT_ROLE.PARTICIPANT } as IParticipant;
            });

            const stats: ISpeakerStats = {
                leftUser: createSpeaker('leftUser', 'Aaron', true),
                mod: createSpeaker('mod', 'Zara', false),
                partA: createSpeaker('partA', 'Alice', false),
                partB: createSpeaker('partB', 'Bob', false)
            };

            expect(getSortedSpeakerStatsIds(createState(), stats)).toEqual([
                'mod',
                'partA',
                'partB',
                'leftUser'
            ]);
            expect(getParticipantById).toHaveBeenCalledWith(expect.anything(), 'mod');
            expect(getParticipantById).not.toHaveBeenCalledWith(expect.anything(), 'leftUser');
        });

        it('respects custom order without moving participants who left to the end', () => {
            const stats: ISpeakerStats = {
                leftUser: createSpeaker('leftUser', 'Aaron', true),
                mod: createSpeaker('mod', 'Zara', false),
                partA: createSpeaker('partA', 'Alice', false)
            };

            expect(getSortedSpeakerStatsIds(createState({
                'features/base/config': { speakerStats: { order: [ 'name' ] } }
            }), stats)).toEqual([
                'leftUser',
                'partA',
                'mod'
            ]);
        });
    });

    describe('getTimelineBoundaries', () => {
        it('computes left and right boundaries using timelineBoundary and THRESHOLD_FIXED_AXIS', () => {
            const boundary = THRESHOLD_FIXED_AXIS + 5000;
            const state = createState({
                'features/speaker-stats': {
                    offsetLeft: 100,
                    offsetRight: 200,
                    timelineBoundary: boundary
                }
            });

            expect(getTimelineBoundaries(state)).toEqual({
                left: 5100,
                right: boundary + 200
            });
        });

        it('falls back to getCurrentDuration when timelineBoundary is null', () => {
            vi.mocked(getConferenceTimestamp).mockReturnValue(1000);
            vi.spyOn(Date, 'now').mockReturnValue(6000);

            const state = createState({
                'features/speaker-stats': {
                    offsetLeft: 10,
                    offsetRight: 20,
                    timelineBoundary: null
                }
            });

            expect(getTimelineBoundaries(state)).toEqual({
                left: 10,
                right: 5020
            });
        });
    });
});
