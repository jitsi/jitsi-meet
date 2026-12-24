// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import logger from '../../base/media/logger';

import VideoInputPreview from './VideoInputPreview.web';

vi.mock('tss-react/mui', () => ({
    makeStyles: () => () => () => ({
        classes: {},
        cx: () => ''
    })
}));
vi.mock('../../base/media/components/index', async () => ({
    Video: (await import('../../base/media/components/web/Video')).default
}));
vi.mock('../../base/media/logger', () => ({ default: { error: vi.fn(), warn: vi.fn() } }));

describe('VideoInputPreview', () => {
    let container: HTMLDivElement;
    let root: ReturnType<typeof createRoot>;

    beforeEach(() => {
        vi.mocked(logger.warn).mockClear();
        vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
        container = document.createElement('div');
        root = createRoot(container);
    });

    afterEach(() => {
        flushSync(() => root.unmount());
        vi.restoreAllMocks();
    });

    /**
     * Renders the preview.
     *
     * @param {Object | null} track - The preview track.
     * @param {string | null} error - The error to show.
     * @returns {void}
     */
    function render(track: Object | null, error: string | null = null) {
        flushSync(() => root.render(
            <VideoInputPreview
                error = { error }
                localFlipX = { false }
                track = { track } />
        ));
    }

    it('does not attach a missing track while the camera is switched', () => {
        const first = { attach: vi.fn().mockResolvedValue(undefined), detach: vi.fn() };
        const second = { attach: vi.fn().mockResolvedValue(undefined), detach: vi.fn() };

        render(first);
        render(null);
        expect(container.querySelector('video')).toBeNull();
        expect(first.detach).toHaveBeenCalledTimes(1);

        render(second);
        expect(second.attach).toHaveBeenCalledWith(container.querySelector('video'));
        expect(logger.warn).not.toHaveBeenCalled();
    });

    it('shows the error without a track', () => {
        render(null, 'Preview unavailable');

        expect(container.textContent).toBe('Preview unavailable');
        expect(logger.warn).not.toHaveBeenCalled();
    });
});
