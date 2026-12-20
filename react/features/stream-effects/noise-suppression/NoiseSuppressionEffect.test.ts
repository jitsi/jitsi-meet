import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../base/util/helpers', () => ({ getBaseUrl: () => '' }));
vi.mock('./logger', () => ({
    default: {
        error: vi.fn(),
        info: vi.fn()
    }
}));

/**
 * An audio node of the fake audio context, which keeps track of the nodes it is connected to.
 */
class FakeNode {
    connections: FakeNode[] = [];

    /**
     * Connects this node to another one.
     *
     * @param {FakeNode} node - The node to connect to.
     * @returns {FakeNode}
     */
    connect(node: FakeNode) {
        this.connections.push(node);

        return node;
    }

    /**
     * Disconnects this node from all the nodes it is connected to.
     *
     * @returns {void}
     */
    disconnect() {
        this.connections = [];
    }
}

/**
 * The noise suppressor worklet node.
 */
class FakeWorkletNode extends FakeNode {
    static instances: FakeWorkletNode[] = [];

    port = { close: vi.fn() };

    /**
     * Keeps the instance the effect created.
     */
    constructor() {
        super();
        FakeWorkletNode.instances.push(this);
    }
}

/**
 * The node the effect connects its filter to, whose stream replaces the one of the track.
 */
class FakeDestinationNode extends FakeNode {
    stream = createStream();
}

let workletLoaded: Promise<void>;
let releaseWorklet: () => void;
let sources: FakeNode[];
let destinations: FakeDestinationNode[];

/**
 * The audio context of the effect. The noise suppressor worklet is loaded once the test calls releaseWorklet.
 */
class FakeAudioContext {
    audioWorklet = {
        addModule: () => workletLoaded
    };

    /**
     * Creates the node through which the microphone enters the audio graph.
     *
     * @returns {FakeNode}
     */
    createMediaStreamSource() {
        const source = new FakeNode();

        sources.push(source);

        return source;
    }

    /**
     * Creates the node the filter is connected to.
     *
     * @returns {FakeDestinationNode}
     */
    createMediaStreamDestination() {
        const destination = new FakeDestinationNode();

        destinations.push(destination);

        return destination;
    }

    /**
     * Resumes the audio processing.
     *
     * @returns {Promise<void>}
     */
    resume() {
        return Promise.resolve();
    }

    /**
     * Suspends the audio processing.
     *
     * @returns {Promise<void>}
     */
    suspend() {
        return Promise.resolve();
    }
}

/**
 * Creates a stream with one audio track.
 *
 * @returns {MediaStream}
 */
function createStream() {
    const track = { enabled: true };

    return { getAudioTracks: () => [ track ] } as unknown as MediaStream;
}

/**
 * Loads the noise suppressor worklet, and lets the effect go on with what was waiting for it.
 *
 * @returns {Promise<void>}
 */
async function loadWorklet() {
    releaseWorklet();
    await new Promise(resolve => setTimeout(resolve));
}

/**
 * Imports the effect afresh, as the audio context is kept in the module.
 *
 * @returns {Promise<Object>}
 */
function importEffect() {
    return import('./NoiseSuppressionEffect');
}

describe('NoiseSuppressionEffect', () => {
    beforeEach(() => {
        vi.resetModules();
        vi.stubGlobal('AudioContext', FakeAudioContext);
        vi.stubGlobal('AudioWorkletNode', FakeWorkletNode);
        FakeWorkletNode.instances = [];
        workletLoaded = new Promise(resolve => {
            releaseWorklet = resolve;
        });
        sources = [];
        destinations = [];
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('filters the microphone once the worklet is loaded', async () => {
        const { NoiseSuppressionEffect } = await importEffect();
        const effect = new NoiseSuppressionEffect();

        effect.startEffect(createStream());
        await loadWorklet();

        const [ filter ] = FakeWorkletNode.instances;

        expect(sources[0].connections).toEqual([ filter ]);
        expect(filter.connections).toEqual([ destinations[0] ]);

        effect.stopEffect();

        expect(sources[0].connections).toEqual([]);
        expect(filter.connections).toEqual([]);
        expect(filter.port.close).toHaveBeenCalled();
    });

    it('does not connect a filter which is ready only after the effect was stopped', async () => {
        const { NoiseSuppressionEffect } = await importEffect();
        const effect = new NoiseSuppressionEffect();

        effect.startEffect(createStream());
        effect.stopEffect();
        await loadWorklet();

        const [ filter ] = FakeWorkletNode.instances;

        expect(filter).toBeDefined();
        expect(sources[0].connections).toEqual([]);
        expect(filter.connections).toEqual([]);
        expect(filter.port.close).toHaveBeenCalled();
    });

    it('connects only the filter of the current run when restarted before the worklet is loaded', async () => {
        const { NoiseSuppressionEffect } = await importEffect();
        const effect = new NoiseSuppressionEffect();

        effect.startEffect(createStream());
        effect.stopEffect();
        effect.startEffect(createStream());
        await loadWorklet();

        const [ stoppedFilter, filter ] = FakeWorkletNode.instances;

        expect(sources[0].connections).toEqual([]);
        expect(stoppedFilter.connections).toEqual([]);
        expect(stoppedFilter.port.close).toHaveBeenCalled();
        expect(sources[1].connections).toEqual([ filter ]);
        expect(filter.connections).toEqual([ destinations[1] ]);

        effect.stopEffect();

        expect(sources[1].connections).toEqual([]);
        expect(filter.connections).toEqual([]);
        expect(filter.port.close).toHaveBeenCalled();
    });

    it('does not throw when stopEffect is called before startEffect', async () => {
        const { NoiseSuppressionEffect } = await importEffect();
        const effect = new NoiseSuppressionEffect();

        expect(() => effect.stopEffect()).not.toThrow();
    });
});
