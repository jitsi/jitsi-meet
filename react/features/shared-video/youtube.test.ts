import { describe, expect, it } from 'vitest';

import { getYoutubeId } from './youtube';

describe('YouTube URL parsing', () => {
    it.each([
        'https://www.youtube.com/watch?v=abcdefghijk',
        'https://WWW.YOUTUBE.COM/watch?v=abcdefghijk',
        'https://YouTube.com/watch?v=abcdefghijk',
        'HTTPS://YOUTU.BE/abcdefghijk'
    ])('extracts the ID from a URL with any hostname casing: %s', url => {
        expect(getYoutubeId(url)).toBe('abcdefghijk');
    });

    it('keeps video ID casing unchanged', () => {
        expect(getYoutubeId('https://www.youtube.com/watch?v=AbCdEfGhIjK')).toBe('AbCdEfGhIjK');
    });

    it('returns null for a non-YouTube URL', () => {
        expect(getYoutubeId('https://example.com/video/abcdefghijk')).toBeNull();
    });
});
