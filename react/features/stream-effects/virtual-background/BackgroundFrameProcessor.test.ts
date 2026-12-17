// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

const { backendInitMock } = vi.hoisted(() => ({
    backendInitMock: vi.fn(() => new Promise<void>(resolve => setTimeout(resolve, 10)))
}));

vi.mock('./WebGLCompositor', () => ({
    WebGLCompositor: class {
        dispose = vi.fn();
    }
}));

vi.mock('./InferenceBackend', () => ({
    createInferenceBackend: () => ({
        dispose: vi.fn(),
        init: backendInitMock,
        segment: vi.fn()
    })
}));

import BackgroundFrameProcessor from './BackgroundFrameProcessor';

describe('BackgroundFrameProcessor', () => {
    it('deduplicates concurrent init() calls', async () => {
        const processor = new BackgroundFrameProcessor({
            backend: {
                capabilities: { backend: 'tflite' },
                dispose: vi.fn(),
                init: backendInitMock,
                segment: vi.fn()
            } as never,
            virtualBackground: {
                backgroundType: 'blur',
                blurValue: 25
            }
        } as never);

        await Promise.all([ processor.init(), processor.init() ]);

        expect(backendInitMock).toHaveBeenCalledTimes(1);
    });
});
