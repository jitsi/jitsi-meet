// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

// @ts-expect-error
import API from '../../../modules/API/API';

const { sendEvent } = vi.hoisted(() => {
    vi.stubGlobal('config', {});
    vi.stubGlobal('interfaceConfig', {});

    return { sendEvent: vi.fn() };
});

vi.mock('../../../modules/transport', () => ({
    getJitsiMeetTransport: () => ({ sendEvent })
}));
vi.mock('../../../modules/UI/videolayout/LargeVideoManager', () => ({}));
vi.mock('../../../modules/UI/videolayout/VideoContainer', () => ({}));
vi.mock('../base/environment/environment', () => ({}));
vi.mock('../base/i18n/i18next', () => ({ default: {} }));
vi.mock('../base/lib-jitsi-meet/_', () => ({
    default: {
        constants: { recording: { status: {} } },
        errors: { conference: {}, connection: {}, track: {} },
        events: { track: {} },
        util: { browser: {} }
    }
}));

describe('video-conference-left', () => {
    /**
     * Returns the willRejoin flag of every video-conference-left event that was sent.
     *
     * @returns {boolean[]}
     */
    const leftEvents = () => sendEvent.mock.calls
        .map(([ event ]) => event)
        .filter(({ name }) => name === 'video-conference-left')
        .map(({ willRejoin }) => willRejoin);

    beforeEach(() => {
        sendEvent.mockClear();
        API._enabled = true;
        API.notifyConferenceJoined('room', 'me', { breakoutRoom: false, visitor: false });
    });

    it('is sent once when the page is unloaded after a hangup', () => {
        API.notifyConferenceLeft('room');
        API.notifyPageUnload('room');

        expect(leftEvents()).toEqual([ false ]);
    });

    it('is sent when the page is unloaded during a conference', () => {
        API.notifyPageUnload('room');

        expect(leftEvents()).toEqual([ false ]);
    });

    it('is sent when the page is unloaded after joining again', () => {
        API.notifyConferenceLeft('room');
        API.notifyConferenceJoined('room', 'me', { breakoutRoom: false, visitor: false });
        API.notifyPageUnload('room');

        expect(leftEvents()).toEqual([ false, false ]);
    });

    it('is sent when the page is unloaded while moving to another room', () => {
        API.notifyConferenceLeft('room', true);
        API.notifyPageUnload('room');

        expect(leftEvents()).toEqual([ true, false ]);
    });
});
