import { describe, expect, it } from 'vitest';

import { getYoutubeId } from './youtube';

describe('YouTube URL parsing', () => {
    it.each([
        'https://www.youtube.com/watch?v=abcdefghijk',
        'https://WWW.YOUTUBE.COM/watch?v=abcdefghijk',
        'https://YouTube.com/watch?v=abcdefghijk',
        'HTTPS://YOUTU.BE/abcdefghijk',
        'YOUTU.BE/abcdefghijk',
        'M.YouTube.com/shorts/abcdefghijk'
    ])('extracts the ID from a URL with any hostname casing: %s', url => {
        expect(getYoutubeId(url)).toBe('abcdefghijk');
    });

    it('keeps video ID casing unchanged', () => {
        expect(getYoutubeId('HTTPS://WWW.YOUTUBE.COM/watch?v=AbCdEfGhIjK')).toBe('AbCdEfGhIjK');
    });

    it.each([
        'https://youtube.com/WATCH?V=abcdefghijk',
        'https://youtube.com/WATCH?v=abcdefghijk',
        'https://youtube.com/watch?V=abcdefghijk',
        'https://youtube.com/EMBED/abcdefghijk',
        'https://youtube.com/Shorts/abcdefghijk',
        'https://youtube.com/watch?foo=1&V=abcdefghijk'
    ])('rejects incorrectly cased paths and query keys: %s', url => {
        expect(getYoutubeId(url)).toBeNull();
    });

    it('returns null for a non-YouTube URL', () => {
        expect(getYoutubeId('https://example.com/video/abcdefghijk')).toBeNull();
    });
});
