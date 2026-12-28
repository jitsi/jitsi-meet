import { describe, expect, it } from 'vitest';

import {
    getAvatarColor,
    getInitials,
    isCORSAvatarURL,
    isIcon
} from './functions';

describe('avatar functions', () => {
    describe('getAvatarColor', () => {
        it('returns a deterministic color from the default palette', () => {
            const aliceColor = getAvatarColor('AB', []);

            expect(aliceColor).toMatch(/^#[0-9A-F]{6}$/i);
            expect(getAvatarColor('AB', [])).toBe(aliceColor);
        });

        it('returns the first color when initials are empty or undefined', () => {
            expect(getAvatarColor(undefined, [])).toBe('#6A50D3');
            expect(getAvatarColor('', [])).toBe('#6A50D3');
            expect(getAvatarColor(undefined, [ '#111111', '#222222' ])).toBe('#111111');
            expect(getAvatarColor('', [ '#111111', '#222222' ])).toBe('#111111');
        });

        it('uses customAvatarBackgrounds when provided', () => {
            const custom = [ '#111111', '#222222', '#333333' ];

            expect(custom).toContain(getAvatarColor('JD', custom));
            expect(custom).toContain(getAvatarColor('XY', custom));
        });
    });

    describe('getInitials', () => {
        it('returns empty string for empty or undefined input', () => {
            expect(getInitials()).toBe('');
            expect(getInitials('')).toBe('');
            expect(getInitials('   ')).toBe('');
        });

        it('extracts single initial for a single word and first plus last for multiple words', () => {
            expect(getInitials('Alice')).toBe('A');
            expect(getInitials('Alice Smith')).toBe('AS');
            expect(getInitials('Alice Middle Smith')).toBe('AS');
        });

        it('ignores the domain part of email addresses', () => {
            expect(getInitials('alice.smith@example.com')).toBe('AS');
            expect(getInitials('alice@example.com')).toBe('A');
        });

        it('strips single and multiple trailing bracketed annotations', () => {
            expect(getInitials('John Doe (Engineering)')).toBe('JD');
            expect(getInitials('John Doe [Guest]')).toBe('JD');
            expect(getInitials('John Doe {Org}')).toBe('JD');
            expect(getInitials('John Doe (Engineering) [Berlin] {Ext}')).toBe('JD');
        });

        it('falls back to original basis when stripping brackets leaves nothing', () => {
            expect(getInitials('(Guest)')).toBe('G');
            expect(getInitials('(Guest User)')).toBe('GU');
        });

        it('handles punctuation separators and multi-codepoint graphemes', () => {
            expect(getInitials('jean-luc_picard')).toBe('JP');
            expect(getInitials('émilie zola')).toBe('ÉZ');
            expect(getInitials('👨‍👩‍👧 Smith')).toBe('👨‍👩‍👧S');
        });
    });

    describe('isCORSAvatarURL', () => {
        it('returns true only when url is a string matching a configured CORS prefix', () => {
            const corsURLs = [ 'https://cdn.example.com/avatars/', 'https://img.example.org/' ];

            expect(isCORSAvatarURL('https://cdn.example.com/avatars/user.png', corsURLs)).toBe(true);
            expect(isCORSAvatarURL('https://other.example.com/avatars/user.png', corsURLs)).toBe(false);
            expect(isCORSAvatarURL('https://cdn.example.com/avatars/user.png')).toBe(false);
        });

        it('returns false when url is a component function', () => {
            const iconComponent = () => null;

            expect(isCORSAvatarURL(iconComponent, [ 'https://' ])).toBe(false);
        });
    });

    describe('isIcon', () => {
        it('returns true for objects and functions and false for strings or empty values', () => {
            expect(isIcon(() => null)).toBe(true);
            expect(isIcon({ render: () => null } as unknown as Function)).toBe(true);
            expect(isIcon('https://example.com/avatar.png')).toBe(false);
            expect(isIcon('')).toBe(false);
            expect(isIcon(undefined)).toBe(false);
        });
    });
});
