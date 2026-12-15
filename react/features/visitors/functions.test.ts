import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { MEET_FEATURES } from '../base/jwt/constants';

import {
    getDisplayName,
    getPromotionRequests,
    getVisitorsCount,
    getVisitorsInQueueCount,
    getVisitorsList,
    getVisitorsShortText,
    iAmVisitor,
    isVisitorsListEnabled,
    isVisitorsListSubscribed,
    isVisitorsLive,
    isVisitorsSupported,
    shouldDisplayCurrentVisitorsList,
    showVisitorsQueue
} from './functions';
import { IPromotionRequest, IVisitorListParticipant } from './types';

const mocks = vi.hoisted(() => ({
    isJwtFeatureEnabled: vi.fn()
}));

vi.mock('../base/jwt/functions', () => ({
    isJwtFeatureEnabled: mocks.isJwtFeatureEnabled
}));

interface IStateOverrides {
    count?: number;
    defaultRemoteDisplayName?: string;
    hideVisitorCountForVisitors?: boolean;
    iAmVisitor?: boolean;
    inQueue?: boolean;
    inQueueCount?: number;
    omitVisitorsConfig?: boolean;
    promotionRequests?: IPromotionRequest[];
    queueService?: string;
    supported?: boolean;
    visitors?: IVisitorListParticipant[];
    visitorsListSubscribed?: boolean;
    visitorsLive?: boolean;
}

/**
 * Builds a minimal Redux state for testing visitors functions.
 *
 * @param {IStateOverrides} overrides - Optional state overrides.
 * @returns {IReduxState}
 */
function makeState(overrides: IStateOverrides = {}): IReduxState {
    return {
        'features/base/conference': {
            metadata: {
                visitors: {
                    live: overrides.visitorsLive
                }
            }
        },
        'features/base/config': {
            defaultRemoteDisplayName: overrides.defaultRemoteDisplayName,
            visitors: overrides.omitVisitorsConfig
                ? undefined
                : {
                    hideVisitorCountForVisitors: overrides.hideVisitorCountForVisitors,
                    queueService: overrides.queueService
                }
        },
        'features/visitors': {
            count: overrides.count,
            iAmVisitor: overrides.iAmVisitor ?? false,
            inQueue: overrides.inQueue ?? false,
            inQueueCount: overrides.inQueueCount,
            promotionRequests: overrides.promotionRequests ?? [],
            supported: overrides.supported ?? false,
            visitors: overrides.visitors,
            visitorsListSubscribed: overrides.visitorsListSubscribed ?? false
        }
    } as unknown as IReduxState;
}

describe('Visitors Functions Unit Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.isJwtFeatureEnabled.mockReturnValue(false);
    });

    describe('getVisitorsShortText', () => {
        it.each([
            [ 0, '0' ],
            [ 42, '42' ],
            [ 999, '999' ],
            [ 1000, '1 K' ],
            [ 1249, '1.2 K' ],
            [ 1250, '1.3 K' ],
            [ 9500, '9.5 K' ]
        ])('formats %i as %s', (count, expected) => {
            expect(getVisitorsShortText(count)).toBe(expected);
        });
    });

    describe('getVisitorsCount', () => {
        it('returns 0 for visitors when hideVisitorCountForVisitors is enabled', () => {
            const state = makeState({
                count: 50,
                hideVisitorCountForVisitors: true,
                iAmVisitor: true
            });

            expect(getVisitorsCount(state)).toBe(0);
        });

        it('returns count when not a visitor or when hideVisitorCountForVisitors is disabled', () => {
            expect(getVisitorsCount(makeState({
                count: 50,
                hideVisitorCountForVisitors: true,
                iAmVisitor: false
            }))).toBe(50);

            expect(getVisitorsCount(makeState({
                count: 25,
                hideVisitorCountForVisitors: false,
                iAmVisitor: true
            }))).toBe(25);
        });

        it('defaults to 0 when count is undefined and handles missing config.visitors', () => {
            expect(getVisitorsCount(makeState({ count: undefined }))).toBe(0);
            expect(getVisitorsCount(makeState({
                count: 12,
                iAmVisitor: true,
                omitVisitorsConfig: true
            }))).toBe(12);
        });
    });

    describe('simple selectors', () => {
        it('reads promotionRequests, inQueueCount, and visitors', () => {
            const promotionRequests = [ { from: 'v1', nick: 'Alice' } ];
            const visitors = [ { id: 'v1', name: 'Alice' } ];
            const state = makeState({
                inQueueCount: 7,
                promotionRequests,
                visitors
            });

            expect(getPromotionRequests(state)).toBe(promotionRequests);
            expect(getVisitorsInQueueCount(state)).toBe(7);
            expect(getVisitorsList(state)).toBe(visitors);
        });

        it.each<[string, IStateOverrides, (s: IReduxState) => unknown]>([
            [ 'iAmVisitor', { iAmVisitor: true }, iAmVisitor ],
            [ 'showVisitorsQueue', { inQueue: true }, showVisitorsQueue ],
            [ 'isVisitorsSupported', { supported: true }, isVisitorsSupported ],
            [ 'isVisitorsListSubscribed', { visitorsListSubscribed: true }, isVisitorsListSubscribed ],
            [ 'isVisitorsLive', { visitorsLive: true }, isVisitorsLive ]
        ])('%s reads only its own boolean flag', (_, overrides, selector) => {
            expect(selector(makeState(overrides))).toBe(true);
            expect(selector(makeState())).toBeFalsy();
        });

        it('defaults getVisitorsInQueueCount to 0 and getVisitorsList to [] when undefined', () => {
            const state = makeState({
                inQueueCount: undefined,
                visitors: undefined
            });

            expect(getVisitorsInQueueCount(state)).toBe(0);
            expect(getVisitorsList(state)).toEqual([]);
        });
    });

    describe('isVisitorsListEnabled and shouldDisplayCurrentVisitorsList', () => {
        it('returns false when queueService is not configured', () => {
            mocks.isJwtFeatureEnabled.mockReturnValue(true);
            const state = makeState({ count: 5, queueService: undefined });

            expect(isVisitorsListEnabled(state)).toBe(false);
            expect(shouldDisplayCurrentVisitorsList(state)).toBe(false);
            expect(mocks.isJwtFeatureEnabled).not.toHaveBeenCalled();
        });

        it.each([
            [ true, true ],
            [ false, false ]
        ])('returns %s when queueService is configured and JWT feature returns %s', (jwtEnabled, expected) => {
            mocks.isJwtFeatureEnabled.mockReturnValue(jwtEnabled);
            const state = makeState({ count: 5, queueService: 'https://queue.example.com' });

            expect(isVisitorsListEnabled(state)).toBe(expected);
            expect(mocks.isJwtFeatureEnabled).toHaveBeenCalledWith(state, MEET_FEATURES.LIST_VISITORS, false);
            expect(shouldDisplayCurrentVisitorsList(state)).toBe(expected);
        });

        it('returns false for shouldDisplayCurrentVisitorsList when visitor count is 0', () => {
            mocks.isJwtFeatureEnabled.mockReturnValue(true);
            const state = makeState({ count: 0, queueService: 'https://queue.example.com' });

            expect(shouldDisplayCurrentVisitorsList(state)).toBe(false);
        });
    });

    describe('getDisplayName', () => {
        it.each([
            [ 'explicit displayName', 'Alice', 'Guest', 'Alice' ],
            [ 'config defaultRemoteDisplayName fallback', undefined, 'Guest', 'Guest' ],
            [ 'empty displayName falling back to config', '', 'Guest', 'Guest' ],
            [ 'Fellow Jitster fallback when both are missing', undefined, undefined, 'Fellow Jitster' ]
        ])('returns %s', (_, displayName, defaultRemoteDisplayName, expected) => {
            const state = makeState({ defaultRemoteDisplayName });

            expect(getDisplayName(state, displayName)).toBe(expected);
        });
    });
});
