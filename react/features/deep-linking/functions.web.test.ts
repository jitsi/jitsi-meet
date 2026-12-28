// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { isMobileBrowser } from '../base/environment/utils';
import { browser } from '../base/lib-jitsi-meet';
import Platform from '../base/react/Platform';

import DeepLinkingDesktopPage from './components/DeepLinkingDesktopPage';
import DeepLinkingMobilePage from './components/DeepLinkingMobilePage';
import NoMobileApp from './components/NoMobileApp';
import { generateDeepLinkingURL, getDeepLinkingPage, openDesktopApp } from './functions.web';
import { _openDesktopApp } from './openDesktopApp.web';

vi.mock('../base/environment/utils', () => ({
    isMobileBrowser: vi.fn()
}));
vi.mock('../base/lib-jitsi-meet', () => ({
    browser: {
        isElectron: vi.fn()
    }
}));
vi.mock('../base/react/Platform', () => ({
    default: {
        OS: 'ios'
    }
}));
vi.mock('./components/DeepLinkingDesktopPage', () => ({
    default: () => null
}));
vi.mock('./components/DeepLinkingMobilePage', () => ({
    default: () => null
}));
vi.mock('./components/NoMobileApp', () => ({
    default: () => null
}));
vi.mock('./openDesktopApp.web', () => ({
    _openDesktopApp: vi.fn()
}));

const mockedIsMobileBrowser = vi.mocked(isMobileBrowser);
const mockedIsElectron = vi.mocked(browser.isElectron);
const mockedOpenDesktopApp = vi.mocked(_openDesktopApp);

describe('deep-linking web functions', () => {
    afterEach(() => {
        vi.clearAllMocks();
        vi.unstubAllGlobals();
        (Platform as { OS: string; }).OS = 'ios';
    });

    describe('generateDeepLinkingURL', () => {
        it('builds an Android intent URL when Platform.OS is android', () => {
            (Platform as { OS: string; }).OS = 'android';
            vi.stubGlobal('window', {
                location: { href: 'https://meet.jit.si/myroom' }
            });
            const state = {
                'features/base/config': {
                    deeplinking: {
                        android: {
                            appPackage: 'org.jitsi.meet',
                            appScheme: 'org.jitsi.meet'
                        }
                    }
                }
            } as unknown as IReduxState;

            expect(generateDeepLinkingURL(state)).toBe(
                'intent://meet.jit.si/myroom#Intent;scheme=org.jitsi.meet;package=org.jitsi.meet;end'
            );
        });

        it('replaces the URI protocol with appScheme on iOS', () => {
            (Platform as { OS: string; }).OS = 'ios';
            vi.stubGlobal('window', {
                location: { href: 'https://meet.jit.si/myroom' }
            });
            const state = {
                'features/base/config': {
                    deeplinking: {
                        ios: {
                            appScheme: 'org.jitsi.meet'
                        }
                    }
                }
            } as unknown as IReduxState;

            expect(generateDeepLinkingURL(state)).toBe('org.jitsi.meet://meet.jit.si/myroom');
        });
    });

    describe('getDeepLinkingPage', () => {
        const createState = (overrides?: {
            disabled?: boolean;
            launchInWeb?: boolean;
            locationURL?: URL;
            room?: string;
        }) => ({
            'features/base/conference': {
                room: overrides && 'room' in overrides ? overrides.room : 'myroom'
            },
            'features/base/config': {
                deeplinking: {
                    disabled: overrides?.disabled ?? false
                }
            },
            'features/base/connection': {
                locationURL: overrides?.locationURL ?? new URL('https://meet.jit.si/myroom')
            },
            'features/deep-linking': {
                launchInWeb: overrides?.launchInWeb ?? false
            }
        }) as unknown as IReduxState;

        it('resolves to undefined when launchInWeb, missing room, disabled, Electron, or vpaas', async () => {
            mockedIsMobileBrowser.mockReturnValue(false);
            mockedIsElectron.mockReturnValue(false);

            await expect(getDeepLinkingPage(createState({ launchInWeb: true }))).resolves.toBeUndefined();
            await expect(getDeepLinkingPage(createState({ room: '' }))).resolves.toBeUndefined();
            await expect(getDeepLinkingPage(createState({ disabled: true }))).resolves.toBeUndefined();
            await expect(getDeepLinkingPage(createState({
                locationURL: new URL('https://8x8.vc/vpaas-magic-cookie-123/myroom')
            }))).resolves.toBeUndefined();

            mockedIsElectron.mockReturnValue(true);
            await expect(getDeepLinkingPage(createState())).resolves.toBeUndefined();
        });

        it('returns DeepLinkingMobilePage or NoMobileApp based on MOBILE_APP_PROMO on mobile browsers', async () => {
            mockedIsElectron.mockReturnValue(false);
            mockedIsMobileBrowser.mockReturnValue(true);

            vi.stubGlobal('interfaceConfig', {});
            await expect(getDeepLinkingPage(createState())).resolves.toBe(DeepLinkingMobilePage);

            vi.stubGlobal('interfaceConfig', { MOBILE_APP_PROMO: true });
            await expect(getDeepLinkingPage(createState())).resolves.toBe(DeepLinkingMobilePage);

            vi.stubGlobal('interfaceConfig', { MOBILE_APP_PROMO: false });
            await expect(getDeepLinkingPage(createState())).resolves.toBe(NoMobileApp);

            vi.stubGlobal('interfaceConfig', undefined);
            await expect(getDeepLinkingPage(createState())).resolves.toBe(NoMobileApp);
        });

        it('resolves to DeepLinkingDesktopPage or undefined based on _openDesktopApp on desktop', async () => {
            mockedIsElectron.mockReturnValue(false);
            mockedIsMobileBrowser.mockReturnValue(false);

            mockedOpenDesktopApp.mockResolvedValueOnce(true);
            await expect(getDeepLinkingPage(createState())).resolves.toBe(DeepLinkingDesktopPage);

            mockedOpenDesktopApp.mockResolvedValueOnce(false);
            await expect(getDeepLinkingPage(createState())).resolves.toBeUndefined();
        });
    });

    describe('openDesktopApp', () => {
        it('delegates to _openDesktopApp with the given state', async () => {
            const state = { 'features/base/config': {} } as unknown as IReduxState;

            mockedOpenDesktopApp.mockResolvedValueOnce(true);
            await expect(openDesktopApp(state)).resolves.toBe(true);
            expect(mockedOpenDesktopApp).toHaveBeenCalledWith(state);
        });
    });
});
