import { describe, expect, it } from 'vitest';

import { TOOLBOX_VIEWPORT_MARGIN, clampToolboxPosition, getToolboxPositionForPointer } from './position';

describe('clampToolboxPosition', () => {
    const baseRect = {
        bottom: 700,
        left: 400,
        right: 600,
        top: 650
    };
    const viewport = {
        height: 800,
        width: 1000
    };

    it('keeps a position that is inside the viewport', () => {
        expect(clampToolboxPosition({ x: 100, y: -50 }, baseRect, viewport))
            .toEqual({ x: 100, y: -50 });
    });

    it('clamps to the left and top edges', () => {
        expect(clampToolboxPosition({ x: -1000, y: -1000 }, baseRect, viewport))
            .toEqual({
                x: TOOLBOX_VIEWPORT_MARGIN - baseRect.left,
                y: TOOLBOX_VIEWPORT_MARGIN - baseRect.top
            });
    });

    it('clamps to the right and bottom edges', () => {
        expect(clampToolboxPosition({ x: 1000, y: 1000 }, baseRect, viewport))
            .toEqual({
                x: viewport.width - TOOLBOX_VIEWPORT_MARGIN - baseRect.right,
                y: viewport.height - TOOLBOX_VIEWPORT_MARGIN - baseRect.bottom
            });
    });

    it('honors a custom margin', () => {
        expect(clampToolboxPosition({ x: -1000, y: 1000 }, baseRect, viewport, 20))
            .toEqual({
                x: 20 - baseRect.left,
                y: viewport.height - 20 - baseRect.bottom
            });
    });

    it('does not move a toolbar that is closer to an edge than the margin', () => {
        // The full width toolbar on mobile sits flush with the edges of the viewport.
        const fullWidthRect = {
            bottom: 800,
            left: 0,
            right: 1000,
            top: 700
        };

        expect(clampToolboxPosition({ x: 100, y: 0 }, fullWidthRect, viewport))
            .toEqual({ x: 0, y: 0 });
        expect(clampToolboxPosition({ x: -100, y: 0 }, fullWidthRect, viewport))
            .toEqual({ x: 0, y: 0 });
    });

    it('allows a toolbar that is flush with the bottom edge to stay there', () => {
        const flushRect = {
            bottom: viewport.height,
            left: 100,
            right: 900,
            top: viewport.height - 50
        };

        expect(clampToolboxPosition({ x: 0, y: 0 }, flushRect, viewport)).toEqual({ x: 0, y: 0 });
        expect(clampToolboxPosition({ x: 0, y: -100 }, flushRect, viewport)).toEqual({ x: 0, y: -100 });
        expect(clampToolboxPosition({ x: 0, y: 100 }, flushRect, viewport)).toEqual({ x: 0, y: 0 });
    });
});

describe('getToolboxPositionForPointer', () => {
    const viewport = {
        height: 800,
        width: 1000
    };

    it('offsets the toolbar position by the pointer movement', () => {
        expect(getToolboxPositionForPointer({
            baseRect: {
                bottom: 700,
                left: 400,
                right: 600,
                top: 650
            },
            origin: { x: 20, y: 30 },
            pointerId: 1,
            startX: 500,
            startY: 400
        }, 560, 370, viewport)).toEqual({ x: 80, y: 0 });
    });

    it('clamps the resulting position to the viewport', () => {
        expect(getToolboxPositionForPointer({
            baseRect: {
                bottom: 700,
                left: 400,
                right: 600,
                top: 650
            },
            origin: { x: 0, y: 0 },
            pointerId: 1,
            startX: 0,
            startY: 0
        }, 5000, 5000, viewport)).toEqual({
            x: viewport.width - TOOLBOX_VIEWPORT_MARGIN - 600,
            y: viewport.height - TOOLBOX_VIEWPORT_MARGIN - 700
        });
    });
});
