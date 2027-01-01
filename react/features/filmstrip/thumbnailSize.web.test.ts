import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
    ASPECT_RATIO_BREAKPOINT,
    DEFAULT_FILMSTRIP_WIDTH,
    SQUARE_TILE_ASPECT_RATIO,
    TILE_ASPECT_RATIO,
    TILE_MIN_HEIGHT_LARGE,
    TILE_MIN_HEIGHT_SMALL
} from './constants';
import {
    calculateThumbnailSizeForHorizontalView,
    calculateThumbnailSizeForVerticalView,
    getThumbnailMinHeight,
    getTileDefaultAspectRatio
} from './thumbnailSize.web';

describe('filmstrip thumbnailSize.web', () => {
    beforeEach(() => {
        (globalThis as any).interfaceConfig = {
            FILM_STRIP_MAX_HEIGHT: 120,
            LOCAL_THUMBNAIL_RATIO: 16 / 9,
            REMOTE_THUMBNAIL_RATIO: 1
        };
    });

    afterEach(() => {
        delete (globalThis as any).interfaceConfig;
    });

    it('calculateThumbnailSizeForHorizontalView respects FILM_STRIP_MAX_HEIGHT and ratios', () => {
        expect(calculateThumbnailSizeForHorizontalView(500)).toEqual({
            local: { height: 120, width: Math.floor((16 / 9) * 120) },
            remote: { height: 120, width: 120 }
        });

        expect(calculateThumbnailSizeForHorizontalView(100)).toEqual({
            local: { height: 85, width: Math.floor((16 / 9) * 85) },
            remote: { height: 85, width: 85 }
        });
    });

    it('calculateThumbnailSizeForVerticalView handles fixed and resizable filmstrip widths', () => {
        const fixed = calculateThumbnailSizeForVerticalView(500, 200, false);

        expect(fixed.local.width).toBe(120);
        expect(fixed.remote.width).toBe(120);
        expect(fixed.remote.height).toBe(120);

        const resizable = calculateThumbnailSizeForVerticalView(500, 200, true);

        expect(resizable.local.width).toBe(200);
        expect(resizable.remote.width).toBe(200);
        expect(resizable.remote.height).toBe(DEFAULT_FILMSTRIP_WIDTH);
    });

    it('getThumbnailMinHeight switches at ASPECT_RATIO_BREAKPOINT', () => {
        expect(getThumbnailMinHeight(ASPECT_RATIO_BREAKPOINT - 1)).toBe(TILE_MIN_HEIGHT_SMALL);
        expect(getThumbnailMinHeight(ASPECT_RATIO_BREAKPOINT)).toBe(TILE_MIN_HEIGHT_LARGE);
    });

    it('getTileDefaultAspectRatio returns square ratio only for narrow responsive enlargement-disabled calls', () => {
        expect(getTileDefaultAspectRatio(false, true, ASPECT_RATIO_BREAKPOINT - 1)).toBe(SQUARE_TILE_ASPECT_RATIO);
        expect(getTileDefaultAspectRatio(true, true, ASPECT_RATIO_BREAKPOINT - 1)).toBe(TILE_ASPECT_RATIO);
        expect(getTileDefaultAspectRatio(false, false, ASPECT_RATIO_BREAKPOINT - 1)).toBe(TILE_ASPECT_RATIO);
        expect(getTileDefaultAspectRatio(false, true, ASPECT_RATIO_BREAKPOINT)).toBe(TILE_ASPECT_RATIO);
    });
});
