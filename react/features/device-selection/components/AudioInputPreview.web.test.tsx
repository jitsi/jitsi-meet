// @vitest-environment jsdom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { describe, expect, it, vi } from 'vitest';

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
    it('removes TRACK_AUDIO_LEVEL_CHANGED listener from previous track on change and current track on unmount', () => {
        const trackA = {
            off: vi.fn(),
            on: vi.fn()
        };
        const trackB = {
            off: vi.fn(),
            on: vi.fn()
        };

        const container = document.createElement('div');
        const root = createRoot(container);

        act(() => {
            root.render(<AudioInputPreview track = { trackA } />);
        });
        expect(trackA.on).toHaveBeenCalledTimes(1);

        act(() => {
            root.render(<AudioInputPreview track = { trackB } />);
        });
        expect(trackA.off).toHaveBeenCalledWith('track.audio_level_changed', expect.any(Function));
        expect(trackB.on).toHaveBeenCalledTimes(1);

        act(() => {
            root.unmount();
        });
        expect(trackB.off).toHaveBeenCalledWith('track.audio_level_changed', expect.any(Function));
    });
});
