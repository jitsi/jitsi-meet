import { describe, expect, it } from 'vitest';

import { parseURLParams } from './parseURLParams';
import { getDecodedURI, urlObjectToString } from './uri';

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


describe('urlObjectToString', () => {
    const jwt = 'header.payload-_.signature';

    it('puts the jwt only in the hash', () => {
        const url = new URL(urlObjectToString({
            jwt,
            roomName: 'room',
            url: 'https://meet.jit.si/#jitsi_meet_external_api_id=0'
        }) ?? '');

        expect(url.pathname).toBe('/room');
        expect(url.search).toBe('');
        expect(parseURLParams(url).jwt).toBe(jwt);
        expect(parseURLParams(url).jitsi_meet_external_api_id).toBe(0);
    });

    it('puts the jwt in the hash when the url has no hash', () => {
        const url = new URL(urlObjectToString({
            jwt,
            room: 'room',
            serverURL: 'https://meet.jit.si'
        }) ?? '');

        expect(url.search).toBe('');
        expect(parseURLParams(url).jwt).toBe(jwt);
    });

    it('keeps lang and release in the query', () => {
        const url = new URL(urlObjectToString({
            configOverwrite: { startWithAudioMuted: true },
            jwt,
            lang: 'de',
            release: 'release-1234',
            roomName: 'room',
            url: 'https://meet.jit.si/'
        }) ?? '');

        expect(url.search).toBe('?lang=de&release=release-1234');
        expect(parseURLParams(url)).toEqual({
            'config.startWithAudioMuted': true,
            jwt
        });
    });

    it('adds no jwt when there is none', () => {
        expect(urlObjectToString({
            roomName: 'room',
            url: 'https://meet.jit.si/'
        })).toBe('https://meet.jit.si/room');
    });
});
