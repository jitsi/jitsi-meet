import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getName as getAppName } from '../app/functions';
import { IReduxState, IStore } from '../app/types';
import { getAnalyticsRoomName } from '../base/conference/functions';
import checkChromeExtensionsInstalled from '../base/environment/checkChromeExtensionsInstalled';
import { isMobileBrowser } from '../base/environment/utils';
import JitsiMeetJS, { analytics, browser } from '../base/lib-jitsi-meet';
import { isAnalyticsEnabled } from '../base/lib-jitsi-meet/functions.any';
import { isEmbedded } from '../base/util/embedUtils';
import { getJitsiMeetGlobalNS } from '../base/util/helpers';
import { loadScript } from '../base/util/loadScript';
import { parseURLParams } from '../base/util/parseURLParams';
import { parseURIString } from '../base/util/uri';
import { isPrejoinPageVisible } from '../prejoin/functions';

import {
    createHandlers,
    initAnalytics,
    resetAnalytics,
    sendAnalytics
} from './functions';
import AmplitudeHandler from './handlers/AmplitudeHandler';
import MatomoHandler from './handlers/MatomoHandler';
import logger from './logger';

const mockApiConstants = vi.hoisted(() => ({
    API_ID: undefined as number | undefined
}));

vi.mock('../../../modules/API/constants', () => ({
    get API_ID() {
        return mockApiConstants.API_ID;
    }
}));

vi.mock('../app/functions', () => ({
    getName: vi.fn(() => 'Jitsi Meet')
}));

vi.mock('../base/conference/functions', () => ({
    getAnalyticsRoomName: vi.fn(() => 'test-room')
}));

vi.mock('../base/environment/checkChromeExtensionsInstalled', () => ({
    default: vi.fn(() => Promise.resolve([]))
}));

vi.mock('../base/environment/utils', () => ({
    isMobileBrowser: vi.fn(() => false)
}));

vi.mock('../base/lib-jitsi-meet', () => ({
    default: {
        version: '1.0.0-test'
    },
    analytics: {
        addPermanentProperties: vi.fn(),
        amplitudeIdentityProps: { sessionId: 123 },
        dispose: vi.fn(),
        reset: vi.fn(),
        sendEvent: vi.fn(),
        setAnalyticsHandlers: vi.fn(),
        setConferenceName: vi.fn()
    },
    browser: {
        isChromiumBased: vi.fn(() => false)
    }
}));

vi.mock('../base/lib-jitsi-meet/functions.any', () => ({
    isAnalyticsEnabled: vi.fn(() => true)
}));

vi.mock('../base/util/embedUtils', () => ({
    isEmbedded: vi.fn(() => false)
}));

vi.mock('../base/util/helpers', () => ({
    getJitsiMeetGlobalNS: vi.fn()
}));

vi.mock('../base/util/loadScript', () => ({
    loadScript: vi.fn(() => Promise.resolve())
}));

vi.mock('../base/util/parseURLParams', () => ({
    parseURLParams: vi.fn(() => ({}))
}));

vi.mock('../base/util/uri', () => ({
    parseURIString: vi.fn(() => ({}))
}));

vi.mock('../prejoin/functions', () => ({
    isPrejoinPageVisible: vi.fn(() => false)
}));

vi.mock('./handlers/AmplitudeHandler', () => ({
    default: vi.fn()
}));

vi.mock('./handlers/MatomoHandler', () => ({
    default: vi.fn()
}));

vi.mock('./logger', () => ({
    default: {
        debug: vi.fn(),
        error: vi.fn(),
        info: vi.fn(),
        warn: vi.fn()
    }
}));

/**
 * Helper to create a minimal mock Redux store for analytics tests.
 *
 * @param {Partial<IReduxState>} stateOverrides - Optional state overrides.
 * @returns {IStore}
 */
function createMockStore(stateOverrides: Partial<IReduxState> = {}): IStore {
    const state = {
        'features/analytics': {
            initialPermanentProperties: {},
            isInitialized: false,
            localTracksDuration: {
                audio: { startedTime: -1, value: 0 },
                video: {
                    camera: { startedTime: -1, value: 0 },
                    desktop: { startedTime: -1, value: 0 }
                },
                conference: { startedTime: -1, value: 0 }
            }
        },
        'features/base/config': {
            analytics: {}
        },
        'features/base/connection': {
            locationURL: new URL('https://meet.example.com/test-room')
        },
        'features/base/jwt': {},
        ...stateOverrides
    } as unknown as IReduxState;

    return {
        dispatch: vi.fn(),
        getState: vi.fn(() => state)
    } as unknown as IStore;
}

describe('analytics functions', () => {
    let globalNS: { analyticsHandlers: Array<new (options: Object) => Object>; };

    beforeEach(() => {
        vi.clearAllMocks();
        mockApiConstants.API_ID = undefined;
        globalNS = { analyticsHandlers: [] };
        vi.mocked(getJitsiMeetGlobalNS).mockReturnValue(globalNS as unknown as ReturnType<typeof getJitsiMeetGlobalNS>);
        vi.mocked(isAnalyticsEnabled).mockReturnValue(true);
        vi.mocked(isMobileBrowser).mockReturnValue(false);
        vi.mocked(browser.isChromiumBased).mockReturnValue(false);
        vi.mocked(isEmbedded).mockReturnValue(false);
        vi.mocked(isPrejoinPageVisible).mockReturnValue(false);
        vi.mocked(getAppName).mockReturnValue('Jitsi Meet');
        vi.mocked(getAnalyticsRoomName).mockReturnValue('test-room');
        vi.mocked(parseURIString).mockReturnValue({} as ReturnType<typeof parseURIString>);
        vi.mocked(parseURLParams).mockReturnValue({});
        vi.mocked(checkChromeExtensionsInstalled).mockResolvedValue([]);
        vi.mocked(loadScript).mockResolvedValue(undefined);
    });

    describe('sendAnalytics', () => {
        it('forwards events to analytics.sendEvent', () => {
            const event = { name: 'test.event' };

            sendAnalytics(event);

            expect(analytics.sendEvent).toHaveBeenCalledWith(event);
        });

        it('logs a warning if analytics.sendEvent throws', () => {
            vi.mocked(analytics.sendEvent).mockImplementationOnce(() => {
                throw new Error('send failed');
            });

            expect(() => sendAnalytics({ name: 'test.event' })).not.toThrow();
            expect(logger.warn).toHaveBeenCalled();
        });
    });

    describe('resetAnalytics', () => {
        it('calls analytics.reset', () => {
            resetAnalytics();

            expect(analytics.reset).toHaveBeenCalledTimes(1);
        });
    });

    describe('createHandlers', () => {
        it('resets analyticsHandlers, disposes analytics, and returns empty array when disabled', async () => {
            globalNS.analyticsHandlers.push(vi.fn());
            vi.mocked(isAnalyticsEnabled).mockReturnValue(false);
            const store = createMockStore();

            const handlers = await createHandlers(store);

            expect(handlers).toEqual([]);
            expect(analytics.dispose).toHaveBeenCalledTimes(1);
            expect(globalNS.analyticsHandlers).toEqual([]);
        });

        it('disposes analytics when no handlers are configured', async () => {
            const store = createMockStore();

            const handlers = await createHandlers(store);

            expect(handlers).toEqual([]);
            expect(analytics.dispose).toHaveBeenCalledTimes(1);
        });

        it('initializes AmplitudeHandler and stores identity props', async () => {
            const identityProps = { userId: 'u1', deviceId: 'd1', sessionId: 456 };
            const amplitudeInstance = { getIdentityProps: vi.fn(() => identityProps) };

            vi.mocked(AmplitudeHandler).mockImplementation(function() {
                return amplitudeInstance as unknown as AmplitudeHandler;
            });

            const store = createMockStore({
                'features/base/config': {
                    analytics: {
                        amplitudeAPPKey: 'amp-key',
                        blackListedEvents: [ 'ignored' ],
                        whiteListedEvents: [ 'allowed' ]
                    },
                    deploymentInfo: {
                        envType: 'prod',
                        product: 'jitsi',
                        environment: 'us-east'
                    }
                } as IReduxState['features/base/config'],
                'features/base/jwt': {
                    group: 'g1',
                    user: { id: 'u1' }
                } as IReduxState['features/base/jwt']
            });

            const handlers = await createHandlers(store);

            expect(handlers).toEqual([ amplitudeInstance ]);
            expect(AmplitudeHandler).toHaveBeenCalledWith({
                amplitudeAPPKey: 'amp-key',
                blackListedEvents: [ 'ignored' ],
                envType: 'prod',
                matomoEndpoint: undefined,
                matomoSiteID: undefined,
                group: 'g1',
                host: 'meet.example.com',
                product: 'jitsi',
                subproduct: 'us-east',
                user: 'u1',
                version: JitsiMeetJS.version,
                whiteListedEvents: [ 'allowed' ]
            });
            expect(analytics.amplitudeIdentityProps).toEqual(identityProps);
            expect(analytics.dispose).not.toHaveBeenCalled();
        });

        it('defaults envType to dev when deploymentInfo is absent', async () => {
            const amplitudeInstance = { getIdentityProps: vi.fn(() => ({})) };

            vi.mocked(AmplitudeHandler).mockImplementation(function() {
                return amplitudeInstance as unknown as AmplitudeHandler;
            });

            const store = createMockStore({
                'features/base/config': {
                    analytics: {
                        amplitudeAPPKey: 'amp-key'
                    }
                } as IReduxState['features/base/config']
            });

            await createHandlers(store);

            expect(AmplitudeHandler).toHaveBeenCalledWith(expect.objectContaining({
                envType: 'dev'
            }));
        });

        it('initializes MatomoHandler when both matomoEndpoint and matomoSiteID are provided', async () => {
            const matomoInstance = { name: 'matomo' };

            vi.mocked(MatomoHandler).mockImplementation(function() {
                return matomoInstance as unknown as MatomoHandler;
            });

            const store = createMockStore({
                'features/base/config': {
                    analytics: {
                        matomoEndpoint: 'https://matomo.example.com',
                        matomoSiteID: '42'
                    }
                } as IReduxState['features/base/config']
            });

            const handlers = await createHandlers(store);

            expect(handlers).toEqual([ matomoInstance ]);
            expect(MatomoHandler).toHaveBeenCalledTimes(1);
        });

        it('skips MatomoHandler when only matomoEndpoint is set', async () => {
            const store = createMockStore({
                'features/base/config': {
                    analytics: {
                        matomoEndpoint: 'https://matomo.example.com'
                    }
                } as IReduxState['features/base/config']
            });

            const handlers = await createHandlers(store);

            expect(handlers).toEqual([]);
            expect(MatomoHandler).not.toHaveBeenCalled();
            expect(analytics.dispose).toHaveBeenCalledTimes(1);
        });

        it('catches handler initialization errors and continues with remaining handlers', async () => {
            const matomoInstance = { name: 'matomo' };

            vi.mocked(AmplitudeHandler).mockImplementation(function() {
                throw new Error('amp init error');
            });
            vi.mocked(MatomoHandler).mockImplementation(function() {
                return matomoInstance as unknown as MatomoHandler;
            });

            const store = createMockStore({
                'features/base/config': {
                    analytics: {
                        amplitudeAPPKey: 'amp-key',
                        matomoEndpoint: 'https://matomo.example.com',
                        matomoSiteID: '42'
                    }
                } as IReduxState['features/base/config']
            });

            const handlers = await createHandlers(store);

            expect(handlers).toEqual([ matomoInstance ]);
            expect(logger.error).toHaveBeenCalledWith('Failed to initialize Amplitude handler', expect.any(Error));
        });

        it('loads external script handlers and handles script/constructor failures gracefully', async () => {
            const externalInstance = { name: 'external' };
            const GoodHandler = vi.fn(function() {
                return externalInstance;
            });
            const BadHandler = vi.fn(function() {
                throw new Error('bad handler');
            });

            vi.mocked(loadScript).mockImplementation(url => {
                if (url === 'https://example.com/fail.js') {
                    return Promise.reject(new Error('network error'));
                }
                globalNS.analyticsHandlers.push(GoodHandler, BadHandler);

                return Promise.resolve();
            });

            const store = createMockStore({
                'features/base/config': {
                    analytics: {
                        scriptURLs: [
                            'https://example.com/ok.js',
                            'https://example.com/fail.js'
                        ]
                    }
                } as IReduxState['features/base/config']
            });

            const handlers = await createHandlers(store);

            expect(loadScript).toHaveBeenCalledTimes(2);
            expect(handlers).toEqual([ externalInstance ]);
            expect(logger.warn).toHaveBeenCalledTimes(2);
        });
    });

    describe('initAnalytics', () => {
        it('returns false when analytics is disabled or handlers list is empty', () => {
            const store = createMockStore();

            expect(initAnalytics(store, [])).toBe(false);

            vi.mocked(isAnalyticsEnabled).mockReturnValue(false);
            expect(initAnalytics(store, [ {} ])).toBe(false);
            expect(analytics.setAnalyticsHandlers).not.toHaveBeenCalled();
        });

        it('sets default permanent properties including / tenant fallback and false overwrites when no URL params exist', () => {
            const store = createMockStore();
            const handlers = [ { id: 'h1' } ];

            const result = initAnalytics(store, handlers);

            expect(result).toBe(true);
            expect(analytics.addPermanentProperties).toHaveBeenCalledWith({
                appName: 'Jitsi Meet',
                externalApi: false,
                inIframe: false,
                isPromotedFromVisitor: false,
                isVisitor: false,
                overwritesCustomButtonsWithURL: false,
                overwritesDefaultLogoUrl: false,
                overwritesDeploymentUrls: false,
                overwritesLiveStreamingUrls: false,
                overwritesSupportUrl: false,
                tenant: '/',
                wasLobbyVisible: false,
                wasPrejoinDisplayed: false,
                websocket: false
            });
            expect(analytics.setConferenceName).toHaveBeenCalledWith('test-room');
            expect(analytics.setAnalyticsHandlers).toHaveBeenCalledWith(handlers);
        });

        it('sets permanent properties from URL params, externalApi, deploymentInfo, and initialPermanentProperties', () => {
            mockApiConstants.API_ID = 42;
            vi.mocked(parseURIString).mockReturnValue({
                tenant: 'acme'
            } as ReturnType<typeof parseURIString>);
            vi.mocked(parseURLParams).mockReturnValue({
                'interfaceConfig.SUPPORT_URL': 'https://support.example.com',
                'config.defaultLogoUrl': 'https://logo.example.com',
                'config.customToolbarButtons': [],
                'config.deploymentUrls.downloadAppsUrl': 'https://apps.example.com',
                'config.liveStreaming.termsLink': 'https://terms.example.com'
            });
            vi.mocked(isEmbedded).mockReturnValue(true);
            vi.mocked(isPrejoinPageVisible).mockReturnValue(true);

            const store = createMockStore({
                'features/analytics': {
                    initialPermanentProperties: {
                        isVisitor: true,
                        customInitProp: 'abc'
                    },
                    isInitialized: false,
                    localTracksDuration: {
                        audio: { startedTime: -1, value: 0 },
                        video: {
                            camera: { startedTime: -1, value: 0 },
                            desktop: { startedTime: -1, value: 0 }
                        },
                        conference: { startedTime: -1, value: 0 }
                    }
                },
                'features/base/config': {
                    analytics: {},
                    deploymentInfo: {
                        region: 'eu-central'
                    },
                    websocket: 'wss://meet.example.com/xmpp-websocket'
                } as IReduxState['features/base/config'],
                'features/base/jwt': {
                    group: 'eng',
                    server: 'jwt-server'
                } as IReduxState['features/base/jwt']
            });
            const handlers = [ { id: 'h1' } ];

            const result = initAnalytics(store, handlers);

            expect(result).toBe(true);
            expect(analytics.addPermanentProperties).toHaveBeenCalledWith(expect.objectContaining({
                appName: 'Jitsi Meet',
                customInitProp: 'abc',
                externalApi: true,
                group: 'eng',
                inIframe: true,
                isPromotedFromVisitor: false,
                isVisitor: true,
                overwritesCustomButtonsWithURL: true,
                overwritesDefaultLogoUrl: true,
                overwritesDeploymentUrls: true,
                overwritesLiveStreamingUrls: true,
                overwritesSupportUrl: true,
                region: 'eu-central',
                server: 'jwt-server',
                tenant: 'acme',
                wasLobbyVisible: false,
                wasPrejoinDisplayed: true,
                websocket: true
            }));
        });

        it('detects object forms of config.deploymentUrls and config.liveStreaming in URL params', () => {
            vi.mocked(parseURLParams).mockReturnValue({
                'config.deploymentUrls': {
                    userDocumentationURL: 'https://docs.example.com'
                },
                'config.liveStreaming': {
                    helpLink: 'https://help.example.com'
                }
            });

            const store = createMockStore();

            initAnalytics(store, [ {} ]);

            expect(analytics.addPermanentProperties).toHaveBeenCalledWith(expect.objectContaining({
                overwritesCustomButtonsWithURL: false,
                overwritesDefaultLogoUrl: false,
                overwritesDeploymentUrls: true,
                overwritesLiveStreamingUrls: true,
                overwritesSupportUrl: false
            }));
        });

        it('checks chrome extensions on Chromium desktop and sets hasChromeExtension: true when present', async () => {
            vi.mocked(browser.isChromiumBased).mockReturnValue(true);
            vi.mocked(isMobileBrowser).mockReturnValue(false);
            vi.mocked(checkChromeExtensionsInstalled).mockResolvedValue([ false, true ] as never);

            const store = createMockStore();

            initAnalytics(store, [ {} ]);
            await Promise.resolve();

            expect(checkChromeExtensionsInstalled).toHaveBeenCalledTimes(1);
            expect(analytics.addPermanentProperties).toHaveBeenCalledWith({
                hasChromeExtension: true
            });
        });

        it('sets hasChromeExtension: false when no checked chrome extensions are installed', async () => {
            vi.mocked(browser.isChromiumBased).mockReturnValue(true);
            vi.mocked(isMobileBrowser).mockReturnValue(false);
            vi.mocked(checkChromeExtensionsInstalled).mockResolvedValue([ false, false ] as never);

            const store = createMockStore();

            initAnalytics(store, [ {} ]);
            await Promise.resolve();

            expect(checkChromeExtensionsInstalled).toHaveBeenCalledTimes(1);
            expect(analytics.addPermanentProperties).toHaveBeenCalledWith({
                hasChromeExtension: false
            });
        });

        it('skips chrome extension check on mobile browsers', () => {
            vi.mocked(browser.isChromiumBased).mockReturnValue(true);
            vi.mocked(isMobileBrowser).mockReturnValue(true);

            const store = createMockStore();

            initAnalytics(store, [ {} ]);

            expect(checkChromeExtensionsInstalled).not.toHaveBeenCalled();
        });
    });
});
