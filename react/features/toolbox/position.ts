/**
 * The position of the toolbar relative to its default location.
 */
export interface IToolboxPosition {

    /**
     * The horizontal offset, in pixels.
     */
    x: number;

    /**
     * The vertical offset, in pixels.
     */
    y: number;
}

/**
 * The bounding box of the toolbar at its default location.
 */
export interface IToolboxRect {

    /**
     * The bottom edge coordinate.
     */
    bottom: number;

    /**
     * The left edge coordinate.
     */
    left: number;

    /**
     * The right edge coordinate.
     */
    right: number;

    /**
     * The top edge coordinate.
     */
    top: number;
}

/**
 * The size of the viewport the toolbar has to stay in.
 */
export interface IViewportSize {

    /**
     * The height of the viewport, in pixels.
     */
    height: number;

    /**
     * The width of the viewport, in pixels.
     */
    width: number;
}

/**
 * The toolbar's default position.
 */
export const DEFAULT_TOOLBOX_POSITION: IToolboxPosition = {
    x: 0,
    y: 0
};

/**
 * The minimum distance, in pixels, to keep between the toolbar and the edge of the viewport.
 */
export const TOOLBOX_VIEWPORT_MARGIN = 8;

/**
 * The state captured when a drag starts.
 */
export interface IToolboxDrag {

    /**
     * The toolbar's bounding box at its default position.
     */
    baseRect: IToolboxRect;

    /**
     * The toolbar's position when the drag started.
     */
    origin: IToolboxPosition;

    /**
     * The identifier of the pointer that started the drag. Events from other pointers are ignored, otherwise a second
     * touch would move the toolbar.
     */
    pointerId: number;

    /**
     * The horizontal coordinate of the pointer when the drag started.
     */
    startX: number;

    /**
     * The vertical coordinate of the pointer when the drag started.
     */
    startY: number;
}

/**
 * Restricts an offset to the range that keeps the toolbar inside the viewport. The range is widened to include the
 * default position, because the toolbar can already be closer to an edge of the viewport than the margin, for example
 * the full width mobile toolbar sitting flush with the bottom edge. Without it the toolbar would jump as soon as it is
 * dragged. A toolbar that is larger than the viewport can't satisfy the range at all, in which case the default
 * position is the only valid one.
 *
 * @param {number} offset - The requested offset.
 * @param {number} min - The smallest offset that keeps the toolbar inside the viewport.
 * @param {number} max - The largest offset that keeps the toolbar inside the viewport.
 * @returns {number}
 */
function clampOffset(offset: number, min: number, max: number): number {
    return Math.min(Math.max(offset, Math.min(min, 0)), Math.max(max, 0));
}

/**
 * Restricts a toolbar position so that the toolbar stays inside the viewport.
 *
 * @param {IToolboxPosition} position - The requested position.
 * @param {IToolboxRect} baseRect - The toolbar's bounding box at its default position.
 * @param {IViewportSize} viewport - The size of the viewport.
 * @param {number} margin - The minimum distance to keep from the viewport edges.
 * @returns {IToolboxPosition}
 */
export function clampToolboxPosition(
        position: IToolboxPosition,
        baseRect: IToolboxRect,
        viewport: IViewportSize,
        margin = TOOLBOX_VIEWPORT_MARGIN
): IToolboxPosition {
    return {
        x: clampOffset(position.x, margin - baseRect.left, viewport.width - margin - baseRect.right),
        y: clampOffset(position.y, margin - baseRect.top, viewport.height - margin - baseRect.bottom)
    };
}

/**
 * Returns the toolbar position for the given pointer coordinates, clamped to the viewport.
 *
 * @param {IToolboxDrag} drag - The state captured when the drag started.
 * @param {number} clientX - The horizontal coordinate of the pointer.
 * @param {number} clientY - The vertical coordinate of the pointer.
 * @param {IViewportSize} viewport - The size of the viewport.
 * @param {number} margin - The minimum distance to keep from the viewport edges.
 * @returns {IToolboxPosition}
 */
export function getToolboxPositionForPointer(
        drag: IToolboxDrag,
        clientX: number,
        clientY: number,
        viewport: IViewportSize,
        margin = TOOLBOX_VIEWPORT_MARGIN
): IToolboxPosition {
    return clampToolboxPosition({
        x: drag.origin.x + (clientX - drag.startX),
        y: drag.origin.y + (clientY - drag.startY)
    }, drag.baseRect, viewport, margin);
}
