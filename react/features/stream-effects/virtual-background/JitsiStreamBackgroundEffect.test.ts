// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BackendType, DeviceTier } from './DeviceTierDetector';
import JitsiStreamBackgroundEffect from './JitsiStreamBackgroundEffect';

const mocks = vi.hoisted(() => {
    return {
        compositorDispose: vi.fn(),
        pipelineStop: vi.fn(() => Promise.resolve())
    };
});

vi.mock('../../virtual-background/logger', () => ({ default: { debug: vi.fn(), error: vi.fn() } }));
vi.mock('./compositor/WebGLCompositor', () => {
    return {
        default: class {
            dispose = mocks.compositorDispose;
            isAvailable = true;
        }
    };
});
vi.mock('./pipeline/InsertableStreamsPipeline', () => {
    return {
        default: class {
            static isSupported = () => true;
            start = (stream: MediaStream) => stream;
            stop = mocks.pipelineStop;
        }
    };
});

class MockWorker extends EventTarget {
    static instances: MockWorker[] = [];

    postMessage = vi.fn(() => {
        this.dispatchEvent(new MessageEvent('message', {
            data: { backend: BackendType.TFLITE, type: 'init_done' }
        }));
    });

    terminate = vi.fn();

    constructor() {
        super();
        MockWorker.instances.push(this);
    }
}

async function createEffect() {
    const effect = new JitsiStreamBackgroundEffect(undefined, { backgroundType: 'blur', blurValue: 25 } as any, {
        capabilities: {
            backend: BackendType.TFLITE,
            hardwareTier: DeviceTier.LOW,
            segHeight: 144,
            segWidth: 256,
            targetFps: 30,
            tier: DeviceTier.LOW
        },
        enableV2: true
    });

    await effect.init();

    return effect;
}

beforeEach(() => {
    vi.clearAllMocks();
    MockWorker.instances = [];
    vi.stubGlobal('Worker', MockWorker);
});

describe('JitsiStreamBackgroundEffect', () => {
    it('keeps the inference worker when the effect is stopped, so an unmute does not load it again', async () => {
        const effect = await createEffect();

        effect.startEffect({} as MediaStream);
        effect.stopEffect();
        effect.startEffect({} as MediaStream);
        await effect.initPromise;

        expect(MockWorker.instances).toHaveLength(1);
        expect(MockWorker.instances[0].terminate).not.toHaveBeenCalled();
        expect(mocks.compositorDispose).not.toHaveBeenCalled();
    });

    it('terminates the inference worker and releases the compositor when it is disposed', async () => {
        const effect = await createEffect();

        effect.startEffect({} as MediaStream);
        effect.dispose();

        expect(mocks.pipelineStop).toHaveBeenCalledTimes(1);
        expect(MockWorker.instances[0].terminate).toHaveBeenCalledTimes(1);
        expect(mocks.compositorDispose).toHaveBeenCalledTimes(1);
    });

    it('exposes the background it draws on both engines', async () => {
        const v2 = await createEffect();
        const v1 = new JitsiStreamBackgroundEffect({}, { backgroundType: 'blur', blurValue: 8 } as any);

        expect(v2.virtualBackground).toEqual({ backgroundType: 'blur', blurValue: 25 });
        expect(v1.virtualBackground).toEqual({ backgroundType: 'blur', blurValue: 8 });
    });

    it('can be disposed more than once', async () => {
        const effect = await createEffect();

        effect.dispose();
        effect.dispose();

        expect(MockWorker.instances[0].terminate).toHaveBeenCalledTimes(1);
    });
});
