import { describe, expect, it } from 'vitest';

import {
    getAvatarColor,
    getInitials,
    isCORSAvatarURL,
    isIcon
} from './functions';

describe('base/avatar functions', () => {
    describe('getAvatarColor', () => {
        it('returns the first default color when initials are undefined or empty', () => {
            expect(getAvatarColor(undefined, [])).toBe('#6A50D3');
            expect(getAvatarColor('', [])).toBe('#6A50D3');
        });

        it('computes a deterministic default color from initials code points', () => {
            // 'A' (65) + 'B' (66) = 131; 131 % 9 = 5 -> '#F96E57'
            expect(getAvatarColor('AB', [])).toBe('#F96E57');
            expect(getAvatarColor('AB', undefined as unknown as Array<string>)).toBe('#F96E57');
        });

        it('uses customAvatarBackgrounds when provided and non-empty', () => {
            const customColors = [ '#111111', '#222222' ];

            // 'A' (65) % 2 = 1 -> '#222222'
            expect(getAvatarColor('A', customColors)).toBe('#222222');
            expect(getAvatarColor(undefined, customColors)).toBe('#111111');
        });

        it('sums code points, not UTF-16 units, for non-BMP characters', () => {
            // '😀' (0x1F600 = 128512); 128512 % 9 = 1 -> '#FF9B42'
            expect(getAvatarColor('😀', [])).toBe('#FF9B42');
        });
    });

    describe('getInitials', () => {
        it('returns empty string for undefined or empty input', () => {
            expect(getInitials(undefined)).toBe('');
            expect(getInitials('')).toBe('');
        });

        it('returns single uppercase initial for one word and first+last for multiple words', () => {
            expect(getInitials('alice')).toBe('A');
            expect(getInitials('alice bob')).toBe('AB');
            expect(getInitials('  alice   bob  ')).toBe('AB');
            expect(getInitials('alice middle bob')).toBe('AB');
        });

        it('ignores email domain part', () => {
            expect(getInitials('john.doe@example.com')).toBe('JD');
        });

        it('strips trailing bracketed annotations of all types', () => {
            expect(getInitials('John Doe (Engineering)')).toBe('JD');
            expect(getInitials('John Doe [Remote]')).toBe('JD');
            expect(getInitials('John Doe {EU}')).toBe('JD');
            expect(getInitials('John Doe (Engineering) [Remote] {EU}')).toBe('JD');
        });

        it('falls back to original basis when stripping brackets leaves an empty string', () => {
            expect(getInitials('(Guest)')).toBe('G');
        });

        it('splits on punctuation separators and handles graphemes', () => {
            expect(getInitials('jane_smith')).toBe('JS');
            expect(getInitials('jane_smith-jones')).toBe('JJ');
            expect(getInitials('😀 User')).toBe('😀U');
            expect(getInitials('👨‍👩‍👧 Family')).toBe('👨‍👩‍👧F');
        });
    });

    describe('isCORSAvatarURL', () => {
        it('returns false when url is a function', () => {
            const IconComponent = () => null;

            expect(isCORSAvatarURL(IconComponent, [ 'https://cdn.example.com' ])).toBe(false);
        });

        it('returns false when corsURLs is omitted or empty', () => {
            expect(isCORSAvatarURL('https://cdn.example.com/avatar.png')).toBe(false);
            expect(isCORSAvatarURL('https://cdn.example.com/avatar.png', [])).toBe(false);
        });

        it('returns true only when url starts with a matching pattern', () => {
            const patterns = [ 'https://cdn.example.com/', 'https://avatars.example.org/' ];

            expect(isCORSAvatarURL('https://cdn.example.com/u/1.png', patterns)).toBe(true);
            expect(isCORSAvatarURL('https://avatars.example.org/a.png', patterns)).toBe(true);
            expect(isCORSAvatarURL('https://other.example.com/?next=https://cdn.example.com/', patterns)).toBe(false);
        });
    });

    describe('isIcon', () => {
        it('returns true for functions and non-null objects', () => {
            expect(isIcon(() => null)).toBe(true);
            expect(isIcon({} as unknown as Function)).toBe(true);
        });

        it('returns false for undefined, null, empty string, and string URLs', () => {
            expect(isIcon(undefined)).toBe(false);
            expect(isIcon(null as unknown as undefined)).toBe(false);
            expect(isIcon('')).toBe(false);
            expect(isIcon('https://example.com/avatar.png')).toBe(false);
        });
    });
});
