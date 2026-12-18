// @vitest-environment jsdom

import React from 'react';
import { flushSync } from 'react-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderHookWithStore, unmountRenderedHooks } from '../base/redux/testUtils.web';

import useToolboxDrag from './useToolboxDrag.web';

vi.mock('./actions.web', () => ({
    setToolbarHovered: (hovered: boolean) => ({
        hovered,
        type: 'SET_TOOLBAR_HOVERED'
    })
}));

const VIEWPORT = {
    height: 800,
    width: 1000
};

const BASE_RECT = {
    bottom: 700,
    left: 400,
    right: 600,
    top: 650
};

let applied: { x: number; y: number; };
let element: HTMLDivElement;

/**
 * Returns a keyboard event for the given key.
 *
 * @param {string} key - The key.
 * @returns {React.KeyboardEvent}
 */
function keyEvent(key: string) {
    return {
        key,
        preventDefault: vi.fn(),
        shiftKey: false,
        stopPropagation: vi.fn()
    } as unknown as React.KeyboardEvent;
}

beforeEach(() => {
    Object.defineProperty(window, 'innerHeight', {
        configurable: true,
        value: VIEWPORT.height
    });
    Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        value: VIEWPORT.width
    });

    applied = { x: 0, y: 0 };
    element = document.createElement('div');

    // Mimic a browser: the measured box includes the offset applied to the element.
    element.getBoundingClientRect = () => ({
        bottom: BASE_RECT.bottom + applied.y,
        height: BASE_RECT.bottom - BASE_RECT.top,
        left: BASE_RECT.left + applied.x,
        right: BASE_RECT.right + applied.x,
        top: BASE_RECT.top + applied.y,
        width: BASE_RECT.right - BASE_RECT.left,
        x: BASE_RECT.left + applied.x,
        y: BASE_RECT.top + applied.y
    } as DOMRect);
});

afterEach(unmountRenderedHooks);

describe('useToolboxDrag', () => {
    it('clamps keyboard movement using the offset applied to the element', () => {
        const containerRef = { current: element } as React.RefObject<HTMLDivElement | null>;
        const { result } = renderHookWithStore(
            () => useToolboxDrag({
                containerRef,
                enabled: true,
                visible: true
            }),
            {}
        );

        /**
         * Presses the given key and keeps the mocked box in sync with the applied position.
         *
         * @param {string} key - The key.
         * @returns {void}
         */
        function press(key: string) {
            flushSync(() => result.value?.onKeyDown(keyEvent(key)));
            applied = result.value?.position ?? applied;
        }

        // The largest offset that keeps the right edge 8px inside the viewport is 392.
        for (let i = 0; i < 39; i++) {
            press('ArrowRight');
        }

        expect(result.value?.position).toEqual({ x: 390, y: 0 });

        press('ArrowRight');

        expect(result.value?.position).toEqual({ x: 392, y: 0 });
    });
});
