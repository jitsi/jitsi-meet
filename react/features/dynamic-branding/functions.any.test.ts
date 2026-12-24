// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

const { mockFetchCustomIconMarkup } = vi.hoisted(() => ({
    mockFetchCustomIconMarkup: vi.fn()
}));

vi.mock('./customIconMarkup', async importOriginal => {
    const actual = await importOriginal<typeof import('./customIconMarkup')>();

    return {
        ...actual,
        fetchCustomIconMarkup: mockFetchCustomIconMarkup
    };
});

import type { IReduxState } from '../app/types';

import {
    extractFqnFromPath,
    fetchCustomIcons,
    getDynamicBrandingUrl,
    isDynamicBrandingConfigured,
    isDynamicBrandingDataLoaded,
    isDynamicBrandingPending
} from './functions.any';

const createState = (overrides: {
    branding?: Record<string, any>;
    config?: Record<string, any>;
    connection?: Record<string, any>;
} = {}) => ({
    'features/base/config': overrides.config ?? {},
    'features/base/connection': overrides.connection ?? {},
    'features/dynamic-branding': {
        brandedIconsPending: false,
        customizationReady: false,
        ...overrides.branding
    }
}) as unknown as IReduxState;

describe('dynamic-branding functions.any', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        window.history.pushState({}, '', '/');
    });

    describe('extractFqnFromPath', () => {
        it('extracts tenant/room from window.location.pathname', () => {
            window.history.pushState({}, '', '/my-tenant/my-room');
            expect(extractFqnFromPath(createState())).toBe('my-tenant/my-room');
        });

        it('falls back to connection.locationURL.pathname when window.location.pathname is empty', () => {
            const originalLocation = window.location;

            Object.defineProperty(window, 'location', {
                configurable: true,
                value: { pathname: '' }
            });

            try {
                const state = createState({
                    connection: {
                        locationURL: new URL('https://meet.example.com/tenant-a/room-b')
                    }
                });

                expect(extractFqnFromPath(state)).toBe('tenant-a/room-b');
                expect(extractFqnFromPath({} as IReduxState)).toBe('');
            } finally {
                Object.defineProperty(window, 'location', {
                    configurable: true,
                    value: originalLocation
                });
            }
        });
    });

    describe('getDynamicBrandingUrl, isDynamicBrandingConfigured, isDynamicBrandingDataLoaded, isDynamicBrandingPending', () => {
        it('computes branding URL and pending/loaded states accurately', () => {
            window.history.pushState({}, '', '/tenant-1/room-1');

            const unconfigured = createState();

            expect(getDynamicBrandingUrl(unconfigured)).toBeUndefined();
            expect(isDynamicBrandingConfigured(unconfigured)).toBe(false);
            expect(isDynamicBrandingPending(unconfigured)).toBe(false);

            const configuredPending = createState({
                config: { dynamicBrandingUrl: 'https://branding.example.com/branding.json' },
                branding: { customizationReady: false, brandedIconsPending: false }
            });

            expect(getDynamicBrandingUrl(configuredPending)).toBe('https://branding.example.com/branding.json');
            expect(isDynamicBrandingConfigured(configuredPending)).toBe(true);
            expect(isDynamicBrandingDataLoaded(configuredPending)).toBe(false);
            expect(isDynamicBrandingPending(configuredPending)).toBe(true);

            const iconsPending = createState({
                config: { dynamicBrandingUrl: 'https://branding.example.com/branding.json' },
                branding: { customizationReady: true, brandedIconsPending: true }
            });

            expect(isDynamicBrandingPending(iconsPending)).toBe(true);

            const fullyLoaded = createState({
                config: { dynamicBrandingUrl: 'https://branding.example.com/branding.json' },
                branding: { customizationReady: true, brandedIconsPending: false }
            });

            expect(isDynamicBrandingDataLoaded(fullyLoaded)).toBe(true);
            expect(isDynamicBrandingPending(fullyLoaded)).toBe(false);
        });
    });

    describe('fetchCustomIcons', () => {
        it('sanitizes inline SVGs, uses preloaded markup, fetches URLs, and omits failed icons', async () => {
            mockFetchCustomIconMarkup.mockImplementation(async (url: string) => {
                if (url.includes('fail')) {
                    throw new Error('network error');
                }

                return '<svg data-bad="1"><path d="M1 1"/></svg>';
            });

            const icons = await fetchCustomIcons(
                {
                    inlineIcon: '<svg><script>bad()</script><circle cx="1" cy="1" r="1"/></svg>',
                    preloadedIcon: 'https://cdn.example.com/preloaded.svg',
                    fetchedIcon: 'https://cdn.example.com/good.svg',
                    brokenIcon: 'https://cdn.example.com/fail.svg'
                },
                Promise.resolve({
                    preloadedIcon: '<svg><rect width="2" height="2"/></svg>'
                })
            );

            expect(icons.inlineIcon).toContain('<circle');
            expect(icons.inlineIcon).not.toContain('<script');
            expect(icons.preloadedIcon).toContain('<rect');
            expect(icons.fetchedIcon).toContain('<path');
            expect(icons.fetchedIcon).not.toContain('data-bad');
            expect(icons.brokenIcon).toBeUndefined();
            expect(mockFetchCustomIconMarkup).not.toHaveBeenCalledWith('https://cdn.example.com/preloaded.svg');
        });

        it('falls back to fetching when preloadedMarkup rejects', async () => {
            mockFetchCustomIconMarkup.mockResolvedValue('<svg><path d="M0 0"/></svg>');

            const icons = await fetchCustomIcons(
                { iconA: 'https://cdn.example.com/a.svg' },
                Promise.reject(new Error('preload failed'))
            );

            expect(icons.iconA).toContain('<path');
            expect(mockFetchCustomIconMarkup).toHaveBeenCalledWith('https://cdn.example.com/a.svg');
        });
    });
});
