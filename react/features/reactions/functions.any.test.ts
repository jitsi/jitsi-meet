import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { REACTIONS_ENABLED } from '../base/flags/constants';
import { getFeatureFlag } from '../base/flags/functions';
import { iAmVisitor } from '../visitors/functions';

import {
    getReactionMessageFromBuffer,
    getReactionsQueue,
    getReactionsSoundsThresholds,
    getReactionsWithId,
    isReactionsEnabled,
    shouldDisplayReactionsButtons
} from './functions.any';

vi.mock('../base/flags/functions', () => ({
    getFeatureFlag: vi.fn(() => true)
}));
vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: vi.fn()
}));
vi.mock('../dynamic-branding/functions.any', () => ({
    extractFqnFromPath: vi.fn(() => 'meeting')
}));
vi.mock('../visitors/functions', () => ({
    iAmVisitor: vi.fn(() => false)
}));
vi.mock('./logger', () => ({
    default: {
        error: vi.fn()
    }
}));

const defaultConfig: Partial<IReduxState['features/base/config']> = {};
const defaultReactions: Partial<IReduxState['features/reactions']> = {
    buffer: [],
    notificationDisplayed: false,
    queue: [],
    timeoutID: null,
    visible: false
};

const createState = (overrides: {
    'features/base/config'?: Partial<IReduxState['features/base/config']>;
    'features/reactions'?: Partial<IReduxState['features/reactions']>;
} = {}): IReduxState => ({
    'features/base/config': {
        ...defaultConfig,
        ...overrides['features/base/config']
    },
    'features/reactions': {
        ...defaultReactions,
        ...overrides['features/reactions']
    }
}) as unknown as IReduxState;

describe('Reactions Functions (Any) Unit Tests', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.mocked(getFeatureFlag).mockReturnValue(true);
        vi.mocked(iAmVisitor).mockReturnValue(false);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('getReactionsQueue', () => {
        it('returns the queue from features/reactions', () => {
            const queue = [ { reaction: 'clap', uid: '1' } ];

            expect(getReactionsQueue(createState({ 'features/reactions': { queue } }))).toBe(queue);
        });
    });

    describe('getReactionMessageFromBuffer', () => {
        it('concatenates chat messages for known reactions and ignores unknown keys', () => {
            expect(getReactionMessageFromBuffer([ 'clap', 'unknown', 'like' ])).toBe(':clap::thumbs_up:');
            expect(getReactionMessageFromBuffer([ 'unknown' ])).toBe('');
        });
    });

    describe('getReactionsWithId', () => {
        it('maps known reactions to objects with unique uids', () => {
            const result = getReactionsWithId([ 'clap', 'invalid', 'clap' ]);

            expect(result).toHaveLength(2);
            expect(result[0].reaction).toBe('clap');
            expect(result[1].reaction).toBe('clap');
            expect(result[0].uid).toBeTruthy();
            expect(result[0].uid).not.toBe(result[1].uid);
        });
    });

    describe('getReactionsSoundsThresholds', () => {
        it('maps unique reactions to sound thresholds based on frequency', () => {
            const thresholds = getReactionsSoundsThresholds([
                'clap',
                'heart', 'heart', 'heart',
                'fire', 'fire', 'fire', 'fire', 'fire', 'fire'
            ]);

            expect(thresholds).toEqual([
                { reaction: 'clap', threshold: 1 },
                { reaction: 'heart', threshold: 4 },
                { reaction: 'fire', threshold: 10 }
            ]);
        });
    });

    describe('isReactionsEnabled', () => {
        it('returns !disableReactions on web', () => {
            expect(isReactionsEnabled(createState())).toBe(true);
            expect(isReactionsEnabled(createState({ 'features/base/config': { disableReactions: true } }))).toBe(false);
        });

        it('checks REACTIONS_ENABLED feature flag on ReactNative', () => {
            vi.stubGlobal('navigator', { product: 'ReactNative' });

            const state = createState();

            expect(isReactionsEnabled(state)).toBe(true);
            expect(getFeatureFlag).toHaveBeenCalledWith(state, REACTIONS_ENABLED, true);

            vi.mocked(getFeatureFlag).mockReturnValue(false);
            expect(isReactionsEnabled(state)).toBe(false);
        });
    });

    describe('shouldDisplayReactionsButtons', () => {
        it('returns true when reactions are enabled and user is not a visitor', () => {
            expect(shouldDisplayReactionsButtons(createState())).toBe(true);

            vi.mocked(iAmVisitor).mockReturnValue(true);
            expect(shouldDisplayReactionsButtons(createState())).toBe(false);

            vi.mocked(iAmVisitor).mockReturnValue(false);
            expect(shouldDisplayReactionsButtons(createState({
                'features/base/config': { disableReactions: true }
            }))).toBe(false);
        });
    });
});
