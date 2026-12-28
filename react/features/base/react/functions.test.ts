import { afterEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../../app/types';

import { formatURLText, getFieldValue, getSupportUrl } from './functions';

describe('base/react functions', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('getFieldValue', () => {
        it('returns string inputs as-is and extracts target.value from change events', () => {
            expect(getFieldValue('hello')).toBe('hello');
            expect(getFieldValue('')).toBe('');
            expect(getFieldValue({ target: { value: 'typed' } })).toBe('typed');
            expect(getFieldValue({} as { target: { value: string; }; })).toBeUndefined();
        });
    });

    describe('formatURLText', () => {
        it('keeps standard ASCII URLs intact', () => {
            expect(formatURLText('https://meet.jit.si/myroom')).toBe('https://meet.jit.si/myroom');
        });

        it('converts internationalized domain hosts to punycode ASCII', () => {
            expect(formatURLText('https://münchen.example/room')).toBe('https://xn--mnchen-3ya.example/room');
        });

        it('preserves full path when valid URL contains @ characters in the path', () => {
            const urlWithAt = 'https://example.com/@test@@@123/test@test';

            expect(formatURLText(urlWithAt)).toBe(urlWithAt);
        });

        it('punycodes parts split by @ for emails and non-URL strings', () => {
            expect(formatURLText('user@münchen.example')).toBe('user@xn--mnchen-3ya.example');
            expect(formatURLText('münchen')).toBe('xn--mnchen-3ya');
            expect(formatURLText()).toBe('');
        });
    });

    describe('getSupportUrl', () => {
        it('prefers dynamic-branding supportUrl over interfaceConfig.SUPPORT_URL', () => {
            vi.stubGlobal('interfaceConfig', { SUPPORT_URL: 'https://fallback.example.com' });

            const state = {
                'features/dynamic-branding': { supportUrl: 'https://brand.example.com' }
            } as unknown as IReduxState;

            expect(getSupportUrl(state)).toBe('https://brand.example.com');
            expect(getSupportUrl(() => state)).toBe('https://brand.example.com');
        });

        it('falls back to interfaceConfig.SUPPORT_URL when branding supportUrl is empty or undefined', () => {
            vi.stubGlobal('interfaceConfig', { SUPPORT_URL: 'https://fallback.example.com' });

            expect(getSupportUrl({
                'features/dynamic-branding': {}
            } as unknown as IReduxState)).toBe('https://fallback.example.com');

            expect(getSupportUrl({
                'features/dynamic-branding': { supportUrl: '' }
            } as unknown as IReduxState)).toBe('https://fallback.example.com');
        });

        it('returns undefined when neither branding supportUrl nor interfaceConfig.SUPPORT_URL is set', () => {
            vi.stubGlobal('interfaceConfig', {});

            expect(getSupportUrl({
                'features/dynamic-branding': {}
            } as unknown as IReduxState)).toBeUndefined();
        });
    });
});
