import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IStore } from '../../../app/types';

import LocalRecordingManager from './LocalRecordingManager.web';

const mocks = vi.hoisted(() => ({
    ebmlMakeMetadataSeekable: vi.fn((_metadatas: unknown, duration: number) => new Uint8Array([ duration & 0xff ]).buffer),
    getLocalTrack: vi.fn(),
    getRoomName: vi.fn(() => 'test-room'),
    getTrackState: vi.fn(() => ({})),
    isEmbedded: vi.fn(() => false),
    isMobileBrowser: vi.fn(() => false),
    loggerError: vi.fn(),
    showErrorNotification: vi.fn((props: unknown) => ({
        type: 'SHOW_ERROR_NOTIFICATION',
        props
    })),
    stopLocalVideoRecording: vi.fn(() => ({
        type: 'STOP_LOCAL_VIDEO_RECORDING'
    }))
}));

vi.mock('ts-ebml/dist/EBML.min.js', () => ({
    Decoder: class {
        decode() {
            return [ {} ];
        }
    },
    Reader: class {
        drop_default_duration = false;
        logging = false;
        metadataSize = 1;
        metadatas = [];
        read() {} // eslint-disable-line @typescript-eslint/no-empty-function
        stop() {} // eslint-disable-line @typescript-eslint/no-empty-function
    },
    tools: {
        makeMetadataSeekable: mocks.ebmlMakeMetadataSeekable
    }
}));

vi.mock('uuid', () => ({
    v4: () => 'test-tab-id'
}));

vi.mock('../../../base/conference/functions', () => ({
    getRoomName: mocks.getRoomName
}));

vi.mock('../../../base/environment/utils', () => ({
    isMobileBrowser: mocks.isMobileBrowser
}));

vi.mock('../../../base/lib-jitsi-meet', () => ({
    browser: {
        isChromiumBased: () => true,
        isElectron: () => false,
        isReactNative: () => false
    }
}));

vi.mock('../../../base/tracks/functions', () => ({
    getLocalTrack: mocks.getLocalTrack,
    getTrackState: mocks.getTrackState
}));

vi.mock('../../../base/util/embedUtils', () => ({
    isEmbedded: mocks.isEmbedded
}));

vi.mock('../../../notifications/actions', () => ({
    showErrorNotification: mocks.showErrorNotification
}));

vi.mock('../../actions.any', () => ({
    stopLocalVideoRecording: mocks.stopLocalVideoRecording
}));

vi.mock('../../logger', () => ({
    default: {
        error: mocks.loggerError
    }
}));

type EventListenerFn = (event: any) => void;

class FakeTrack {
    captureHandle: { handle: string; } | undefined;
    displaySurface: string;
    readyState = 'live';
    stop = vi.fn();

    constructor(displaySurface = 'browser', handle = 'JitsiMeet-test-tab-id') {
        this.displaySurface = displaySurface;
        this.captureHandle = { handle };
    }

    clone() {
        return new FakeTrack(this.displaySurface, this.captureHandle?.handle);
    }

    getCaptureHandle() {
        return this.captureHandle;
    }

    getSettings() {
        return { displaySurface: this.displaySurface };
    }
}

class FakeMediaStream {
    private listeners: Record<string, EventListenerFn[]> = {};
    private tracks: FakeTrack[];

    constructor(tracks: FakeTrack[] = []) {
        this.tracks = tracks;
    }

    addEventListener(type: string, listener: EventListenerFn) {
        this.listeners[type] = this.listeners[type] || [];
        this.listeners[type].push(listener);
    }

    getAudioTracks() {
        return this.tracks;
    }

    getTracks() {
        return this.tracks;
    }

    getVideoTracks() {
        return this.tracks;
    }
}

class FakeMediaRecorder {
    static instances: FakeMediaRecorder[] = [];
    static isTypeSupported = vi.fn(() => true);

    private listeners: Record<string, EventListenerFn[]> = {};

    start = vi.fn(() => {
        this.emit('start', {});
    });

    stop = vi.fn(() => {
        this.emit('stop', {});
    });

    constructor() {
        FakeMediaRecorder.instances.push(this);
    }

    addEventListener(type: string, listener: EventListenerFn) {
        this.listeners[type] = this.listeners[type] || [];
        this.listeners[type].push(listener);
    }

    emit(type: string, event: any) {
        for (const listener of this.listeners[type] || []) {
            listener(event);
        }
    }
}

interface IFakeWritableStream {
    abort: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
    seek: ReturnType<typeof vi.fn>;
    write: ReturnType<typeof vi.fn>;
}

function createFakeWritableStream(): IFakeWritableStream {
    return {
        abort: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
        seek: vi.fn().mockResolvedValue(undefined),
        write: vi.fn().mockResolvedValue(undefined)
    };
}

function createDeferred<T = void>() {
    let resolve!: (value: T | PromiseLike<T>) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });

    return {
        promise,
        reject,
        resolve
    };
}

async function flushMicrotasks(iterations = 10) {
    for (let i = 0; i < iterations; i++) {
        await Promise.resolve();
    }
}

describe('LocalRecordingManager', () => {
    let audioContexts: Array<{ close: ReturnType<typeof vi.fn>; }>;
    let dispatch: ReturnType<typeof vi.fn>;
    let getDisplayMedia: ReturnType<typeof vi.fn>;
    let showSaveFilePicker: ReturnType<typeof vi.fn>;
    let store: IStore;
    let writableStream: IFakeWritableStream;

    beforeEach(() => {
        vi.clearAllMocks();
        FakeMediaRecorder.instances = [];
        audioContexts = [];

        dispatch = vi.fn();
        store = {
            dispatch,
            getState: () => ({} as any)
        } as unknown as IStore;

        writableStream = createFakeWritableStream();
        showSaveFilePicker = vi.fn().mockResolvedValue({
            createWritable: vi.fn().mockResolvedValue(writableStream)
        });

        const gdmTrack = new FakeTrack();
        const gdmStream = new FakeMediaStream([ gdmTrack ]);

        getDisplayMedia = vi.fn().mockResolvedValue(gdmStream);

        vi.stubGlobal('window', {
            showSaveFilePicker
        });
        vi.stubGlobal('navigator', {
            mediaDevices: {
                getDisplayMedia,
                setCaptureHandleConfig: vi.fn()
            }
        });
        vi.stubGlobal('MediaStream', FakeMediaStream);
        vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
        vi.stubGlobal('AudioContext', class {
            close = vi.fn().mockResolvedValue(undefined);

            constructor() {
                audioContexts.push(this);
            }

            createMediaStreamDestination() {
                return {
                    stream: new FakeMediaStream([ new FakeTrack() ])
                };
            }

            createMediaStreamSource() {
                return {
                    connect: vi.fn()
                };
            }
        });
    });

    afterEach(async () => {
        if (LocalRecordingManager.isRecordingLocally()) {
            LocalRecordingManager.stopLocalRecording();
            await flushMicrotasks();
        }
        vi.unstubAllGlobals();
    });

    it('cleans up media resources and aborts writable stream on failed start', async () => {
        const wrongTrack = new FakeTrack('window', 'other-handle');
        const gdmStream = new FakeMediaStream([ wrongTrack ]);

        getDisplayMedia.mockResolvedValueOnce(gdmStream);

        await expect(LocalRecordingManager.startLocalRecording(store, false))
            .rejects.toThrow('WrongSurfaceSelected');

        expect(wrongTrack.stop).toHaveBeenCalledTimes(1);
        expect(writableStream.abort).toHaveBeenCalledTimes(1);
        expect(LocalRecordingManager.isRecordingLocally()).toBe(false);
        expect(LocalRecordingManager.recorder).toBeUndefined();
        expect(LocalRecordingManager.stream).toBeUndefined();
    });

    it('cleans up audio context and aborts writable stream when no audio track is found', async () => {
        const videoTrack = new FakeTrack();
        const gdmStream = new FakeMediaStream([ videoTrack ]);

        gdmStream.getAudioTracks = () => [];
        getDisplayMedia.mockResolvedValueOnce(gdmStream);

        await expect(LocalRecordingManager.startLocalRecording(store, false))
            .rejects.toThrow('NoAudioTrackFound');

        expect(videoTrack.stop).toHaveBeenCalledTimes(1);
        expect(audioContexts[0].close).toHaveBeenCalledTimes(1);
        expect(writableStream.abort).toHaveBeenCalledTimes(1);
        expect(LocalRecordingManager.isRecordingLocally()).toBe(false);
    });

    it('stops recording, notifies user, and aborts file on chunk write failure', async () => {
        writableStream.write.mockRejectedValueOnce(new Error('disk full'));

        await LocalRecordingManager.startLocalRecording(store, false);
        const recorder = FakeMediaRecorder.instances[0];
        const chunk = new Blob([ new Uint8Array([ 1, 2, 3, 4 ]) ], { type: 'video/webm' });

        recorder.emit('dataavailable', { data: chunk });
        await flushMicrotasks();

        expect(mocks.showErrorNotification).toHaveBeenCalledWith({
            descriptionKey: 'recording.error',
            titleKey: 'dialog.recording'
        });
        expect(mocks.stopLocalVideoRecording).toHaveBeenCalledTimes(1);
        expect(dispatch).toHaveBeenCalledTimes(2);

        // Subsequent chunks are ignored after write failure.
        recorder.emit('dataavailable', { data: chunk });
        await flushMicrotasks();
        expect(writableStream.write).toHaveBeenCalledTimes(1);

        LocalRecordingManager.stopLocalRecording();
        await flushMicrotasks();

        expect(writableStream.abort).toHaveBeenCalledTimes(1);
        expect(writableStream.close).not.toHaveBeenCalled();
        expect(LocalRecordingManager.isRecordingLocally()).toBe(false);
    });

    it('notifies user and aborts stream if header rewrite or close fails on stop', async () => {
        writableStream.close.mockRejectedValueOnce(new Error('close failed'));

        await LocalRecordingManager.startLocalRecording(store, false);
        const recorder = FakeMediaRecorder.instances[0];
        const chunk = new Blob([ new Uint8Array([ 1, 2, 3, 4 ]) ], { type: 'video/webm' });

        recorder.emit('dataavailable', { data: chunk });
        await flushMicrotasks();

        LocalRecordingManager.stopLocalRecording();
        await flushMicrotasks();

        expect(mocks.loggerError).toHaveBeenCalledWith(
            'Error while writing to the local recording file',
            expect.any(Error)
        );
        expect(mocks.showErrorNotification).toHaveBeenCalledWith({
            descriptionKey: 'recording.error',
            titleKey: 'dialog.recording'
        });
        expect(writableStream.abort).toHaveBeenCalledTimes(1);
    });

    it('rejects a second start while recording is in progress without disrupting the active recording', async () => {
        await LocalRecordingManager.startLocalRecording(store, false);
        const activeRecorder = FakeMediaRecorder.instances[0];
        const activeStream = LocalRecordingManager.stream as unknown as FakeMediaStream;
        const activeTracks = activeStream.getTracks();

        const firstChunk = new Blob([ new Uint8Array([ 1, 2, 3, 4 ]) ], { type: 'video/webm' });

        activeRecorder.emit('dataavailable', { data: firstChunk });
        await flushMicrotasks();

        await expect(LocalRecordingManager.startLocalRecording(store, false))
            .rejects.toThrow('LocalRecordingAlreadyInProgress');

        expect(showSaveFilePicker).toHaveBeenCalledTimes(1);
        expect(LocalRecordingManager.isRecordingLocally()).toBe(true);
        expect(LocalRecordingManager.recorder).toBe(activeRecorder);
        activeTracks.forEach(track => expect(track.stop).not.toHaveBeenCalled());

        // Active recording continues and finishes cleanly.
        const secondChunk = new Blob([ new Uint8Array([ 5, 6, 7, 8 ]) ], { type: 'video/webm' });

        activeRecorder.emit('dataavailable', { data: secondChunk });
        await flushMicrotasks();

        LocalRecordingManager.stopLocalRecording();
        await flushMicrotasks();

        expect(writableStream.seek).toHaveBeenCalledWith(0);
        expect(writableStream.write).toHaveBeenCalledTimes(3);
        expect(writableStream.close).toHaveBeenCalledTimes(1);
        expect(writableStream.abort).not.toHaveBeenCalled();
        expect(LocalRecordingManager.isRecordingLocally()).toBe(false);
    });

    it('isolates file state per recording when a second recording starts while the first is still closing', async () => {
        const firstClose = createDeferred();
        const firstWritable = createFakeWritableStream();

        firstWritable.close.mockReturnValueOnce(firstClose.promise);

        const secondWritable = createFakeWritableStream();

        showSaveFilePicker
            .mockResolvedValueOnce({ createWritable: vi.fn().mockResolvedValue(firstWritable) })
            .mockResolvedValueOnce({ createWritable: vi.fn().mockResolvedValue(secondWritable) });

        // Start and stop first recording (its close() remains pending).
        await LocalRecordingManager.startLocalRecording(store, false);
        const firstRecorder = FakeMediaRecorder.instances[0];
        const chunk1 = new Blob([ new Uint8Array([ 1, 2, 3 ]) ], { type: 'video/webm' });

        firstRecorder.emit('dataavailable', { data: chunk1 });
        await flushMicrotasks();

        LocalRecordingManager.stopLocalRecording();
        await flushMicrotasks();

        // Start second recording before firstWritable.close() resolves.
        await LocalRecordingManager.startLocalRecording(store, false);
        const secondRecorder = FakeMediaRecorder.instances[1];
        const chunk2 = new Blob([ new Uint8Array([ 4, 5, 6 ]) ], { type: 'video/webm' });

        secondRecorder.emit('dataavailable', { data: chunk2 });
        await flushMicrotasks();

        // Finish closing the first recording; it must not clear the second recording's firstChunk.
        firstClose.resolve();
        await flushMicrotasks();

        LocalRecordingManager.stopLocalRecording();
        await flushMicrotasks();

        expect(firstWritable.seek).toHaveBeenCalledWith(0);
        expect(firstWritable.write).toHaveBeenCalledTimes(2);
        expect(secondWritable.seek).toHaveBeenCalledWith(0);
        expect(secondWritable.write).toHaveBeenCalledTimes(2);
        expect(secondWritable.close).toHaveBeenCalledTimes(1);
    });
});
