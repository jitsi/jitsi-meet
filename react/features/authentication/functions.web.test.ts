// @vitest-environment happy-dom
import { createHash } from 'crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { IConfig } from '../base/config/configType';
import { browser } from '../base/lib-jitsi-meet';
import { isVpaasMeeting } from '../jaas/functions';

import {
    _getTokenAuthState,
    getTokenAuthUrl,
    isTokenAuthEnabled,
    isTokenAuthInline
} from './functions.web';
import logger from './logger';

vi.mock('../base/lib-jitsi-meet', () => ({
    browser: {
        isElectron: vi.fn(() => false)
    }
}));
vi.mock('../jaas/functions', () => ({
    isVpaasMeeting: vi.fn(() => false)
}));
vi.mock('./logger', () => ({
    default: {
        error: vi.fn(),
        warn: vi.fn()
    }
}));

const createState = (config: Partial<IConfig> = {}): IReduxState => ({
    'features/base/config': config
}) as unknown as IReduxState;

describe('Authentication Functions (Web) Unit Tests', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.mocked(browser.isElectron).mockReturnValue(false);
        vi.mocked(isVpaasMeeting).mockReturnValue(false);
        window.sessionStorage.clear();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('isTokenAuthEnabled', () => {
        it('returns true when tokenAuthUrl is a non-empty string and meeting is not vpaas', () => {
            expect(isTokenAuthEnabled(createState({ tokenAuthUrl: 'https://auth.example.com' }))).toBe(true);
        });

        it('returns false when tokenAuthUrl is missing, empty, or meeting is vpaas', () => {
            expect(isTokenAuthEnabled(createState())).toBe(false);
            expect(isTokenAuthEnabled(createState({ tokenAuthUrl: '' }))).toBe(false);

            vi.mocked(isVpaasMeeting).mockReturnValue(true);
            expect(isTokenAuthEnabled(createState({ tokenAuthUrl: 'https://auth.example.com' }))).toBe(false);
        });
    });

    describe('isTokenAuthInline', () => {
        it('returns true only when tokenAuthInline is strictly true', () => {
            expect(isTokenAuthInline({ tokenAuthInline: true } as IConfig)).toBe(true);
            expect(isTokenAuthInline({ tokenAuthInline: false } as IConfig)).toBe(false);
            expect(isTokenAuthInline({} as IConfig)).toBe(false);
        });
    });

    describe('_getTokenAuthState', () => {
        it('builds state with room, tenant, muted/prejoin options, and allowed URL params only', () => {
            const locationURL = new URL(
                'https://meet.example.com/Room%20One#config.startSilent=true&interfaceConfig.SHOW_JITSI_WATERMARK=false&iceServers.foo=%22bar%22&ignoredParam=123'
            );

            const authState = _getTokenAuthState(
                locationURL,
                {
                    audioMuted: true,
                    lowBandwidthModeEnabled: true,
                    skipPrejoin: true,
                    videoMuted: true
                },
                'Room One',
                'tenant-1',
                'refresh-xyz'
            );

            expect(authState).toEqual({
                'config.prejoinConfig.enabled': false,
                'config.startLowBandwidthMode': true,
                'config.startSilent': true,
                'config.startWithAudioMuted': true,
                'config.startWithVideoMuted': true,
                'iceServers.foo': 'bar',
                'interfaceConfig.SHOW_JITSI_WATERMARK': false,
                refreshToken: 'refresh-xyz',
                room: 'Room One',
                roomSafe: 'room%20one',
                tenant: 'tenant-1'
            });
        });

        it('omits optional config flags when options are false or undefined', () => {
            const authState = _getTokenAuthState(
                new URL('https://meet.example.com/myroom'),
                {
                    audioMuted: false,
                    lowBandwidthModeEnabled: false,
                    skipPrejoin: false,
                    videoMuted: false
                },
                'myroom',
                undefined
            );

            expect(authState).toEqual({
                refreshToken: undefined,
                room: 'myroom',
                roomSafe: 'myroom',
                tenant: undefined
            });
        });
    });

    describe('getTokenAuthUrl', () => {
        const defaultOptions = {
            audioMuted: false,
            lowBandwidthModeEnabled: false,
            skipPrejoin: false,
            videoMuted: false
        };

        it('returns undefined when tokenAuthUrl or roomName is missing', async () => {
            await expect(getTokenAuthUrl(
                {} as IConfig,
                new URL('https://meet.example.com/room'),
                defaultOptions,
                'room',
                undefined
            )).resolves.toBeUndefined();

            await expect(getTokenAuthUrl(
                { tokenAuthUrl: 'https://auth.example.com?room={room}' } as IConfig,
                new URL('https://meet.example.com/room'),
                defaultOptions,
                undefined,
                undefined
            )).resolves.toBeUndefined();
        });

        it('replaces {room} and {state} placeholders, sets electron flag, and clears code_verifier', async () => {
            window.sessionStorage.setItem('code_verifier', 'stale');
            vi.mocked(browser.isElectron).mockReturnValue(true);

            const result = await getTokenAuthUrl(
                { tokenAuthUrl: 'https://auth.example.com/login?room={room}&state={state}' } as IConfig,
                new URL('https://meet.example.com/myroom'),
                defaultOptions,
                'myroom',
                'my-tenant',
                'rt-1'
            );

            expect(result).toBeDefined();
            const parsed = new URL(result!);

            expect(parsed.searchParams.get('room')).toBe('myroom');
            expect(JSON.parse(parsed.searchParams.get('state')!)).toEqual({
                electron: true,
                refreshToken: 'rt-1',
                room: 'myroom',
                roomSafe: 'myroom',
                tenant: 'my-tenant'
            });
            expect(window.sessionStorage.getItem('code_verifier')).toBeNull();
        });

        it.each([
            [ 'audioMuted', 'config.startWithAudioMuted', true ],
            [ 'lowBandwidthModeEnabled', 'config.startLowBandwidthMode', true ],
            [ 'skipPrejoin', 'config.prejoinConfig.enabled', false ],
            [ 'videoMuted', 'config.startWithVideoMuted', true ]
        ])('passes only %s on in the state and encodes special room characters', async (option, key, value) => {
            const result = await getTokenAuthUrl(
                { tokenAuthUrl: 'https://auth.example.com/login?state={state}' } as IConfig,
                new URL('https://meet.example.com/a&b'),
                { ...defaultOptions, [option]: true },
                'a&b',
                undefined
            );

            expect(JSON.parse(new URL(result!).searchParams.get('state')!)).toEqual({
                [key]: value,
                room: 'a&b',
                roomSafe: 'a%26b'
            });
        });

        it('generates PKCE code_verifier and SHA-256 base64url {code_challenge} when placeholder is present', async () => {
            const result = await getTokenAuthUrl(
                { tokenAuthUrl: 'https://auth.example.com/login?room={room}&code_challenge={code_challenge}' } as IConfig,
                new URL('https://meet.example.com/myroom'),
                defaultOptions,
                'myroom',
                undefined
            );

            const verifier = window.sessionStorage.getItem('code_verifier');
            const expectedChallenge = createHash('sha256').update(verifier!).digest('base64url');

            expect(verifier).toMatch(/^[A-Za-z0-9]{64}$/);
            expect(result).toBe(`https://auth.example.com/login?room=myroom&code_challenge=${expectedChallenge}`);
        });

        it('logs sessionStorage SecurityError without rejecting', async () => {
            const securityErr = new DOMException('blocked', 'SecurityError');

            vi.spyOn(window.sessionStorage, 'setItem').mockImplementation(() => {
                throw securityErr;
            });

            const result = await getTokenAuthUrl(
                { tokenAuthUrl: 'https://auth.example.com/login?code_challenge={code_challenge}' } as IConfig,
                new URL('https://meet.example.com/myroom'),
                defaultOptions,
                'myroom',
                undefined
            );

            expect(result).toMatch(/^https:\/\/auth\.example\.com\/login\?code_challenge=[A-Za-z0-9_-]+$/);
            expect(logger.warn).toHaveBeenCalledWith(
                'sessionStorage access denied (cross-origin or restricted context) enable it to improve security',
                securityErr
            );
        });

        it('logs sessionStorage setItem error without rejecting when non-SecurityError is thrown', async () => {
            const storageErr = new Error('quota exceeded');

            vi.spyOn(window.sessionStorage, 'setItem').mockImplementation(() => {
                throw storageErr;
            });

            const result = await getTokenAuthUrl(
                { tokenAuthUrl: 'https://auth.example.com/login?code_challenge={code_challenge}' } as IConfig,
                new URL('https://meet.example.com/myroom'),
                defaultOptions,
                'myroom',
                undefined
            );

            expect(result).toMatch(/^https:\/\/auth\.example\.com\/login\?code_challenge=[A-Za-z0-9_-]+$/);
            expect(logger.error).toHaveBeenCalledWith('Unable to save code verifier in session storage', storageErr);
        });

        it('logs sessionStorage removeItem error without rejecting', async () => {
            const storageErr = new Error('remove failed');

            vi.spyOn(window.sessionStorage, 'removeItem').mockImplementation(() => {
                throw storageErr;
            });

            const result = await getTokenAuthUrl(
                { tokenAuthUrl: 'https://auth.example.com/login?room={room}' } as IConfig,
                new URL('https://meet.example.com/myroom'),
                defaultOptions,
                'myroom',
                undefined
            );

            expect(result).toBe('https://auth.example.com/login?room=myroom');
            expect(logger.error).toHaveBeenCalledWith('Unable to remove code verifier from session storage', storageErr);
        });
    });
});
