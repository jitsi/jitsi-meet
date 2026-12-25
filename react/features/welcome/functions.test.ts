import { afterEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { WELCOME_PAGE_ENABLED } from '../base/flags/constants';

import { getCustomLandingPageURL, isWelcomePageEnabled } from './functions';

describe('welcome functions', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('isWelcomePageEnabled', () => {
        it('returns true on web when welcomePage.disabled is false or unset', () => {
            vi.stubGlobal('navigator', { product: 'Gecko' });

            expect(isWelcomePageEnabled({
                'features/base/config': {}
            } as unknown as IReduxState)).toBe(true);

            expect(isWelcomePageEnabled({
                'features/base/config': {
                    welcomePage: { disabled: false }
                }
            } as unknown as IReduxState)).toBe(true);
        });

        it('returns false on web when welcomePage.disabled is true', () => {
            vi.stubGlobal('navigator', { product: 'Gecko' });

            expect(isWelcomePageEnabled({
                'features/base/config': {
                    welcomePage: { disabled: true }
                }
            } as unknown as IReduxState)).toBe(false);
        });

        it('reads WELCOME_PAGE_ENABLED feature flag on ReactNative', () => {
            vi.stubGlobal('navigator', { product: 'ReactNative' });

            expect(isWelcomePageEnabled({
                'features/base/app': { app: undefined },
                'features/base/flags': { [WELCOME_PAGE_ENABLED]: true }
            } as unknown as IReduxState)).toBe(true);

            expect(isWelcomePageEnabled({
                'features/base/app': { app: undefined },
                'features/base/flags': {}
            } as unknown as IReduxState)).toBe(false);
        });
    });

    describe('getCustomLandingPageURL', () => {
        it('returns the configured customUrl when set', () => {
            expect(getCustomLandingPageURL({
                'features/base/config': {
                    welcomePage: { customUrl: 'https://example.com/landing' }
                }
            } as unknown as IReduxState)).toBe('https://example.com/landing');
        });

        it('returns undefined when customUrl is not set', () => {
            expect(getCustomLandingPageURL({
                'features/base/config': {}
            } as unknown as IReduxState)).toBeUndefined();
        });
    });
});
