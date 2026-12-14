import { describe, expect, it, vi } from 'vitest';

import { REACTIONS, REACTION_SOUND } from './constants';
import { getReactionMessageFromBuffer, isKnownReaction, parseReactionsMenu } from './functions.any';

vi.mock('../base/participants/functions', () => ({}));
vi.mock('../dynamic-branding/functions.any', () => ({}));
vi.mock('../visitors/functions', () => ({}));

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
