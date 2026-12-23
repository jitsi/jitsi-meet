import { describe, expect, it } from 'vitest';

import { getDecodedURI } from './uri';

describe('getDecodedURI', () => {
    it('strips protocol and decodes valid percent-encoded characters', () => {
        expect(getDecodedURI('https://meet.jit.si/my%20meeting')).toBe('meet.jit.si/my meeting');
    });

    it('returns the cleaned URI when decoding fails on invalid UTF-8 (%FF)', () => {
        expect(getDecodedURI('https://meet.jit.si/test%FFroom')).toBe('meet.jit.si/test%FFroom');
    });

    it('returns the cleaned URI when decoding fails on trailing % or %2', () => {
        expect(getDecodedURI('https://meet.jit.si/meeting%')).toBe('meet.jit.si/meeting%');
        expect(getDecodedURI('https://meet.jit.si/room%2')).toBe('meet.jit.si/room%2');
    });
});

