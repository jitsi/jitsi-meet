import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { PARTICIPANT_ROLE } from '../base/participants/constants';
import { getParticipantById } from '../base/participants/functions';
import { IParticipant } from '../base/participants/types';

import {
    getPendingReorder,
    getSearchCriteria,
    getSortedSpeakerStatsIds,
    getSpeakerStats,
    getSpeakerStatsOrder,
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

const createSpeaker = (id: string, name: string, left = false, isModerator = false): ISpeaker => ({
    addFaceLandmarks: vi.fn(),
    displayName: name,
    getDisplayName: () => name,
    getFaceLandmarks: () => [],
    getTotalDominantSpeakerTime: () => 0,
    getUserId: () => id,
    hasLeft: () => left,
    isDominantSpeaker: () => false,
    isLocalStats: () => false,
    isModerator,
    markAsHasLeft: () => left,
    setDisplayName: vi.fn(),
    setDominantSpeaker: vi.fn(),
    setFaceLandmarks: vi.fn()
});

describe('Speaker Stats Functions Unit Tests', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.mocked(getParticipantById).mockReturnValue(undefined);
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
                mod: createSpeaker('mod', 'Zara', false, true),
                partA: createSpeaker('partA', 'Alice', false),
                partB: createSpeaker('partB', 'Bob', false)
            };

            expect(getSortedSpeakerStatsIds(createState(), stats)).toEqual([
                'mod',
                'partA',
                'partB',
                'leftUser'
            ]);
        });
    });
});
