// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ITrack } from '../../../tracks/types';

import AudioTrack from './AudioTrack';

vi.mock('../../../../analytics/AnalyticsEvents', () => ({
    createAudioPlayErrorEvent: vi.fn(),
    createAudioPlaySuccessEvent: vi.fn()
}));
vi.mock('../../../../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../../../../audio-translation/functions', () => ({}));
vi.mock('../../../../notifications/actions', () => ({ hideNotification: vi.fn(), showWarningNotification: vi.fn() }));
vi.mock('../../../devices/functions.web', () => ({}));
vi.mock('../../../lib-jitsi-meet', () => ({ browser: { isIosBrowser: () => false } }));
vi.mock('../../../util/helpers', () => ({}));
vi.mock('../../logger', () => ({ default: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));

describe('AudioTrack', () => {
    const Track = AudioTrack.WrappedComponent;
    let container: HTMLDivElement;
    let root: ReturnType<typeof createRoot>;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
        container = document.createElement('div');
        root = createRoot(container);
    });

    afterEach(() => {
        root.unmount();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    /**
     * Renders a remote track on the same audio element across updates.
     *
     * @param {Function} attach - The track's attach implementation.
     * @returns {HTMLAudioElement}
     */
    function renderTrack(attach: () => Promise<void>) {
        const audioTrack = { jitsiTrack: { attach, detach: vi.fn() } } as ITrack;

        flushSync(() => {
            root.render(<Track
                audioTrack = { audioTrack }
                autoPlay = { true }
                dispatch = { vi.fn() }
                id = 'remoteAudio_test'
                participantId = 'test' />);
        });

        return container.querySelector('audio')!;
    }

    it('does not retry a late attach failure over the replacement track', async () => {
        const pending = Promise.withResolvers<void>();
        const attach = vi.fn(() => pending.promise);
        const audio = renderTrack(attach);

        renderTrack(() => Promise.resolve());
        pending.reject(new Error('Speaker switch failed'));
        await vi.advanceTimersByTimeAsync(1000);

        expect(attach).toHaveBeenCalledTimes(1);
        expect(audio.play).toHaveBeenCalledTimes(1);
    });

    it('does not play a replacement track before its own attach succeeds', async () => {
        const first = Promise.withResolvers<void>();
        const second = Promise.withResolvers<void>();
        const audio = renderTrack(() => first.promise);

        renderTrack(() => second.promise);
        first.resolve();
        await vi.advanceTimersByTimeAsync(0);
        expect(audio.play).not.toHaveBeenCalled();

        second.resolve();
        await vi.advanceTimersByTimeAsync(0);
        expect(audio.play).toHaveBeenCalledTimes(1);
    });

    it('ignores a late play failure after error recovery reattaches the same track', async () => {
        const pending = Promise.withResolvers<void>();
        const audio = renderTrack(() => Promise.resolve());

        vi.mocked(audio.play).mockReturnValueOnce(pending.promise);
        await vi.advanceTimersByTimeAsync(0);
        audio.dispatchEvent(new Event('error'));
        await vi.advanceTimersByTimeAsync(0);
        pending.reject(new DOMException('Playback interrupted', 'AbortError'));
        await vi.advanceTimersByTimeAsync(1000);

        expect(audio.play).toHaveBeenCalledTimes(2);
    });

    it('still retries a failed attach for the current track', async () => {
        const attach = vi.fn(() => Promise.resolve()).mockRejectedValueOnce(new Error('Speaker switch failed'));
        const audio = renderTrack(attach);

        await vi.advanceTimersByTimeAsync(1000);

        expect(attach).toHaveBeenCalledTimes(2);
        expect(audio.play).toHaveBeenCalledTimes(1);
    });
});
