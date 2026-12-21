// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../base/lib-jitsi-meet/_.web', () => ({
    default: {
        events: {
            track: {
                TRACK_AUDIO_LEVEL_CHANGED: 'track.audio_level_changed'
            }
        }
    }
}));

import AudioInputPreview from './AudioInputPreview.web';

describe('AudioInputPreview', () => {
    let container: HTMLDivElement;
    let root: ReturnType<typeof createRoot>;

    beforeEach(() => {
        container = document.createElement('div');
        root = createRoot(container);
    });

    afterEach(() => {
        flushSync(() => {
            root.unmount();
        });
    });

    it('removes TRACK_AUDIO_LEVEL_CHANGED listener from previous track on change and current track on unmount', () => {
        const trackA = {
            off: vi.fn(),
            on: vi.fn()
        };
        const trackB = {
            off: vi.fn(),
            on: vi.fn()
        };

        flushSync(() => {
            root.render(<AudioInputPreview track = { trackA } />);
        });
        expect(trackA.on).toHaveBeenCalledTimes(1);

        flushSync(() => {
            root.render(<AudioInputPreview track = { trackB } />);
        });
        expect(trackA.off).toHaveBeenCalledWith('track.audio_level_changed', trackA.on.mock.calls[0][1]);
        expect(trackB.on).toHaveBeenCalledTimes(1);

        flushSync(() => {
            root.unmount();
        });
        expect(trackB.off).toHaveBeenCalledWith('track.audio_level_changed', trackB.on.mock.calls[0][1]);
    });
});
