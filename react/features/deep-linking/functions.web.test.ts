import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
    mockIsMobileBrowser,
    mockIsElectron,
    mockPlatform,
    mockIsVpaasMeeting,
    mockOpenDesktopApp,
    mockDesktopPage,
    mockMobilePage,
    mockNoMobileApp
} = vi.hoisted(() => ({
    mockIsMobileBrowser: vi.fn(() => false),
    mockIsElectron: vi.fn(() => false),
    mockPlatform: { OS: 'ios' as string },
    mockIsVpaasMeeting: vi.fn(() => false),
    mockOpenDesktopApp: vi.fn(() => Promise.resolve(false)),
    mockDesktopPage: () => null,
    mockMobilePage: () => null,
    mockNoMobileApp: () => null
}));

vi.mock('../base/environment/utils', () => ({
    isMobileBrowser: mockIsMobileBrowser
}));

vi.mock('../base/lib-jitsi-meet', () => ({
    browser: {
        isElectron: mockIsElectron
    }
}));

vi.mock('../base/react/Platform', () => ({
    default: mockPlatform
}));

vi.mock('../jaas/functions', () => ({
    isVpaasMeeting: mockIsVpaasMeeting
}));

vi.mock('./components/DeepLinkingDesktopPage', () => ({
    default: mockDesktopPage
}));

vi.mock('./components/DeepLinkingMobilePage', () => ({
    default: mockMobilePage
}));

vi.mock('./components/NoMobileApp', () => ({
    default: mockNoMobileApp
}));

vi.mock('./openDesktopApp.web', () => ({
    _openDesktopApp: mockOpenDesktopApp
}));

import { IReduxState } from '../app/types';

import {
    generateDeepLinkingURL,
    getDeepLinkingPage,
    openDesktopApp
} from './functions.web';

/**
 * Helper to create a minimal Redux state for deep-linking web function tests.
 *
 * @param {Object} overrides - Partial overrides for feature slices.
 * @returns {IReduxState}
 */
function createState(overrides: {
    conference?: { room?: string; };
    config?: {
        deeplinking?: {
            android?: { appPackage?: string; appScheme?: string; };
            disabled?: boolean;
            ios?: { appScheme?: string; };
        };
    };
    deepLinking?: { launchInWeb?: boolean; };
} = {}): IReduxState {
    return {
        'features/base/conference': {
            room: 'test-room',
            ...overrides.conference
        },
        'features/base/config': {
            ...overrides.config
        },
        'features/deep-linking': {
            launchInWeb: false,
            ...overrides.deepLinking
        }
    } as unknown as IReduxState;
}

describe('deep-linking functions.web', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockPlatform.OS = 'ios';
        mockIsMobileBrowser.mockReturnValue(false);
        mockIsElectron.mockReturnValue(false);
        mockIsVpaasMeeting.mockReturnValue(false);
        mockOpenDesktopApp.mockResolvedValue(false);
        vi.stubGlobal('window', {
            location: {
                href: 'https://meet.jit.si/test-room'
            }
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('generateDeepLinkingURL', () => {
        it('generates an Android intent URL when Platform.OS is android', () => {
            mockPlatform.OS = 'android';
            vi.stubGlobal('window', {
                location: {
                    href: 'https://meet.jit.si/test-room?lang=en#config.startWithAudioMuted=true'
                }
            });
            const state = createState({
                config: {
                    deeplinking: {
                        android: {
                            appScheme: 'jitsi-meet',
                            appPackage: 'org.jitsi.meet'
                        }
                    }
                }
            });

            expect(generateDeepLinkingURL(state)).toBe(
                'intent://meet.jit.si/test-room?lang=en#config.startWithAudioMuted=true#Intent;scheme=jitsi-meet;package=org.jitsi.meet;end'
            );
        });

        it('replaces the protocol with appScheme on iOS', () => {
            mockPlatform.OS = 'ios';
            const state = createState({
                config: {
                    deeplinking: {
                        ios: {
                            appScheme: 'org.jitsi.meet'
                        }
                    }
                }
            });

            expect(generateDeepLinkingURL(state)).toBe('org.jitsi.meet://meet.jit.si/test-room');
        });

        it('produces an "undefined:" scheme when appScheme is not configured (current behaviour)', () => {
            mockPlatform.OS = 'ios';
            const state = createState();

            expect(generateDeepLinkingURL(state)).toBe('undefined://meet.jit.si/test-room');
        });
    });

    describe('getDeepLinkingPage', () => {
        it('returns undefined when launchInWeb is true', async () => {
            const state = createState({ deepLinking: { launchInWeb: true } });

            await expect(getDeepLinkingPage(state)).resolves.toBeUndefined();
            expect(mockOpenDesktopApp).not.toHaveBeenCalled();
        });

        it('returns undefined when launchInWeb is true even on mobile browser', async () => {
            mockIsMobileBrowser.mockReturnValue(true);
            const state = createState({ deepLinking: { launchInWeb: true } });

            await expect(getDeepLinkingPage(state)).resolves.toBeUndefined();
            expect(mockOpenDesktopApp).not.toHaveBeenCalled();
        });

        it('returns undefined when room is missing', async () => {
            const state = createState({ conference: { room: '' } });

            await expect(getDeepLinkingPage(state)).resolves.toBeUndefined();
            expect(mockOpenDesktopApp).not.toHaveBeenCalled();
        });

        it('returns undefined when deeplinking is disabled in config', async () => {
            const state = createState({ config: { deeplinking: { disabled: true } } });

            await expect(getDeepLinkingPage(state)).resolves.toBeUndefined();
            expect(mockOpenDesktopApp).not.toHaveBeenCalled();
        });

        it('returns undefined in Electron', async () => {
            mockIsElectron.mockReturnValue(true);
            const state = createState();

            await expect(getDeepLinkingPage(state)).resolves.toBeUndefined();
            expect(mockOpenDesktopApp).not.toHaveBeenCalled();
        });

        it('returns undefined for VaaS/JaaS meetings', async () => {
            mockIsVpaasMeeting.mockReturnValue(true);
            const state = createState();

            await expect(getDeepLinkingPage(state)).resolves.toBeUndefined();
            expect(mockIsVpaasMeeting).toHaveBeenCalledWith(state);
            expect(mockOpenDesktopApp).not.toHaveBeenCalled();
        });

        it('returns DeepLinkingMobilePage on mobile when MOBILE_APP_PROMO is true or undefined', async () => {
            mockIsMobileBrowser.mockReturnValue(true);
            const state = createState();

            vi.stubGlobal('interfaceConfig', {});
            await expect(getDeepLinkingPage(state)).resolves.toBe(mockMobilePage);

            vi.stubGlobal('interfaceConfig', { MOBILE_APP_PROMO: true });
            await expect(getDeepLinkingPage(state)).resolves.toBe(mockMobilePage);
        });

        it('returns NoMobileApp on mobile when MOBILE_APP_PROMO is false or interfaceConfig is undefined', async () => {
            mockIsMobileBrowser.mockReturnValue(true);
            const state = createState();

            vi.stubGlobal('interfaceConfig', undefined);
            await expect(getDeepLinkingPage(state)).resolves.toBe(mockNoMobileApp);

            vi.stubGlobal('interfaceConfig', { MOBILE_APP_PROMO: false });
            await expect(getDeepLinkingPage(state)).resolves.toBe(mockNoMobileApp);
        });

        it('returns DeepLinkingDesktopPage on desktop when _openDesktopApp resolves true', async () => {
            mockOpenDesktopApp.mockResolvedValue(true);
            const state = createState();

            await expect(getDeepLinkingPage(state)).resolves.toBe(mockDesktopPage);
            expect(mockOpenDesktopApp).toHaveBeenCalledWith(state);
        });

        it('returns undefined on desktop when _openDesktopApp resolves false', async () => {
            mockOpenDesktopApp.mockResolvedValue(false);
            const state = createState();

            await expect(getDeepLinkingPage(state)).resolves.toBeUndefined();
            expect(mockOpenDesktopApp).toHaveBeenCalledWith(state);
        });
    });

    describe('openDesktopApp', () => {
        it('delegates to _openDesktopApp with state and returns its result', async () => {
            const state = createState();

            mockOpenDesktopApp.mockResolvedValue(true);
            await expect(openDesktopApp(state)).resolves.toBe(true);
            expect(mockOpenDesktopApp).toHaveBeenCalledWith(state);
        });
    });
});
