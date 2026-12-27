// @vitest-environment jsdom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IGUMPendingState } from '../../../base/media/types';

import LocalMediaStatus from './LocalMediaStatus';

// @types/react 17 does not declare act.
const { act } = React as unknown as { act: (callback: () => void) => void; };

const state = {
    'features/base/conference': { conference: true },
    'features/base/config': { disableInitialGUM: false },
    'features/base/media': {
        audio: { gumPending: IGUMPendingState.NONE, muted: true },
        video: { gumPending: IGUMPendingState.NONE, muted: true }
    },
    'features/base/tracks': [] as object[],
    lobby: false,
    prejoin: false
};

vi.mock('react-redux', () => ({
    useSelector: (selector: (value: typeof state) => unknown) => selector(state)
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../lobby/functions', () => ({ getIsLobbyVisible: () => state.lobby }));
vi.mock('../../../prejoin/functions.web', () => ({ isPrejoinPageVisible: () => state.prejoin }));
vi.mock('../../../base/config/functions.any', () => ({}));
vi.mock('../../../base/lib-jitsi-meet', () => ({}));
vi.mock('../../../base/media/actions', () => ({}));
vi.mock('../../../base/participants/functions', () => ({}));
vi.mock('../../../base/tracks/logger', () => ({}));

describe.each([
    { type: 'audio' as const, on: 'microphoneUnmuted', off: 'microphoneMuted' },
    { type: 'video' as const, on: 'videoStarted', off: 'videoStopped' }
])('local %s status', ({ type, on, off }) => {
    let container: HTMLDivElement;
    let root: ReturnType<typeof createRoot>;

    const render = (muted: boolean, pending = false, missing = false) => {
        state['features/base/tracks'] = missing ? [] : [ { jitsiTrack: {}, local: true, mediaType: type, muted } ];
        state['features/base/media'][type].muted = muted;
        state['features/base/media'][type].gumPending
            = pending ? IGUMPendingState.PENDING_UNMUTE : IGUMPendingState.NONE;
        act(() => root.render(<LocalMediaStatus />));

        return container.textContent;
    };

    const readAnnouncement = () => {
        act(() => {
            vi.advanceTimersByTime(250);
        });

        return container.textContent;
    };

    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        state['features/base/config'].disableInitialGUM = false;
        state.lobby = false;
        state.prejoin = false;
        state['features/base/conference'].conference = true;
        container = document.createElement('div');
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('starts silent and reports both settled changes', () => {
        expect(render(true)).toBe('');
        expect(render(false, true)).toBe('');
        expect(render(false)).toBe('');
        expect(readAnnouncement()).toBe(`toolbar.accessibilityLabel.${on}`);
        render(true);
        expect(readAnnouncement()).toBe(`toolbar.accessibilityLabel.${off}`);
    });

    it('clears feedback without repeating it', () => {
        render(false);
        render(true);
        expect(readAnnouncement()).toContain(off);
        act(() => {
            vi.advanceTimersByTime(1500);
        });
        render(true);
        expect(readAnnouncement()).toBe('');
    });

    it('announces the first on-demand track even when the requested state starts unmuted', () => {
        state['features/base/config'].disableInitialGUM = true;
        render(false, false, true);
        expect(readAnnouncement()).toBe('');
        render(false, true);
        expect(readAnnouncement()).toBe('');
        render(false);
        expect(readAnnouncement()).toContain(on);
    });

    it('ignores late initial tracks and slow device switches', () => {
        render(false, false, true);
        render(false);
        expect(readAnnouncement()).toBe('');
        render(false, false, true);
        expect(readAnnouncement()).toBe('');
        render(false);
        expect(readAnnouncement()).toBe('');
    });

    it('waits for a requested unmute to get a track', () => {
        render(true, false, true);
        render(false, false, true);
        expect(readAnnouncement()).toBe('');
        render(false);
        expect(readAnnouncement()).toContain(on);
    });

    it('does not mount before joining, in the lobby or on prejoin', () => {
        state['features/base/conference'].conference = false;
        render(true);
        expect(container.childElementCount).toBe(0);
        state['features/base/conference'].conference = true;
        state.lobby = true;
        render(true);
        expect(container.childElementCount).toBe(0);
        state.lobby = false;
        state.prejoin = true;
        render(false);
        expect(container.childElementCount).toBe(0);
        state.prejoin = false;
        render(false);
        expect(container.childElementCount).toBe(2);
        expect(readAnnouncement()).toBe('');
    });

    it('cancels stale feedback when a change is quickly reversed', () => {
        render(true);
        render(false);
        render(true);
        expect(readAnnouncement()).toBe('');
    });

    it('stays silent when permission is denied and the track remains muted', () => {
        expect(render(true)).toBe('');
        expect(render(true, true)).toBe('');
        render(true);
        expect(readAnnouncement()).toBe('');
    });
});
