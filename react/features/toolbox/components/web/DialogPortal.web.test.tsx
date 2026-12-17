// @vitest-environment happy-dom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import DialogPortal from './DialogPortal';

vi.mock('react-redux', () => {
    return { useSelector: () => 0 };
});

vi.mock('../../constants', () => {
    return { ZINDEX_DIALOG_PORTAL: 1 };
});

vi.mock('../../../base/config/functions.any', () => {
    return { debounce: (fn: Function, wait: number) => {
        let timer: any;

        return (...args: any[]) => {
            clearTimeout(timer);
            timer = setTimeout(() => fn(...args), wait);
        };
    } };
});

let resize: ((entries: any[]) => void) | undefined;

class StubResizeObserver {
    constructor(callback: (entries: any[]) => void) {
        resize = callback;
    }

    observe() { /* no-op */ }
    unobserve() { /* no-op */ }
    disconnect() { /* no-op */ }
}

describe('DialogPortal', () => {
    let container: HTMLDivElement;
    let onVisible: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
        (globalThis as any).ResizeObserver = StubResizeObserver;
        vi.useFakeTimers();
        resize = undefined;
        onVisible = vi.fn();
        container = document.createElement('div');
        document.body.appendChild(container);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    const mount = () => {
        const root = createRoot(container);

        act(() => {
            root.render(
                <DialogPortal onVisible = { onVisible }>
                    <div>content</div>
                </DialogPortal>
            );
        });

        return root;
    };

    const observeASize = () => act(() => {
        resize?.([ { contentRect: { width: 10,
            height: 10 } } ]);
        vi.advanceTimersByTime(20);
    });

    it('reports the portal visible once the size has settled', () => {
        mount();
        observeASize();

        act(() => {
            vi.advanceTimersByTime(100);
        });

        expect(onVisible).toHaveBeenCalled();
    });

    it('does not report visible after it has been unmounted', () => {
        const root = mount();

        observeASize();
        act(() => {
            root.unmount();
        });
        act(() => {
            vi.advanceTimersByTime(500);
        });

        expect(onVisible).not.toHaveBeenCalled();
    });

    it('does not report visible when it is unmounted while the resize is still debounced', () => {
        const root = mount();

        act(() => {
            resize?.([ { contentRect: { width: 10,
                height: 10 } } ]);
            vi.advanceTimersByTime(10);
        });
        act(() => {
            root.unmount();
        });
        act(() => {
            vi.advanceTimersByTime(500);
        });

        expect(onVisible).not.toHaveBeenCalled();
    });
});
