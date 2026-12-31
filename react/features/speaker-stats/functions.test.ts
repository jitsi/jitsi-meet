import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { PARTICIPANT_ROLE } from '../base/participants/constants';
import { FaceLandmarks } from '../face-landmarks/types';

import { THRESHOLD_FIXED_AXIS } from './constants';
import {
    filterBySearchCriteria,
    getCurrentDuration,
    getFaceLandmarksEnd,
    getFaceLandmarksStart,
    getPendingReorder,
    getSearchCriteria,
    getSortedSpeakerStatsIds,
    getSpeakerStats,
    getSpeakerStatsOrder,
    getTimelineBoundaries,
    isSpeakerStatsDisabled,
    isSpeakerStatsSearchDisabled,
    resetHiddenStats
} from './functions';
import { ISpeaker, ISpeakerStats } from './reducer';

const mocks = vi.hoisted(() => ({
    getConferenceTimestamp: vi.fn(),
    getParticipantById: vi.fn()
}));

vi.mock('../base/conference/functions', () => ({
    getConferenceTimestamp: mocks.getConferenceTimestamp
}));
vi.mock('../base/participants/functions', () => ({
    getParticipantById: mocks.getParticipantById
}));

interface IMockSpeakerOptions {
    displayName?: string;
    hasLeft?: boolean;
    hidden?: boolean;
    id: string;
    isLocalStats?: boolean;
    isModerator?: boolean;
}

/**
 * Creates a mock speaker object matching the properties inspected by speaker-stats helpers.
 * `_hasLeft` and `_isLocalStats` mirror private fields of lib-jitsi-meet's `SpeakerStats`.
 *
 * @param {IMockSpeakerOptions} options - Speaker configuration.
 * @returns {ISpeaker}
 */
function createSpeaker(options: IMockSpeakerOptions): ISpeaker & { _hasLeft: boolean; _isLocalStats: boolean; } {
    const {
        displayName = '',
        hasLeft = false,
        hidden = false,
        id,
        isLocalStats = false,
        isModerator = false
    } = options;

    return {
        _hasLeft: hasLeft,
        _isLocalStats: isLocalStats,
        addFaceLandmarks: vi.fn(),
        displayName,
        getDisplayName: () => displayName,
        getFaceLandmarks: () => [],
        getTotalDominantSpeakerTime: () => 0,
        getUserId: () => id,
        hasLeft: () => hasLeft,
        hidden,
        isDominantSpeaker: () => false,
        isLocalStats: () => isLocalStats,
        isModerator,
        markAsHasLeft: () => true,
        setDisplayName: vi.fn(),
        setDominantSpeaker: vi.fn(),
        setFaceLandmarks: vi.fn()
    };
}

interface IStateOverrides {
    criteria?: string | null;
    disableSearch?: boolean;
    disabled?: boolean;
    offsetLeft?: number;
    offsetRight?: number;
    order?: Array<string>;
    pendingReorder?: boolean;
    stats?: ISpeakerStats;
    timelineBoundary?: number | null;
}

/**
 * Builds a minimal Redux state for testing speaker-stats functions.
 *
 * @param {IStateOverrides} overrides - Optional state overrides.
 * @returns {IReduxState}
 */
function makeState(overrides: IStateOverrides = {}): IReduxState {
    return {
        'features/base/config': {
            speakerStats: {
                disableSearch: overrides.disableSearch,
                disabled: overrides.disabled,
                order: overrides.order
            }
        },
        'features/speaker-stats': {
            criteria: overrides.criteria ?? null,
            offsetLeft: overrides.offsetLeft ?? 0,
            offsetRight: overrides.offsetRight ?? 0,
            pendingReorder: overrides.pendingReorder ?? false,
            stats: overrides.stats ?? {},
            timelineBoundary: overrides.timelineBoundary ?? null
        }
    } as unknown as IReduxState;
}

describe('Speaker Stats Functions Unit Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.getConferenceTimestamp.mockReturnValue(undefined);
        mocks.getParticipantById.mockReturnValue(undefined);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('config and state selectors', () => {
        it('reads config flags and default order', () => {
            const state = makeState({ disableSearch: true, disabled: true });

            expect(isSpeakerStatsSearchDisabled(state)).toBe(true);
            expect(isSpeakerStatsDisabled(state)).toBe(true);
            expect(getSpeakerStatsOrder(state)).toEqual([ 'role', 'name', 'hasLeft' ]);
        });

        it('reads custom order and speaker-stats slice fields', () => {
            const stats = { p1: createSpeaker({ id: 'p1', displayName: 'Alice' }) };
            const state = makeState({
                criteria: 'ali',
                order: [ 'name' ],
                pendingReorder: true,
                stats
            });

            expect(getSpeakerStatsOrder(state)).toEqual([ 'name' ]);
            expect(getSpeakerStats(state)).toBe(stats);
            expect(getSearchCriteria(state)).toBe('ali');
            expect(getPendingReorder(state)).toBe(true);
        });
    });

    describe('getSortedSpeakerStatsIds', () => {
        it('sorts active moderators first, then active participants by name, then left participants', () => {
            mocks.getParticipantById.mockImplementation((_state, id: string) => {
                if (id === 'mod-z') {
                    return { id, role: PARTICIPANT_ROLE.MODERATOR };
                }

                return { id, role: PARTICIPANT_ROLE.PARTICIPANT };
            });

            const stats: ISpeakerStats = {
                'part-b': createSpeaker({ id: 'part-b', displayName: 'Bob', hasLeft: false }),
                'part-a': createSpeaker({ id: 'part-a', displayName: 'Alice', hasLeft: false }),
                'left-mod': createSpeaker({ id: 'left-mod', displayName: 'Aaron', hasLeft: true, isModerator: true }),
                'mod-z': createSpeaker({ id: 'mod-z', displayName: 'Zack', hasLeft: false })
            };

            const sorted = getSortedSpeakerStatsIds(makeState(), stats);

            expect(sorted).toEqual([ 'mod-z', 'part-a', 'part-b', 'left-mod' ]);
        });

        it('respects custom order without hasLeft and preserves last known role for left participants', () => {
            mocks.getParticipantById.mockReturnValue(undefined);

            const stats: ISpeakerStats = {
                'active-part': createSpeaker({ id: 'active-part', displayName: 'Alice', hasLeft: false, isModerator: false }),
                'left-mod': createSpeaker({ id: 'left-mod', displayName: 'Zack', hasLeft: true, isModerator: true })
            };

            const sorted = getSortedSpeakerStatsIds(makeState({ order: [ 'role', 'name' ] }), stats);

            expect(sorted).toEqual([ 'left-mod', 'active-part' ]);
        });
    });

    describe('filterBySearchCriteria and resetHiddenStats', () => {
        it('filters speakers case-insensitively without mutating original stats or entries lacking _isLocalStats', () => {
            const p1 = createSpeaker({ id: 'p1', displayName: 'Alice' });
            const p2 = createSpeaker({ id: 'p2', displayName: 'Bob' });
            const { _isLocalStats: _, ...withoutLocalStats } = createSpeaker({ id: 'p3', displayName: 'Charlie', hidden: false });
            const stats: ISpeakerStats = { p1, p2, p3: withoutLocalStats };

            const filtered = filterBySearchCriteria(makeState({ criteria: 'ALI' }), stats);

            expect(filtered.p1.hidden).toBe(false);
            expect(filtered.p2.hidden).toBe(true);
            expect(filtered.p3.hidden).toBe(false);
            expect(p2.hidden).toBe(false);
        });

        it.each([
            [ 'jose', [ 'José Álvarez', 'Jose' ] ],
            [ 'José', [ 'José Álvarez', 'Jose' ] ],
            [ 'ÁLV', [ 'José Álvarez' ] ],
            [ 'anna ', [ 'Anna' ] ],
            [ ' anna', [ 'Anna' ] ],
            [ '   ', [ 'José Álvarez', 'Jose', 'Anna' ] ],
            [ 'maria', [] ]
        ])('ignores accents and surrounding spaces when searching for "%s"', (criteria, expected) => {
            const stats: ISpeakerStats = {
                p1: createSpeaker({ id: 'p1', displayName: 'José Álvarez' }),
                p2: createSpeaker({ id: 'p2', displayName: 'Jose' }),
                p3: createSpeaker({ id: 'p3', displayName: 'Anna' })
            };

            const filtered = filterBySearchCriteria(makeState({ criteria }), stats);
            const visible = Object.values(filtered).filter(speaker => !speaker.hidden);

            expect(visible.map(speaker => speaker.getDisplayName())).toEqual(expected);
        });

        it('leaves the hidden flag of every speaker untouched when criteria is null', () => {
            const stats: ISpeakerStats = {
                p1: createSpeaker({ id: 'p1', displayName: 'Alice', hidden: true }),
                p2: createSpeaker({ id: 'p2', displayName: 'Bob', hidden: false })
            };

            const filtered = filterBySearchCriteria(makeState({ criteria: null, stats }));

            expect(filtered.p1.hidden).toBe(true);
            expect(filtered.p2.hidden).toBe(false);
        });

        it('resets hidden flag on all speakers without mutating original stats', () => {
            const p1 = createSpeaker({ id: 'p1', displayName: 'Alice', hidden: true });
            const p2 = createSpeaker({ id: 'p2', displayName: 'Bob', hidden: false });
            const stats: ISpeakerStats = { p1, p2 };

            const reset = resetHiddenStats(makeState({ stats }));

            expect(reset.p1.hidden).toBe(false);
            expect(reset.p2.hidden).toBe(false);
            expect(p1.hidden).toBe(true);
        });
    });

    describe('timeline and face landmarks helpers', () => {
        it('computes getCurrentDuration from conference start timestamp', () => {
            vi.spyOn(Date, 'now').mockReturnValue(50_000);
            mocks.getConferenceTimestamp.mockReturnValue(20_000);

            expect(getCurrentDuration(makeState())).toBe(30_000);

            mocks.getConferenceTimestamp.mockReturnValue(undefined);
            expect(getCurrentDuration(makeState())).toBeNull();
        });

        it('computes getTimelineBoundaries within and beyond THRESHOLD_FIXED_AXIS', () => {
            vi.spyOn(Date, 'now').mockReturnValue(15_000);
            mocks.getConferenceTimestamp.mockReturnValue(10_000);

            expect(getTimelineBoundaries(makeState({
                offsetLeft: 100,
                offsetRight: 200
            }))).toEqual({
                left: 100,
                right: 5200
            });

            expect(getTimelineBoundaries(makeState({
                offsetLeft: 100,
                offsetRight: 200,
                timelineBoundary: THRESHOLD_FIXED_AXIS
            }))).toEqual({
                left: 100,
                right: THRESHOLD_FIXED_AXIS + 200
            });

            const boundary = THRESHOLD_FIXED_AXIS + 4000;

            expect(getTimelineBoundaries(makeState({
                offsetLeft: 100,
                offsetRight: 200,
                timelineBoundary: boundary
            }))).toEqual({
                left: 4100,
                right: boundary + 200
            });
        });

        it('computes face landmarks start and end relative to conference start', () => {
            const landmarks: FaceLandmarks = {
                duration: 2500,
                faceExpression: 'happy',
                timestamp: 15_000
            };

            expect(getFaceLandmarksStart(landmarks, 10_000)).toBe(5000);
            expect(getFaceLandmarksEnd(landmarks, 10_000)).toBe(7500);
        });
    });
});
