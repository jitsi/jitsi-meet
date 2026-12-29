import { throttle } from 'lodash-es';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';

import { setToolbarHovered } from './actions.web';
import {
    DEFAULT_TOOLBOX_POSITION,
    IToolboxDrag,
    IToolboxPosition,
    IToolboxRect,
    IViewportSize,
    clampToolboxPosition,
    getToolboxPositionForPointer
} from './position';

/**
 * The interval, in milliseconds, at which pointer moves are handled while dragging.
 */
const DRAG_THROTTLE_MS = 16;

/**
 * The distance, in pixels, the toolbar is moved with the arrow keys.
 */
const KEYBOARD_MOVE_STEP = 10;

/**
 * The distance, in pixels, the toolbar is moved with the arrow keys while shift is pressed.
 */
const KEYBOARD_FINE_MOVE_STEP = 1;

interface IUseToolboxDragOptions {

    /**
     * The reference to the toolbar element that is moved around.
     */
    containerRef: React.RefObject<HTMLElement | null>;

    /**
     * Whether the toolbar can be dragged.
     */
    enabled: boolean;

    /**
     * Whether the toolbar is currently visible. The position offset is not applied to a hidden toolbar, so measuring
     * the element while it is hidden must not subtract it.
     */
    visible: boolean;
}

interface IUseToolboxDrag {

    /**
     * Whether the toolbar is currently being dragged.
     */
    isDragging: boolean;

    /**
     * Resets the toolbar to its default position.
     */
    onDoubleClick: () => void;

    /**
     * Moves the toolbar with the keyboard.
     */
    onKeyDown: (e: React.KeyboardEvent) => void;

    /**
     * Starts dragging the toolbar.
     */
    onPointerDown: (e: React.PointerEvent) => void;

    /**
     * The current position of the toolbar.
     */
    position: IToolboxPosition;
}

/**
 * Returns the bounding box of the element without the given position offset applied.
 *
 * @param {HTMLElement} element - The element to measure.
 * @param {IToolboxPosition} position - The offset currently applied to the element.
 * @returns {IToolboxRect}
 */
function getBaseRect(element: HTMLElement, position: IToolboxPosition): IToolboxRect {
    const rect = element.getBoundingClientRect();

    return {
        bottom: rect.bottom - position.y,
        left: rect.left - position.x,
        right: rect.right - position.x,
        top: rect.top - position.y
    };
}

/**
 * Returns the current viewport size.
 *
 * @returns {IViewportSize}
 */
function getViewport(): IViewportSize {
    return {
        height: window.innerHeight,
        width: window.innerWidth
    };
}

/**
 * Clears the styles applied to the body while dragging.
 *
 * @returns {void}
 */
function clearDragStyles() {
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
}

/**
 * Restricts the given position so that the element stays inside the viewport.
 *
 * @param {HTMLElement} element - The element that is moved.
 * @param {IToolboxPosition} position - The requested position.
 * @param {IToolboxPosition} appliedPosition - The offset currently applied to the element.
 * @returns {IToolboxPosition}
 */
function clampToViewport(
        element: HTMLElement,
        position: IToolboxPosition,
        appliedPosition: IToolboxPosition
): IToolboxPosition {
    return clampToolboxPosition(position, getBaseRect(element, appliedPosition), getViewport());
}

/**
 * Hook providing drag-to-move and keyboard-move behavior for the toolbar. The toolbar is
 * kept inside the viewport at all times.
 *
 * @param {IUseToolboxDragOptions} options - The toolbar drag options.
 * @returns {IUseToolboxDrag}
 */
export default function useToolboxDrag({ containerRef, enabled, visible }: IUseToolboxDragOptions): IUseToolboxDrag {
    const dispatch = useDispatch();
    const [ position, setPosition ] = useState<IToolboxPosition>(DEFAULT_TOOLBOX_POSITION);
    const [ isDragging, setIsDragging ] = useState(false);
    const dragRef = useRef<IToolboxDrag | null>(null);

    // Mirrors the position state so that event handlers can read it synchronously, before React re-renders.
    const positionRef = useRef<IToolboxPosition>(DEFAULT_TOOLBOX_POSITION);

    // The offset that was applied to the element by the last render. The toolbar is not offset while it is hidden.
    const appliedPositionRef = useRef<IToolboxPosition>(DEFAULT_TOOLBOX_POSITION);

    useLayoutEffect(() => {
        appliedPositionRef.current = enabled && visible ? positionRef.current : DEFAULT_TOOLBOX_POSITION;
    });

    /**
     * Updates the position, bailing out when the new position is the same as the current one. The drag handler runs for
     * every pointer move, so this avoids re-rendering the toolbar while the position is pinned to an edge.
     *
     * @param {IToolboxPosition} nextPosition - The new position.
     * @returns {void}
     */
    const updatePosition = useCallback((nextPosition: IToolboxPosition) => {
        positionRef.current = nextPosition;
        setPosition(prevPosition => prevPosition.x === nextPosition.x && prevPosition.y === nextPosition.y
            ? prevPosition
            : nextPosition);
    }, []);

    /**
     * Handles pointer down on the drag handle.
     *
     * @param {React.PointerEvent} e - The pointer down event.
     * @returns {void}
     */
    const onPointerDown = useCallback((e: React.PointerEvent) => {
        // Ignore secondary pointers, otherwise a second touch would reset the drag origin and make the toolbar jump.
        if (!enabled || e.button !== 0 || !containerRef.current || dragRef.current) {
            return;
        }

        e.preventDefault();
        e.stopPropagation();

        // Capture the pointer so the drag survives the pointer leaving the handle.
        const handle = e.currentTarget as HTMLElement;

        handle.setPointerCapture(e.pointerId);

        // preventDefault above stops the browser from focusing the handle, so do it explicitly to allow keyboard
        // movement right after grabbing it. preventScroll keeps focusing from scrolling the toolbar into view.
        handle.focus({ preventScroll: true });

        dragRef.current = {
            baseRect: getBaseRect(containerRef.current, appliedPositionRef.current),
            origin: positionRef.current,
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY
        };

        setIsDragging(true);

        // Keep the toolbar visible while it is being dragged.
        dispatch(setToolbarHovered(true));

        document.body.style.cursor = 'grabbing';
        document.body.style.userSelect = 'none';
    }, [ containerRef, dispatch, enabled ]);

    /**
     * Handles pointer moves while dragging.
     */
    const onPointerMove = useMemo(() => throttle((e: PointerEvent) => {
        const drag = dragRef.current;

        if (!drag || e.pointerId !== drag.pointerId) {
            return;
        }

        updatePosition(getToolboxPositionForPointer(drag, e.clientX, e.clientY, getViewport()));
    }, DRAG_THROTTLE_MS), [ updatePosition ]);

    /**
     * Stops dragging and stores the final toolbar position.
     *
     * @param {PointerEvent} e - The pointer up or cancel event.
     * @returns {void}
     */
    const stopDragging = useCallback((e: PointerEvent) => {
        const drag = dragRef.current;

        // Ignore events from other pointers, so that a second touch neither ends nor moves the drag.
        if (!drag || e.pointerId !== drag.pointerId) {
            return;
        }

        dragRef.current = null;
        onPointerMove.cancel();

        setIsDragging(false);
        clearDragStyles();

        if (e.type === 'pointerup') {
            updatePosition(getToolboxPositionForPointer(drag, e.clientX, e.clientY, getViewport()));

            // The pointer capture prevents mouseout from firing, so update the hover state here.
            const element = document.elementFromPoint(e.clientX, e.clientY);

            dispatch(setToolbarHovered(Boolean(element && containerRef.current?.contains(element))));
        } else {
            // A canceled drag or a lost pointer capture carries no meaningful pointer coordinates. Don't leave the
            // toolbar stuck in the hovered state, the next mouse event will update it again.
            dispatch(setToolbarHovered(false));
        }
    }, [ containerRef, dispatch, onPointerMove, updatePosition ]);

    /**
     * Moves the toolbar by the given offset, clamped to the viewport.
     *
     * @param {number} deltaX - The horizontal offset.
     * @param {number} deltaY - The vertical offset.
     * @returns {void}
     */
    const moveBy = useCallback((deltaX: number, deltaY: number) => {
        const element = containerRef.current;

        if (!element) {
            return;
        }

        updatePosition(clampToViewport(element, {
            x: positionRef.current.x + deltaX,
            y: positionRef.current.y + deltaY
        }, appliedPositionRef.current));
    }, [ containerRef, updatePosition ]);

    /**
     * Handles keyboard movement and resetting of the toolbar position.
     *
     * @param {React.KeyboardEvent} e - The key event.
     * @returns {void}
     */
    const onKeyDown = useCallback((e: React.KeyboardEvent) => {
        if (!enabled) {
            return;
        }

        const step = e.shiftKey ? KEYBOARD_FINE_MOVE_STEP : KEYBOARD_MOVE_STEP;

        switch (e.key) {
        case 'ArrowDown':
            moveBy(0, step);
            break;
        case 'ArrowLeft':
            moveBy(-step, 0);
            break;
        case 'ArrowRight':
            moveBy(step, 0);
            break;
        case 'ArrowUp':
            moveBy(0, -step);
            break;
        case 'Escape':
        case 'Home':
        case 'Enter':
        case ' ':
            updatePosition(DEFAULT_TOOLBOX_POSITION);
            break;
        default:
            return;
        }

        e.preventDefault();
        e.stopPropagation();
        dispatch(setToolbarHovered(true));
    }, [ dispatch, enabled, moveBy, updatePosition ]);

    /**
     * Resets the toolbar to its default position.
     *
     * @returns {void}
     */
    const onDoubleClick = useCallback(() => {
        enabled && updatePosition(DEFAULT_TOOLBOX_POSITION);
    }, [ enabled, updatePosition ]);

    useEffect(() => {
        document.addEventListener('pointermove', onPointerMove);
        document.addEventListener('pointerup', stopDragging);
        document.addEventListener('pointercancel', stopDragging);

        // If the browser takes the pointer capture away the drag would otherwise never end.
        document.addEventListener('lostpointercapture', stopDragging);

        return () => {
            document.removeEventListener('pointermove', onPointerMove);
            document.removeEventListener('pointerup', stopDragging);
            document.removeEventListener('pointercancel', stopDragging);
            document.removeEventListener('lostpointercapture', stopDragging);
            onPointerMove.cancel();
        };
    }, [ onPointerMove, stopDragging ]);

    useEffect(() => {
        if (!enabled) {
            // Disabling the feature while dragging would otherwise leave the drag state and the body styles behind.
            dragRef.current = null;
            onPointerMove.cancel();
            setIsDragging(false);
            clearDragStyles();
            updatePosition(DEFAULT_TOOLBOX_POSITION);
        }
    }, [ enabled, onPointerMove, updatePosition ]);

    useEffect(() => {
        const onResize = () => {
            const element = containerRef.current;

            if (!element) {
                return;
            }

            updatePosition(clampToViewport(element, positionRef.current, appliedPositionRef.current));
        };

        window.addEventListener('resize', onResize);

        return () => window.removeEventListener('resize', onResize);
    }, [ containerRef, updatePosition ]);

    useEffect(() => () => {
        clearDragStyles();
    }, []);

    return {
        isDragging,
        onDoubleClick,
        onKeyDown,
        onPointerDown,
        position
    };
}
