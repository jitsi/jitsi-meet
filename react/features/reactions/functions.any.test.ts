import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { REACTIONS_ENABLED } from '../base/flags/constants';
import { getFeatureFlag } from '../base/flags/functions';
import { getLocalParticipant } from '../base/participants/functions';
import { IParticipant } from '../base/participants/types';
import { extractFqnFromPath } from '../dynamic-branding/functions.any';
import { iAmVisitor } from '../visitors/functions';

import {
    getReactionMessageFromBuffer,
    getReactionsQueue,
    getReactionsSoundsThresholds,
    getReactionsWithId,
    isReactionsEnabled,
    sendReactionsWebhook,
    shouldDisplayReactionsButtons
} from './functions.any';
import logger from './logger';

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
    'features/base/conference'?: Partial<IReduxState['features/base/conference']>;
    'features/base/config'?: Partial<IReduxState['features/base/config']>;
    'features/base/connection'?: Partial<IReduxState['features/base/connection']>;
    'features/base/jwt'?: Partial<IReduxState['features/base/jwt']>;
    'features/reactions'?: Partial<IReduxState['features/reactions']>;
} = {}): IReduxState => ({
    'features/base/conference': {
        ...overrides['features/base/conference']
    },
    'features/base/config': {
        ...defaultConfig,
        ...overrides['features/base/config']
    },
    'features/base/connection': {
        ...overrides['features/base/connection']
    },
    'features/base/jwt': {
        ...overrides['features/base/jwt']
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
        vi.mocked(extractFqnFromPath).mockReturnValue('meeting');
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
                'love', 'love', 'love',
                'like', 'like', 'like', 'like', 'like', 'like',
                ...Array(11).fill('laugh')
            ]);

            expect(thresholds).toEqual([
                { reaction: 'clap', threshold: 1 },
                { reaction: 'love', threshold: 4 },
                { reaction: 'like', threshold: 10 },
                { reaction: 'laugh', threshold: 10 }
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

            expect(isReactionsEnabled(createState({
                'features/base/config': { disableReactions: true }
            }))).toBe(false);

            vi.mocked(getFeatureFlag).mockReturnValue(false);
            expect(isReactionsEnabled(state)).toBe(false);
        });
    });

    describe('sendReactionsWebhook', () => {
        it('does not call fetch when webhookProxyUrl is not configured', async () => {
            const fetchMock = vi.fn();

            vi.stubGlobal('fetch', fetchMock);

            await sendReactionsWebhook(createState(), [ 'clap' ]);

            expect(fetchMock).not.toHaveBeenCalled();
        });

        it('sends POST request with Authorization header and payload', async () => {
            const fetchMock = vi.fn().mockResolvedValue({ ok: true });

            vi.stubGlobal('fetch', fetchMock);
            vi.mocked(getLocalParticipant).mockReturnValue({
                jwtId: 'jwt-1',
                name: 'Alice'
            } as IParticipant);

            const state = createState({
                'features/base/conference': {
                    conference: { sessionId: 'sess-1' } as IReduxState['features/base/conference']['conference']
                },
                'features/base/config': { webhookProxyUrl: 'https://hooks.example.com' },
                'features/base/connection': {
                    connection: { getJid: () => 'alice@example.com' } as IReduxState['features/base/connection']['connection']
                },
                'features/base/jwt': { jwt: 'token-123' }
            });

            await sendReactionsWebhook(state, [ 'clap', 'love' ]);

            expect(fetchMock).toHaveBeenCalledTimes(1);
            const [ url, init ] = fetchMock.mock.calls[0];

            expect(url).toBe('https://hooks.example.com/reactions');
            expect(init.method).toBe('POST');
            expect(init.headers).toEqual({
                Authorization: 'Bearer token-123',
                'Content-Type': 'application/json'
            });
            expect(JSON.parse(init.body)).toMatchObject({
                meetingFqn: 'meeting',
                participantId: 'jwt-1',
                participantJid: 'alice@example.com',
                participantName: 'Alice',
                reactions: [ 'clap', 'love' ],
                sessionId: 'sess-1'
            });
        });

        it('logs status error when response is not ok', async () => {
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 502 }));

            await sendReactionsWebhook(createState({
                'features/base/config': { webhookProxyUrl: 'https://hooks.example.com' }
            }), [ 'clap' ]);

            expect(logger.error).toHaveBeenCalledWith('Status error:', 502);
        });

        it('logs request error when fetch rejects', async () => {
            const err = new Error('network');

            vi.stubGlobal('fetch', vi.fn().mockRejectedValue(err));

            await sendReactionsWebhook(createState({
                'features/base/config': { webhookProxyUrl: 'https://hooks.example.com' }
            }), [ 'clap' ]);

            expect(logger.error).toHaveBeenCalledWith('Could not send request', err);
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
