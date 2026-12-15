import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { REACTIONS_ENABLED } from '../base/flags/constants';

import { IReactionEmojiProps, REACTIONS } from './constants';
import {
    getReactionMessageFromBuffer,
    getReactionsQueue,
    getReactionsSoundsThresholds,
    getReactionsWithId,
    isReactionsEnabled,
    sendReactionsWebhook,
    shouldDisplayReactionsButtons
} from './functions.any';

const mocks = vi.hoisted(() => ({
    extractFqnFromPath: vi.fn(),
    getFeatureFlag: vi.fn(),
    getLocalParticipant: vi.fn(),
    iAmVisitor: vi.fn(),
    loggerError: vi.fn(),
    uuidv4: vi.fn()
}));

vi.mock('uuid', () => ({ v4: mocks.uuidv4 }));
vi.mock('../base/flags/functions', () => ({
    getFeatureFlag: mocks.getFeatureFlag
}));
vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: mocks.getLocalParticipant
}));
vi.mock('../dynamic-branding/functions.any', () => ({
    extractFqnFromPath: mocks.extractFqnFromPath
}));
vi.mock('../visitors/functions', () => ({
    iAmVisitor: mocks.iAmVisitor
}));
vi.mock('./logger', () => ({
    default: { error: mocks.loggerError }
}));

interface IStateOverrides {
    disableReactions?: boolean;
    jwt?: string;
    queue?: Array<IReactionEmojiProps>;
    webhookProxyUrl?: string;
}

/**
 * Builds a minimal Redux state for testing reactions functions.
 *
 * @param {IStateOverrides} overrides - Optional state overrides.
 * @returns {IReduxState}
 */
function makeState(overrides: IStateOverrides = {}): IReduxState {
    return {
        'features/base/conference': {
            conference: { sessionId: 'session-123' }
        },
        'features/base/config': {
            disableReactions: overrides.disableReactions ?? false,
            webhookProxyUrl: overrides.webhookProxyUrl
        },
        'features/base/connection': {
            connection: { getJid: () => 'user@example.com/res' }
        },
        'features/base/jwt': {
            jwt: overrides.jwt
        },
        'features/reactions': {
            queue: overrides.queue ?? []
        }
    } as unknown as IReduxState;
}

describe('Reactions Functions Unit Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.extractFqnFromPath.mockReturnValue('tenant/room');
        mocks.getFeatureFlag.mockReturnValue(true);
        mocks.getLocalParticipant.mockReturnValue({ jwtId: 'jwt-1', name: 'Alice' });
        mocks.iAmVisitor.mockReturnValue(false);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('getReactionsQueue returns queue from state', () => {
        const queue: Array<IReactionEmojiProps> = [ { reaction: 'like', uid: '1' } ];

        expect(getReactionsQueue(makeState({ queue }))).toBe(queue);
    });

    describe('getReactionMessageFromBuffer and getReactionsWithId', () => {
        it('builds chat message from valid reactions and ignores unknown keys', () => {
            expect(getReactionMessageFromBuffer([ 'like', 'unknown', 'love' ])).toBe(
                `${REACTIONS.like.message}${REACTIONS.love.message}`
            );
            expect(getReactionMessageFromBuffer([])).toBe('');
        });

        it('maps valid reactions with generated uids and filters unknown keys', () => {
            mocks.uuidv4.mockReset();
            mocks.uuidv4.mockReturnValueOnce('uid-1').mockReturnValueOnce('uid-2');

            expect(getReactionsWithId([ 'like', 'invalid', 'boo' ])).toEqual([
                { reaction: 'like', uid: 'uid-1' },
                { reaction: 'boo', uid: 'uid-2' }
            ]);
        });
    });

    describe('getReactionsSoundsThresholds', () => {
        it('maps unique reactions to matching SOUNDS_THRESHOLDS buckets including clamping above max', () => {
            const buffer = [
                'like', // 1 -> threshold 1
                'clap', 'clap', // 2 -> threshold 4
                'love', 'love', 'love', 'love', 'love', // 5 -> threshold 10
                ...Array(12).fill('boo') // 12 -> clamped to 10
            ];

            expect(getReactionsSoundsThresholds(buffer)).toEqual([
                { reaction: 'like', threshold: 1 },
                { reaction: 'clap', threshold: 4 },
                { reaction: 'love', threshold: 10 },
                { reaction: 'boo', threshold: 10 }
            ]);
        });
    });

    describe('sendReactionsWebhook', () => {
        it('does not call fetch when webhookProxyUrl is absent', async () => {
            const fetchMock = vi.fn();

            vi.stubGlobal('fetch', fetchMock);
            await sendReactionsWebhook(makeState({ webhookProxyUrl: undefined }), [ 'like' ]);

            expect(fetchMock).not.toHaveBeenCalled();
        });

        it('posts payload with Authorization header when jwt is present', async () => {
            vi.spyOn(Date, 'now').mockReturnValue(12_345);
            const fetchMock = vi.fn().mockResolvedValue({ ok: true });

            vi.stubGlobal('fetch', fetchMock);
            await sendReactionsWebhook(
                makeState({ jwt: 'token-abc', webhookProxyUrl: 'https://proxy.example.com' }),
                [ 'like', 'clap' ]
            );

            expect(fetchMock).toHaveBeenCalledWith('https://proxy.example.com/reactions', {
                method: 'POST',
                headers: {
                    Authorization: 'Bearer token-abc',
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    meetingFqn: 'tenant/room',
                    sessionId: 'session-123',
                    submitted: 12_345,
                    reactions: [ 'like', 'clap' ],
                    participantId: 'jwt-1',
                    participantName: 'Alice',
                    participantJid: 'user@example.com/res'
                })
            });
            expect(mocks.loggerError).not.toHaveBeenCalled();
        });

        it('omits Authorization header when jwt is missing and logs HTTP or network errors', async () => {
            const fetchMock = vi.fn()
                .mockResolvedValueOnce({ ok: false, status: 503 })
                .mockRejectedValueOnce(new Error('network down'));

            vi.stubGlobal('fetch', fetchMock);

            await sendReactionsWebhook(makeState({ webhookProxyUrl: 'https://proxy.example.com' }), [ 'like' ]);
            expect(fetchMock).toHaveBeenCalledWith('https://proxy.example.com/reactions', expect.objectContaining({
                headers: { 'Content-Type': 'application/json' }
            }));
            expect(mocks.loggerError).toHaveBeenCalledWith('Status error:', 503);

            await sendReactionsWebhook(makeState({ webhookProxyUrl: 'https://proxy.example.com' }), [ 'like' ]);
            expect(mocks.loggerError).toHaveBeenCalledWith('Could not send request', expect.any(Error));
        });
    });

    describe('isReactionsEnabled and shouldDisplayReactionsButtons', () => {
        it('checks disableReactions on web', () => {
            vi.stubGlobal('navigator', { product: 'Gecko' });

            expect(isReactionsEnabled(makeState({ disableReactions: false }))).toBe(true);
            expect(isReactionsEnabled(makeState({ disableReactions: true }))).toBe(false);
        });

        it('checks both disableReactions and REACTIONS_ENABLED feature flag on ReactNative', () => {
            vi.stubGlobal('navigator', { product: 'ReactNative' });

            mocks.getFeatureFlag.mockReturnValue(true);
            expect(isReactionsEnabled(makeState({ disableReactions: false }))).toBe(true);
            expect(mocks.getFeatureFlag).toHaveBeenCalledWith(expect.any(Object), REACTIONS_ENABLED, true);

            mocks.getFeatureFlag.mockReturnValue(false);
            expect(isReactionsEnabled(makeState({ disableReactions: false }))).toBe(false);

            mocks.getFeatureFlag.mockReturnValue(true);
            expect(isReactionsEnabled(makeState({ disableReactions: true }))).toBe(false);
        });

        it('shouldDisplayReactionsButtons returns false for visitors or when reactions are disabled', () => {
            vi.stubGlobal('navigator', { product: 'Gecko' });

            expect(shouldDisplayReactionsButtons(makeState({ disableReactions: false }))).toBe(true);
            expect(shouldDisplayReactionsButtons(makeState({ disableReactions: true }))).toBe(false);

            mocks.iAmVisitor.mockReturnValue(true);
            expect(shouldDisplayReactionsButtons(makeState({ disableReactions: false }))).toBe(false);
        });
    });
});
