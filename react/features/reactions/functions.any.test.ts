import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { REACTIONS_ENABLED } from '../base/flags/constants';

import { IReactionEmojiProps, REACTIONS, REACTION_SOUND } from './constants';
import {
    getReactionMessageFromBuffer,
    getReactionsQueue,
    getReactionsSoundsThresholds,
    getReactionsWithId,
    isKnownReaction,
    isReactionsEnabled,
    parseReactionsMenu,
    sendReactionsWebhook,
    shouldDisplayReactionsButtons
} from './functions.any';

const mocks = vi.hoisted(() => ({
    extractFqnFromPath: vi.fn(),
    getFeatureFlag: vi.fn(),
    getLocalParticipant: vi.fn(),
    iAmVisitor: vi.fn(),
    loggerError: vi.fn(),
    loggerWarn: vi.fn(),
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
    default: {
        error: mocks.loggerError,
        warn: mocks.loggerWarn
    }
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
            expect(getReactionMessageFromBuffer([ 'like', 'unknown', 'love' ], REACTIONS)).toBe(
                `${REACTIONS.like.message}${REACTIONS.love.message}`
            );
            expect(getReactionMessageFromBuffer([], REACTIONS)).toBe('');
        });

        it('maps valid reactions with generated uids and filters unknown keys', () => {
            mocks.uuidv4.mockReset();
            mocks.uuidv4.mockReturnValueOnce('uid-1').mockReturnValueOnce('uid-2');

            expect(getReactionsWithId([ 'like', 'invalid', 'boo' ], REACTIONS)).toEqual([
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

describe('parseReactionsMenu', () => {
    it('offers the built-in reactions without a config or a valid entry', () => {
        const builtIn = Object.keys(REACTIONS);

        expect(parseReactionsMenu(undefined).menu).toEqual(builtIn);
        expect(parseReactionsMenu('like').menu).toEqual(builtIn);
        expect(parseReactionsMenu([]).menu).toEqual(builtIn);
        expect(parseReactionsMenu([ 'nope', { name: 'x' } ]).menu).toEqual(builtIn);
    });

    it('keeps the configured order and adds custom reactions next to the built-in ones', () => {
        const { menu, reactions } = parseReactionsMenu([
            'love',
            { name: 'party', emoji: ' 🎉 ', label: 'Party' },
            'like'
        ]);

        expect(menu).toEqual([ 'love', 'party', 'like' ]);
        expect(reactions.party).toEqual({ emoji: '🎉', label: 'Party', message: '🎉' });

        // A built-in reaction left out of the menu can still be received.
        expect(isKnownReaction(reactions, 'boo')).toBe(true);
    });

    it('drops invalid, duplicate and colliding custom reactions', () => {
        const { menu, reactions } = parseReactionsMenu([
            { name: 'with space', emoji: '🎉' },
            { name: 'noemoji', emoji: '   ' },
            { name: 'long', emoji: 'x'.repeat(33) },
            { name: '__proto__', emoji: '🎉' },
            { name: 'constructor', emoji: '🎉' },
            { name: 'party', emoji: '🎉' },
            { name: 'party', emoji: '🥳' },
            'clap',
            'clap',
            null
        ]);

        expect(menu).toEqual([ 'party', 'clap' ]);
        expect(reactions.party.emoji).toBe('🎉');
        expect(isKnownReaction(reactions, 'constructor')).toBe(false);
        expect(isKnownReaction(reactions, '__proto__')).toBe(false);
    });

    it('keeps the emoji of a built-in reaction and lets it change only the sound', () => {
        const { menu, reactions } = parseReactionsMenu([
            { name: 'like', emoji: '🎉', sound: 'my-like.mp3' },
            { name: 'clap', sound: 'love' },
            'boo'
        ]);

        expect(menu).toEqual([ 'like', 'clap', 'boo' ]);
        expect(reactions.like).toEqual({ ...REACTIONS.like, soundFiles: Array(3).fill('my-like.mp3') });
        expect(reactions.clap).toEqual({ ...REACTIONS.clap, soundFiles: REACTIONS.love.soundFiles });
        expect(reactions.boo).toBe(REACTIONS.boo);
    });

    it('reuses the default sound of a built-in reaction, even if the menu gives it another one', () => {
        const { reactions } = parseReactionsMenu([
            { name: 'love', sound: 'my-love.mp3' },
            { name: 'rocket', emoji: '🚀', sound: 'love' }
        ]);

        expect(reactions.rocket.soundFiles).toBe(REACTIONS.love.soundFiles);
    });

    it('drops a custom label longer than 64 characters and keeps the reaction', () => {
        const { menu, reactions } = parseReactionsMenu([
            { name: 'party', emoji: '🎉', label: 'x'.repeat(64) },
            { name: 'rocket', emoji: '🚀', label: 'x'.repeat(65) }
        ]);

        expect(menu).toEqual([ 'party', 'rocket' ]);
        expect(reactions.party.label).toBe('x'.repeat(64));
        expect(reactions.rocket.label).toBeUndefined();
    });

    it('gives a custom reaction a sound of its own, only from a built-in name or a plain file name', () => {
        const { reactions } = parseReactionsMenu([
            { name: 'party', emoji: '🎉', sound: 'party-horn.ogg' },
            { name: 'rocket', emoji: '🚀', sound: 'love' },
            { name: 'quiet', emoji: '🤫' },
            { name: 'up', emoji: '⬆️', sound: '../config.js' },
            { name: 'remote', emoji: '🌐', sound: 'https://example.com/a.mp3' },
            { name: 'script', emoji: '📜', sound: 'a.js' }
        ]);

        expect(reactions.party.soundFiles).toEqual([ 'party-horn.ogg', 'party-horn.ogg', 'party-horn.ogg' ]);
        expect(reactions.rocket.soundFiles).toBe(REACTIONS.love.soundFiles);
        expect(new Set([ reactions.party.soundId, reactions.rocket.soundId, REACTIONS.love.soundId ]).size).toBe(3);
        expect(reactions.party.soundId?.startsWith(REACTION_SOUND)).toBe(true);

        // An invalid sound keeps the reaction, without a sound.
        for (const name of [ 'quiet', 'up', 'remote', 'script' ]) {
            expect(reactions[name].soundId).toBeUndefined();
        }
    });

    describe('in the mobile apps', () => {
        afterEach(() => {
            vi.unstubAllGlobals();
        });

        it('ignores sound file names, which the app does not bundle', () => {
            vi.stubGlobal('navigator', { product: 'ReactNative' });

            const { reactions } = parseReactionsMenu([
                { name: 'like', sound: 'my-like.mp3' },
                { name: 'party', emoji: '🎉', sound: 'party-horn.ogg' },
                { name: 'rocket', emoji: '🚀', sound: 'love' }
            ]);

            expect(reactions.like).toBe(REACTIONS.like);
            expect(reactions.party.soundId).toBeUndefined();
            expect(reactions.rocket.soundFiles).toBe(REACTIONS.love.soundFiles);
        });
    });

    it('caps the menu at the number of built-in reactions', () => {
        const entries = Array.from({ length: 10 }, (_, i) => ({ name: `r${i}`, emoji: '🎉' }));
        const { menu, reactions } = parseReactionsMenu(entries);

        expect(menu).toHaveLength(Object.keys(REACTIONS).length);
        expect(isKnownReaction(reactions, 'r9')).toBe(false);
    });
});

describe('getReactionMessageFromBuffer', () => {
    it('posts the shortcode of a built-in reaction and the emoji of a custom one', () => {
        const { reactions } = parseReactionsMenu([ { name: 'party', emoji: '🎉' } ]);

        expect(getReactionMessageFromBuffer([ 'like', 'party', 'toString' ], reactions))
            .toBe(`${REACTIONS.like.message}🎉`);
    });
});
