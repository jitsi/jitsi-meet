// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

const { registeredListeners } = vi.hoisted(() => ({
    registeredListeners: [] as Array<{ listener: Function; selector: Function; }>
}));

vi.mock('../base/i18n/i18next', () => ({
    default: { t: (k: string) => k }
}));
vi.mock('../base/i18n/languageDetector.web', () => ({ default: {} }));
vi.mock('../../../modules/UI/videolayout/LargeVideoManager', () => ({}));
vi.mock('../../../modules/UI/videolayout/VideoContainer', () => ({}));

vi.mock('../base/redux/StateListenerRegistry', () => ({
    default: {
        register: (selector: Function, listener: Function) => {
            registeredListeners.push({
                selector,
                listener
            });
        }
    }
}));

vi.mock('../base/lib-jitsi-meet/functions.any', () => ({}));
vi.mock('../base/lib-jitsi-meet/_.web', () => ({ default: { events: { track: {} } } }));
vi.mock('../base/environment/environment', () => ({}));

vi.mock('../base/lib-jitsi-meet', () => ({
    default: {
        errors: {
            conference: {},
            connection: {}
        },
        util: {
            browser: {}
        }
    },
    JitsiConferenceEvents: {
        BREAKOUT_ROOMS_MOVE_TO_ROOM: 'conference.breakout-rooms.move-to-room',
        BREAKOUT_ROOMS_UPDATED: 'conference.breakout-rooms.updated'
    },
    JitsiRecordingConstants: {
        status: {
            OFF: 'off',
            PENDING: 'pending',
            ON: 'on'
        }
    },
    JitsiTrackErrors: {}
}));

import './middleware';

describe('breakout-rooms middleware', () => {
    it('registers listeners on direct conference replacement (A -> B) without duplicating on A -> B -> A', () => {
        const { listener } = registeredListeners[registeredListeners.length - 1];
        const dispatch = vi.fn();

        const confA = { on: vi.fn() };
        const confB = { on: vi.fn() };

        listener(confA, { dispatch }, undefined);
        expect(confA.on).toHaveBeenCalledTimes(2);

        listener(confB, { dispatch }, confA);
        expect(confB.on).toHaveBeenCalledTimes(2);

        listener(confA, { dispatch }, confB);
        expect(confA.on).toHaveBeenCalledTimes(2);
    });
});
