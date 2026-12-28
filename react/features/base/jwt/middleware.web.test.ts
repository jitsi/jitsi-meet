// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getTokenAuthUrl } from '../../authentication/functions';
import { showNotification } from '../../notifications/actions';
import { CONNECTION_TOKEN_EXPIRED } from '../connection/actionTypes';
import { openDialog } from '../dialog/actions';
import { browser } from '../lib-jitsi-meet';
import { MEDIA_TYPE } from '../media/constants';

import './middleware.web';

const registered = vi.hoisted(() => ({ middleware: undefined as any }));

vi.mock('../../authentication/actions', () => ({ LoginCancelledError: class extends Error {}, loginWithPopup: vi.fn() }));
vi.mock('../../authentication/components/web/LoginQuestionDialog', () => ({ default: () => null }));
vi.mock('../../authentication/functions', () => ({
    getTokenAuthUrl: vi.fn(() => Promise.resolve(undefined)),
    isTokenAuthEnabled: vi.fn(() => true),
    isTokenAuthInline: vi.fn(() => false)
}));
vi.mock('../../notifications/actions', () => ({ hideNotification: vi.fn(), showNotification: vi.fn() }));
vi.mock('../dialog/actions', () => ({ openDialog: vi.fn() }));
vi.mock('../lib-jitsi-meet', () => ({ browser: { isElectron: vi.fn() } }));
vi.mock('../redux/MiddlewareRegistry', () => ({
    default: { register: (middleware: unknown) => {
        registered.middleware = middleware;
    } }
}));
vi.mock('../tracks/functions.any', () => ({
    isLocalTrackMuted: (tracks: any[], mediaType: string) => {
        const found = tracks.find(t => t.mediaType === mediaType);

        return !found || found.muted;
    }
}));
vi.mock('./actions', () => ({ setJWT: vi.fn() }));
vi.mock('./logger', () => ({ default: { error: vi.fn() } }));

const track = (type: string, muted: boolean) => ({ local: true, mediaType: type, muted });

describe('base/jwt middleware.web', () => {
    const expire = (tracks: unknown[], lowBandwidth = false, startLowBandwidthMode = false) => {
        const state = {
            'features/base/conference': { room: 'room' },
            'features/base/config': { startLowBandwidthMode },
            'features/base/connection': { locationURL: new URL('https://meet.example.com/room') },
            'features/base/jwt': { jwt: 'jwt', refreshToken: 'refresh' },
            'features/base/low-bandwidth-mode': { enabled: lowBandwidth },
            'features/base/tracks': tracks
        };

        (globalThis as any).APP = {};
        registered.middleware({ dispatch: vi.fn(), getState: () => state })(vi.fn())({ type: CONNECTION_TOKEN_EXPIRED });

        return (getTokenAuthUrl as any).mock.calls.at(-1)[2];
    };
    const flush = () => new Promise(resolve => setTimeout(resolve, 0));

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('carries the muted state of the local tracks into the login url', () => {
        expect(expire([ track(MEDIA_TYPE.AUDIO, true), track(MEDIA_TYPE.VIDEO, true) ]))
            .toMatchObject({ audioMuted: true, skipPrejoin: true, videoMuted: true });
    });

    it('keeps unmuted tracks unmuted', () => {
        expect(expire([ track(MEDIA_TYPE.AUDIO, false), track(MEDIA_TYPE.VIDEO, true) ]))
            .toMatchObject({ audioMuted: false, videoMuted: true });
    });

    it('carries the low bandwidth mode into the login url', () => {
        expect(expire([], true)).toMatchObject({ lowBandwidthModeEnabled: true });
        expect(expire([], false, true)).toMatchObject({ lowBandwidthModeEnabled: true });
    });

    it('uses the mute state at the time the user chooses to log in', async () => {
        const tracks = [ track(MEDIA_TYPE.AUDIO, false), track(MEDIA_TYPE.VIDEO, false) ];
        const open = vi.spyOn(window, 'open').mockImplementation(() => null);

        (getTokenAuthUrl as any)
            .mockResolvedValueOnce('https://auth.example.com/first')
            .mockResolvedValueOnce('https://auth.example.com/second');
        (browser.isElectron as any).mockReturnValue(true);

        expire(tracks);
        await flush();

        (showNotification as any).mock.calls[0][0].customActionHandler[0]();
        tracks[0].muted = true;
        (openDialog as any).mock.calls[0][2].handler();
        await flush();

        expect((getTokenAuthUrl as any).mock.calls[1][2]).toMatchObject({ audioMuted: true, videoMuted: false });

        await new Promise(resolve => setTimeout(resolve, 600));

        expect(open).toHaveBeenCalledWith('https://auth.example.com/second', '_blank');
        open.mockRestore();
    });
});
