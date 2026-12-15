// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { sendAnalyticsMock } = vi.hoisted(() => ({
    sendAnalyticsMock: vi.fn()
}));

vi.mock('../base/i18n/i18next', () => ({
    default: { t: (k: string) => k }
}));
vi.mock('../base/i18n/languageDetector.web', () => ({ default: {} }));
vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiRecordingConstants: {
        status: {
            OFF: 'off',
            PENDING: 'pending',
            ON: 'on'
        }
    },
    JitsiTrackErrors: {}
}));
vi.mock('../base/lib-jitsi-meet/functions.any', () => ({}));
vi.mock('../base/lib-jitsi-meet/_.web', () => ({ default: { events: { track: {} } } }));
vi.mock('../base/environment/environment', () => ({}));
vi.mock('../../../modules/UI/videolayout/LargeVideoManager', () => ({}));
vi.mock('../../../modules/UI/videolayout/VideoContainer', () => ({}));

vi.mock('../analytics/AnalyticsEvents', () => ({
    ACTION_SHORTCUT_PRESSED: 'pressed',
    ACTION_SHORTCUT_RELEASED: 'released',
    createShortcutEvent: (action: string, state: string) => ({
        action,
        state
    })
}));

vi.mock('../analytics/functions', () => ({
    sendAnalytics: sendAnalyticsMock
}));

vi.mock('../visitors/functions', () => ({
    iAmVisitor: () => false
}));

vi.mock('./functions', () => ({
    areKeyboardShortcutsEnabled: () => true,
    getKeyboardKey: (e: KeyboardEvent) => e.key,
    getKeyboardShortcuts: () => new Map(),
    getPriorityFocusedElement: () => undefined
}));

import { disposeKeyboardShortcuts, initKeyboardShortcuts } from './actions';

describe('keyboard-shortcuts push-to-talk', () => {
    const muteAudioMock = vi.fn().mockResolvedValue(undefined);

    beforeEach(() => {
        vi.useFakeTimers();
        sendAnalyticsMock.mockClear();
        muteAudioMock.mockClear();
        (globalThis as { APP?: unknown; }).APP = {
            conference: {
                muteAudio: muteAudioMock
            }
        };

        const dispatch = vi.fn();
        const getState = () => ({});

        initKeyboardShortcuts()(dispatch as never, getState as never);
    });

    afterEach(() => {
        disposeKeyboardShortcuts()(vi.fn() as never);
        vi.useRealTimers();
    });

    it('deduplicates repeated Space keydown events', async () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
        window.dispatchEvent(new KeyboardEvent('keydown', {
            key: ' ',
            repeat: true
        }));
        window.dispatchEvent(new KeyboardEvent('keydown', {
            key: ' ',
            repeat: true
        }));

        await Promise.resolve();

        expect(sendAnalyticsMock).toHaveBeenCalledTimes(1);
        expect(muteAudioMock).toHaveBeenCalledTimes(1);
        expect(muteAudioMock).toHaveBeenCalledWith(false);
    });

    it('cancels pending keyup mute when a repeated Space keydown arrives within 50ms', async () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
        await Promise.resolve();
        muteAudioMock.mockClear();

        window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }));
        vi.advanceTimersByTime(25);

        window.dispatchEvent(new KeyboardEvent('keydown', {
            key: ' ',
            repeat: true
        }));
        vi.advanceTimersByTime(50);
        await Promise.resolve();

        expect(muteAudioMock).not.toHaveBeenCalledWith(true);
    });
});
