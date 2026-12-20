// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ListItem from './ListItem';

vi.mock('../../../environment/utils', () => {
    return {
        isMobileBrowser: () => true
    };
});

/**
 * Dispatches a touch event on the given element.
 *
 * @param {Element} element - The element which is touched.
 * @param {string} type - The type of the touch event.
 * @returns {void}
 */
function touch(element: Element, type: string) {
    const event = new Event(type, { bubbles: true });

    Object.defineProperty(event, 'touches', { value: [ { target: element } ] });
    element.dispatchEvent(event);
}

describe('ListItem', () => {
    let container: HTMLDivElement;
    let root: Root;
    let onLongPress: Mock<(target?: EventTarget) => void>;

    /**
     * Renders the list item.
     *
     * @param {boolean} isHighlighted - Whether the item is highlighted.
     * @returns {HTMLElement}
     */
    function render(isHighlighted: boolean) {
        flushSync(() => {
            root.render(
                <ListItem
                    actions = { null }
                    defaultName = 'Room 1'
                    icon = { null }
                    isHighlighted = { isHighlighted }
                    onLongPress = { onLongPress }
                    textChildren = 'Room 1'
                    trigger = 'hover' />
            );
        });

        return container.querySelector('[role="listitem"]') as HTMLElement;
    }

    beforeEach(() => {
        vi.useFakeTimers();
        onLongPress = vi.fn();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        root.unmount();
        container.remove();
        vi.useRealTimers();
    });

    it('calls onLongPress when the touch is held', () => {
        touch(render(false), 'touchstart');
        vi.advanceTimersByTime(600);

        expect(onLongPress).toHaveBeenCalledTimes(1);
    });

    it('cancels the long press when the touch ends after a re-render', () => {
        touch(render(false), 'touchstart');
        touch(render(true), 'touchend');
        vi.advanceTimersByTime(600);

        expect(onLongPress).not.toHaveBeenCalled();
    });

    it('cancels the long press when the touch moves after a re-render', () => {
        touch(render(false), 'touchstart');
        touch(render(true), 'touchmove');
        vi.advanceTimersByTime(600);

        expect(onLongPress).not.toHaveBeenCalled();
    });

    it('cancels the long press when the item is removed', () => {
        touch(render(false), 'touchstart');
        root.unmount();
        root = createRoot(container);
        vi.advanceTimersByTime(600);

        expect(onLongPress).not.toHaveBeenCalled();
    });
});
