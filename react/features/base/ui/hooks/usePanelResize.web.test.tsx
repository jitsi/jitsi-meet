// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { dispatchMock, setIsResizingMock } = vi.hoisted(() => ({
    dispatchMock: vi.fn(),
    setIsResizingMock: vi.fn((isResizing: boolean) => ({
        isResizing,
        type: 'SET_IS_RESIZING'
    }))
}));

vi.mock('react-redux', () => ({
    useDispatch: () => dispatchMock
}));

import usePanelResize from './usePanelResize.web';

function TestComponent() {
    const { onDragHandlePointerDown } = usePanelResize({
        edge: 'left',
        maxWidth: 500,
        minWidth: 200,
        setIsResizing: setIsResizingMock,
        setWidth: vi.fn(),
        width: 300
    });

    return (
        <div
            data-testid = 'handle'
            onPointerDown = { onDragHandlePointerDown } />
    );
}

describe('usePanelResize', () => {
    let container: HTMLDivElement;
    let root: Root | null;

    beforeEach(() => {
        dispatchMock.mockClear();
        setIsResizingMock.mockClear();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
    });

    afterEach(() => {
        if (root) {
            flushSync(() => {
                root?.unmount();
            });
            root = null;
        }
        container.remove();
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
    });

    it('resets document.body styles and isResizing on unmount during drag', () => {
        flushSync(() => {
            root?.render(<TestComponent />);
        });

        const handle = container.querySelector('[data-testid="handle"]') as HTMLDivElement;

        flushSync(() => {
            handle.dispatchEvent(new PointerEvent('pointerdown', {
                bubbles: true,
                clientX: 100
            }));
        });

        expect(document.body.style.cursor).toBe('col-resize');
        expect(document.body.style.userSelect).toBe('none');
        expect(setIsResizingMock).toHaveBeenLastCalledWith(true);

        flushSync(() => {
            root?.unmount();
        });
        root = null;

        expect(document.body.style.cursor).toBe('');
        expect(document.body.style.userSelect).toBe('');
        expect(setIsResizingMock).toHaveBeenLastCalledWith(false);
        expect(dispatchMock).toHaveBeenLastCalledWith({
            isResizing: false,
            type: 'SET_IS_RESIZING'
        });
    });

    it('does not reset document.body styles on unmount when no drag happened', () => {
        document.body.style.cursor = 'wait';

        flushSync(() => {
            root?.render(<TestComponent />);
        });

        flushSync(() => {
            root?.unmount();
        });
        root = null;

        expect(document.body.style.cursor).toBe('wait');
        expect(setIsResizingMock).not.toHaveBeenCalled();
    });

    it('resets document.body styles and isResizing on pointerup', () => {
        flushSync(() => {
            root?.render(<TestComponent />);
        });

        const handle = container.querySelector('[data-testid="handle"]') as HTMLDivElement;

        flushSync(() => {
            handle.dispatchEvent(new PointerEvent('pointerdown', {
                bubbles: true,
                clientX: 100
            }));
        });

        expect(document.body.style.cursor).toBe('col-resize');
        expect(document.body.style.userSelect).toBe('none');

        flushSync(() => {
            document.dispatchEvent(new PointerEvent('pointerup', {
                bubbles: true
            }));
        });

        expect(document.body.style.cursor).toBe('');
        expect(document.body.style.userSelect).toBe('');
        expect(setIsResizingMock).toHaveBeenLastCalledWith(false);
    });

    it('resets document.body styles and isResizing on pointercancel', () => {
        flushSync(() => {
            root?.render(<TestComponent />);
        });

        const handle = container.querySelector('[data-testid="handle"]') as HTMLDivElement;

        flushSync(() => {
            handle.dispatchEvent(new PointerEvent('pointerdown', {
                bubbles: true,
                clientX: 100
            }));
        });

        expect(document.body.style.cursor).toBe('col-resize');
        expect(document.body.style.userSelect).toBe('none');

        flushSync(() => {
            document.dispatchEvent(new PointerEvent('pointercancel', {
                bubbles: true
            }));
        });

        expect(document.body.style.cursor).toBe('');
        expect(document.body.style.userSelect).toBe('');
        expect(setIsResizingMock).toHaveBeenLastCalledWith(false);
    });
});
