import { describe, expect, it, vi } from 'vitest';

import { ICoverCropCache, drawImageWithCover, getCoverCropRect } from './utils';

describe('virtual-background utils', () => {
    describe('getCoverCropRect', () => {
        it('crops width centered when source image is wider than target aspect', () => {
            // 200x100 source cropped into 100x100 target -> scale = 1, sw = 100, sx = 50
            expect(getCoverCropRect(200, 100, 100, 100)).toStrictEqual({
                sh: 100,
                sw: 100,
                sx: 50,
                sy: 0
            });
        });

        it('crops height centered when source image is taller than target aspect', () => {
            // 100x200 source cropped into 100x100 target -> scale = 1, sh = 100, sy = 50
            expect(getCoverCropRect(100, 200, 100, 100)).toStrictEqual({
                sh: 100,
                sw: 100,
                sx: 0,
                sy: 50
            });
        });

        it('returns full source rectangle with zero offsets when aspect ratios match', () => {
            expect(getCoverCropRect(1920, 1080, 1280, 720)).toStrictEqual({
                sh: 1080,
                sw: 1920,
                sx: 0,
                sy: 0
            });
        });
    });

    describe('drawImageWithCover', () => {
        it('computes crop rect once per dimension pair and reuses cached rect', () => {
            const drawImage = vi.fn();
            const ctx = { drawImage } as unknown as CanvasRenderingContext2D;
            const img = {
                naturalHeight: 100,
                naturalWidth: 200
            } as HTMLImageElement;
            const cache: ICoverCropCache = {
                rect: null,
                targetHeight: 0,
                targetWidth: 0
            };

            drawImageWithCover(ctx, img, 100, 100, cache);
            const firstRect = cache.rect;

            expect(firstRect).toStrictEqual({
                sh: 100,
                sw: 100,
                sx: 50,
                sy: 0
            });
            expect(cache.targetWidth).toBe(100);
            expect(cache.targetHeight).toBe(100);
            expect(drawImage).toHaveBeenCalledWith(img, 50, 0, 100, 100, 0, 0, 100, 100);

            drawImageWithCover(ctx, img, 100, 100, cache);
            expect(cache.rect).toBe(firstRect);

            // Recomputes when width changes and again when height changes.
            drawImageWithCover(ctx, img, 50, 100, cache);
            const afterWidthChange = cache.rect;

            expect(afterWidthChange).not.toBe(firstRect);
            expect(cache.targetWidth).toBe(50);

            drawImageWithCover(ctx, img, 50, 200, cache);
            expect(cache.rect).not.toBe(afterWidthChange);
            expect(cache.targetHeight).toBe(200);
        });

        it('falls back to uncropped drawImage without modifying cache when natural dimensions are missing', () => {
            const drawImage = vi.fn();
            const ctx = { drawImage } as unknown as CanvasRenderingContext2D;
            const img = {
                naturalHeight: 0,
                naturalWidth: 200
            } as HTMLImageElement;
            const cache: ICoverCropCache = {
                rect: null,
                targetHeight: 0,
                targetWidth: 0
            };

            drawImageWithCover(ctx, img, 320, 180, cache);

            expect(drawImage).toHaveBeenCalledWith(img, 0, 0, 320, 180);
            expect(cache.rect).toBeNull();
        });
    });
});
