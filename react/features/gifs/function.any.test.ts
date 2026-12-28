// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';

import { GIF_DEFAULT_RATING, GIF_PREFIX } from './constants';
import {
    extractGifMediaId,
    extractGifURL,
    formatGifUrlMessage,
    getGifAPIKey,
    getGifConfig,
    getGifDisplayMode,
    getGifForParticipant,
    getGifRating,
    getGifUrl,
    isGifEnabled,
    isGifMessage,
    isGifUrlAllowed
} from './function.any';

describe('gifs function.any', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('config selectors', () => {
        it('returns defaults when giphy config is absent', () => {
            const state = {
                'features/base/config': {}
            } as unknown as IReduxState;

            expect(getGifConfig(state)).toStrictEqual({});
            expect(getGifDisplayMode(state)).toBe('all');
            expect(getGifRating(state)).toBe(GIF_DEFAULT_RATING);
            expect(getGifAPIKey(state)).toBe('');
        });

        it('returns configured displayMode, rating, and sdkKey when set', () => {
            const giphy = {
                displayMode: 'tile',
                enabled: true,
                rating: 'pg',
                sdkKey: 'key-123'
            };
            const state = {
                'features/base/config': { giphy }
            } as unknown as IReduxState;

            expect(getGifConfig(state)).toBe(giphy);
            expect(getGifDisplayMode(state)).toBe('tile');
            expect(getGifRating(state)).toBe('pg');
            expect(getGifAPIKey(state)).toBe('key-123');
        });
    });

    describe('URL and message helpers', () => {
        it('allows only i.giphy.com URLs in isGifUrlAllowed', () => {
            expect(isGifUrlAllowed('https://i.giphy.com/media/abc/giphy.gif')).toBe(true);
            expect(isGifUrlAllowed('https://giphy.com/media/abc/giphy.gif')).toBe(false);
            expect(isGifUrlAllowed('https://evil-i.giphy.com/media/abc/giphy.gif')).toBe(false);
            expect(isGifUrlAllowed('not a url')).toBe(false);
        });

        it('formats and extracts gif message URLs', () => {
            const url = 'https://i.giphy.com/media/abc/giphy.gif';
            const formatted = formatGifUrlMessage(url);

            expect(formatted).toBe(`${GIF_PREFIX}${url}]`);
            expect(extractGifURL(`  ${formatted}  `)).toBe(url);
        });

        it('validates gif messages with case-insensitive prefix and allowed domain', () => {
            expect(isGifMessage('gif[https://i.giphy.com/media/abc/giphy.gif]')).toBe(true);
            expect(isGifMessage('  GIF[https://i.giphy.com/media/abc/giphy.gif]  ')).toBe(true);
            expect(isGifMessage('gif[https://evil.example.com/bad.gif]')).toBe(false);
            expect(isGifMessage('hello world')).toBe(false);
            expect(isGifMessage()).toBe(false);
        });

        it('extracts media id from Giphy URLs or returns empty string on invalid input', () => {
            expect(extractGifMediaId('https://i.giphy.com/media/xyz123/giphy.gif')).toBe('xyz123');
            expect(extractGifMediaId('https://i.giphy.com/media/v1/xyz123/giphy.gif')).toBe('xyz123');
            expect(extractGifMediaId('https://i.giphy.com/giphy.gif')).toBe('');
            expect(extractGifMediaId('not-a-url')).toBe('');
            expect(extractGifMediaId()).toBe('');
        });

        it('builds direct gif URL from embed_url or data.embed_url', () => {
            expect(getGifUrl({ embed_url: 'https://giphy.com/embed/abc999' })).toBe(
                'https://i.giphy.com/media/abc999/giphy.gif'
            );
            expect(getGifUrl({ data: { embed_url: 'https://giphy.com/embed/nested1' } })).toBe(
                'https://i.giphy.com/media/nested1/giphy.gif'
            );
            expect(getGifUrl()).toBe('https://i.giphy.com/media//giphy.gif');
        });
    });

    describe('isGifEnabled and getGifForParticipant', () => {
        const enabledState = {
            'features/base/config': {
                disableThirdPartyRequests: false,
                giphy: {
                    enabled: true,
                    sdkKey: 'key-123'
                }
            },
            'features/dynamic-branding': {
                showGiphyIntegration: true
            },
            'features/gifs': {
                gifList: new Map([
                    [ 'p1', {
                        timeoutID: 42,
                        url: 'https://i.giphy.com/media/1/giphy.gif'
                    } ]
                ])
            }
        } as unknown as IReduxState;

        it('returns true when configured, third-party requests allowed, and branding permits it', () => {
            expect(isGifEnabled(enabledState)).toBe(true);
            expect(getGifForParticipant(enabledState, 'p1')).toStrictEqual({
                timeoutID: 42,
                url: 'https://i.giphy.com/media/1/giphy.gif'
            });
            expect(getGifForParticipant(enabledState, 'missing')).toStrictEqual({});
        });

        it('returns false when disabled by config, missing sdkKey, or branding', () => {
            expect(isGifEnabled({
                ...enabledState,
                'features/base/config': {
                    ...enabledState['features/base/config'],
                    disableThirdPartyRequests: true
                }
            } as unknown as IReduxState)).toBe(false);

            expect(isGifEnabled({
                ...enabledState,
                'features/dynamic-branding': { showGiphyIntegration: false }
            } as unknown as IReduxState)).toBe(false);

            expect(isGifEnabled({
                ...enabledState,
                'features/base/config': {
                    giphy: {
                        enabled: true,
                        sdkKey: ''
                    }
                }
            } as unknown as IReduxState)).toBe(false);
        });

        it('returns false on ReactNative when JITSI_MEET_LITE_SDK is set', () => {
            vi.stubGlobal('navigator', { product: 'ReactNative' });
            vi.stubGlobal('window', { JITSI_MEET_LITE_SDK: true });

            expect(isGifEnabled(enabledState)).toBe(false);
            expect(getGifForParticipant(enabledState, 'p1')).toStrictEqual({});
        });
    });
});
