// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import MicrophoneEntry from './MicrophoneEntry';

vi.mock('../../../../base/icons/components/Icon', () => ({
    default: () => null
}));

vi.mock('../../../../base/ui/components/web/ContextMenuItem', () => ({
    default: () => null
}));

vi.mock('../../../../base/lib-jitsi-meet/_', () => ({
    default: {
        events: {
            track: {
                TRACK_AUDIO_LEVEL_CHANGED: 'track.audioLevelChanged'
            }
        }
    }
}));

const JitsiTrackEvents = {
    TRACK_AUDIO_LEVEL_CHANGED: 'track.audioLevelChanged'
};

function createMockTrack() {
    return {
        off: vi.fn(),
        on: vi.fn()
    };
}

describe('MicrophoneEntry', () => {
    let container: HTMLDivElement;
    let root: Root;

    const baseProps = {
        children: 'Built-in Microphone',
        deviceId: 'mic-1',
        hasError: false,
        index: 0,
        isSelected: true,
        length: 1,
        measureAudioLevels: true,
        onClick: vi.fn()
    };

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        flushSync(() => {
            root.unmount();
        });
        container.remove();
    });

    it('registers TRACK_AUDIO_LEVEL_CHANGED listener only once on mount', () => {
        const track1 = createMockTrack();

        flushSync(() => {
            root.render(
                <MicrophoneEntry
                    { ...baseProps }
                    jitsiTrack = { track1 } />
            );
        });

        expect(track1.on).toHaveBeenCalledTimes(1);
        expect(track1.on).toHaveBeenCalledWith(
            JitsiTrackEvents.TRACK_AUDIO_LEVEL_CHANGED,
            expect.any(Function)
        );
    });

    it('unsubscribes from the latest jitsiTrack on unmount after a track change', () => {
        const track1 = createMockTrack();
        const track2 = createMockTrack();

        flushSync(() => {
            root.render(
                <MicrophoneEntry
                    { ...baseProps }
                    jitsiTrack = { track1 } />
            );
        });

        flushSync(() => {
            root.render(
                <MicrophoneEntry
                    { ...baseProps }
                    jitsiTrack = { track2 } />
            );
        });

        expect(track1.off).toHaveBeenCalledTimes(1);
        expect(track2.on).toHaveBeenCalledTimes(1);

        flushSync(() => {
            root.unmount();
        });

        expect(track2.off).toHaveBeenCalledTimes(1);
    });
});
