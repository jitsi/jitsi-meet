import { describe, expect, it } from 'vitest';

import { parseURLParams } from './parseURLParams';

describe('parseURLParams', () => {
    it('returns empty object when url is falsy', () => {
        expect(parseURLParams('')).toEqual({});
        // @ts-expect-error testing falsy url input
        expect(parseURLParams(undefined)).toEqual({});
    });

    it('parses hash values as JSON', () => {
        const p = parseURLParams('https://x/r#config.startWithAudioMuted=true&a="b%20c"&count=42');

        expect(p['config.startWithAudioMuted']).toBe(true);
        expect(p.a).toBe('b c');
        expect(p.count).toBe(42);
    });

    it('drops blacklisted key segments', () => {
        const p = parseURLParams('https://x/r#__proto__.x=1&a.constructor=2&prototype.y=3&ok=3');

        expect(Object.keys(p)).toEqual([ 'ok' ]);
        expect(p.ok).toBe(3);
    });

    it('ignores hash-router paths', () => {
        expect(parseURLParams('https://x/r#/some/route')).toEqual({});
        expect(parseURLParams('https://x/r#/')).toEqual({});
    });

    it('reads search params when source is "search"', () => {
        expect(parseURLParams('https://x/r?jwt=abc&flag=true', true, 'search')).toEqual({
            flag: 'true',
            jwt: 'abc'
        });
    });

    it('preserves raw string values when dontParse is true', () => {
        const p = parseURLParams('https://x/r#config.startWithAudioMuted=true&count=42', true);

        expect(p['config.startWithAudioMuted']).toBe('true');
        expect(p.count).toBe('42');
    });

    it('parses "undefined" string value as undefined when dontParse is false', () => {
        const p = parseURLParams('https://x/r#foo=undefined');

        expect(p.foo).toBeUndefined();
        expect('foo' in p).toBe(true);
    });

    it('normalizes smart quotes to standard quotes before JSON parsing', () => {
        // Unicode \u201C and \u201D are smart double quotes, \u2018 and \u2019 are smart single quotes
        const p = parseURLParams('https://x/r#text=\u201Chello\u201D');

        expect(p.text).toBe('hello');
    });

    it('accepts URL object as well as string', () => {
        const url = new URL('https://x/r#config.channelLastN=5');
        const p = parseURLParams(url);

        expect(p['config.channelLastN']).toBe(5);
    });

    it('keeps the = signs inside a value', () => {
        expect(parseURLParams('https://meet.example.com/room#config.subject="a=b=c"'))
            .toEqual({ 'config.subject': 'a=b=c' });
    });

    it('keeps the = signs inside a value that is not parsed', () => {
        expect(parseURLParams('https://meet.example.com/room?token=abc==', true, 'search'))
            .toEqual({ token: 'abc==' });
    });

    it('unescapes every escaped & of a value', () => {
        expect(parseURLParams('https://meet.example.com/room#config.subject="a%5C%26b%5C%26c"'))
            .toEqual({ 'config.subject': 'a&b&c' });
    });

    it('gives no value to a parameter without =', () => {
        expect(parseURLParams('https://meet.example.com/room#config.disableDeepLinking&config.subject="Hi"'))
            .toEqual({
                'config.disableDeepLinking': undefined,
                'config.subject': 'Hi'
            });
    });
});
