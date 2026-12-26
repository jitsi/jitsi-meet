import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState, IStore } from '../../../app/types';

import LocalRecordingManager from './LocalRecordingManager.web';

const mocks = vi.hoisted(() => ({
    ebml: {
        default: undefined, // As in the real library. Vitest throws on exports missing from a mock.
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
            makeMetadataSeekable: vi.fn((_metadatas: unknown, duration: number) =>
                new Uint8Array([ duration & 0xff ]).buffer)
        }
    },
    getRoomName: vi.fn(() => 'test-room'),
    isEmbedded: vi.fn(() => false),
    isMobileBrowser: vi.fn(() => false),
    loggerError: vi.fn(),
    loggerWarn: vi.fn(),
    showErrorNotification: vi.fn((props: unknown) => ({
        type: 'SHOW_ERROR_NOTIFICATION',
        props
    })),
    stopLocalVideoRecording: vi.fn(() => ({
        type: 'STOP_LOCAL_VIDEO_RECORDING'
    }))
}));

vi.mock('ts-ebml/dist/EBML.min.js', () => mocks.ebml);

vi.mock('uuid', () => ({
    v4: () => 'test-tab-id'
}));

vi.mock('../../../base/conference/functions', () => ({
    getRoomName: mocks.getRoomName
}));

// Keep the import graph of the real track functions away from i18n, which needs a browser.
vi.mock('../../../base/config/functions.any', () => ({
    getSsrcRewritingFeatureFlag: () => true
}));

vi.mock('../../../base/environment/utils', () => ({
    isMobileBrowser: mocks.isMobileBrowser
}));

vi.mock('../../../base/lib-jitsi-meet', () => ({
    JitsiTrackErrors: {},
    browser: {
        isChromiumBased: () => true,
        isElectron: () => false,
        isReactNative: () => false
    }
}));

vi.mock('../../../base/media/actions', () => ({
    gumPending: vi.fn()
}));

vi.mock('../../../base/participants/functions', () => ({}));

vi.mock('../../../base/tracks/functions', () => import('../../../base/tracks/functions.any'));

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
        error: mocks.loggerError,
        warn: mocks.loggerWarn
    }
}));

type EventListenerFn = (event: any) => void;

/**
 * The parts of MediaStreamTrack the recording relies on. As in a browser, a clone has its own enabled flag and ends on
 * its own.
 */
class FakeTrack {
    captureHandle: { handle: string; } | undefined;
    displaySurface: string;
    enabled = true;
    kind: string;
    label: string;
    readyState = 'live';
    stop = vi.fn(() => {
        this.readyState = 'ended';
    });

    constructor(kind = 'video', label = '', displaySurface = 'browser', handle = 'JitsiMeet-test-tab-id') {
        this.kind = kind;
        this.label = label;
        this.displaySurface = displaySurface;
        this.captureHandle = { handle };
    }

    clone() {
        const clone = new FakeTrack(this.kind, this.label, this.displaySurface, this.captureHandle?.handle);

        clone.enabled = this.enabled;

        return clone;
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
        return this.tracks.filter(t => t.kind === 'audio');
    }

    getTracks() {
        return this.tracks;
    }

    getVideoTracks() {
        return this.tracks.filter(t => t.kind === 'video');
    }
}

/**
 * The output track of a mixer, knowing the tracks which are connected to it.
 */
class FakeMixedTrack extends FakeTrack {
    inputs: FakeTrack[] = [];

    /**
     * Whether a source which never ends is connected. Without any source the mixer outputs no data at all, and the
     * browser doesn't write the video of a recording before the first audio data.
     */
    silence = false;
}

const audioContexts: FakeAudioContext[] = [];

class FakeAudioContext {
    close = vi.fn().mockResolvedValue(undefined);

    constructor() {
        audioContexts.push(this);
    }

    createConstantSource() {
        const offset = { value: 1 };
        let started = false;

        return {
            connect: (destination: { stream: FakeMediaStream; }) => {
                (destination.stream.getTracks()[0] as FakeMixedTrack).silence = started && offset.value === 0;
            },
            offset,
            start: () => {
                started = true;
            }
        };
    }

    createMediaStreamDestination() {
        return { stream: new FakeMediaStream([ new FakeMixedTrack('audio', 'mixed') ]) };
    }

    createMediaStreamSource(stream: FakeMediaStream) {
        const [ track ] = stream.getAudioTracks();
        let output: FakeMixedTrack | undefined;

        return {
            connect: (destination: { stream: FakeMediaStream; }) => {
                output = destination.stream.getTracks()[0] as FakeMixedTrack;
                output.inputs.push(track);
            },
            disconnect: () => output?.inputs.splice(output.inputs.indexOf(track), 1)
        };
    }
}

class FakeMediaRecorder {
    static instances: FakeMediaRecorder[] = [];
    static isTypeSupported = vi.fn(() => true);

    state: RecordingState = 'inactive';

    private listeners: Record<string, EventListenerFn[]> = {};

    constructor(public stream: FakeMediaStream) {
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

    start() {
        this.state = 'recording';
        this.emit('start', {});
    }

    stop() {
        this.state = 'inactive';
        this.emit('stop', {});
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

/**
 * The labels of the tracks which can be heard in the recording.
 *
 * @returns {string[]}
 */
function getAudible() {
    const { stream } = LocalRecordingManager.recorder as unknown as FakeMediaRecorder;

    return stream.getAudioTracks()
        .flatMap(track => track instanceof FakeMixedTrack ? track.inputs : [ track ])
        .filter(track => track.enabled && track.readyState === 'live')
        .map(track => track.label);
}

const createLocalTrack = (track: FakeTrack, muted = false, streamEffect?: object) => ({
    jitsiTrack: {
        _streamEffect: streamEffect,
        getTrack: () => track,
        track
    },
    local: true,
    mediaType: track.kind,
    muted
});

const createState = (tracks: object[], desktopAudio?: FakeTrack) => {
    const desktopStream = desktopAudio && new FakeMediaStream([ desktopAudio ]);

    return {
        'features/base/tracks': tracks,
        'features/screen-share': {
            desktopAudioTrack: desktopStream && { getOriginalStream: () => desktopStream }
        }
    } as unknown as IReduxState;
};

const start = (onlySelf: boolean, tracks: object[], desktopAudio?: FakeTrack) =>
    LocalRecordingManager.startLocalRecording({
        dispatch: vi.fn(),
        getState: () => createState(tracks, desktopAudio)
    } as unknown as IStore, onlySelf);

const update = (...tracks: object[]) => LocalRecordingManager.updateMicrophone(createState(tracks));

const share = (desktopAudio?: FakeTrack) => LocalRecordingManager.updateDesktopAudio(createState([], desktopAudio));

describe('LocalRecordingManager', () => {
    let camera: FakeTrack;
    let dispatch: ReturnType<typeof vi.fn>;
    let getDisplayMedia: ReturnType<typeof vi.fn>;
    let microphone: FakeTrack;
    let showSaveFilePicker: ReturnType<typeof vi.fn>;
    let store: IStore;
    let writableStream: IFakeWritableStream;

    beforeEach(() => {
        vi.clearAllMocks();
        FakeMediaRecorder.instances = [];
        audioContexts.length = 0;
        microphone = new FakeTrack('audio', 'microphone');
        camera = new FakeTrack('video', 'camera');

        dispatch = vi.fn();
        store = {
            dispatch,
            getState: () => createState([])
        } as unknown as IStore;

        writableStream = createFakeWritableStream();
        showSaveFilePicker = vi.fn().mockResolvedValue({
            createWritable: vi.fn().mockResolvedValue(writableStream)
        });

        // A new capture of the tab each time, as each recording stops the tracks of its own.
        getDisplayMedia = vi.fn(() => Promise.resolve(new FakeMediaStream([
            new FakeTrack('video', 'tab'),
            new FakeTrack('audio', 'tab')
        ])));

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
        vi.stubGlobal('AudioContext', FakeAudioContext);
    });

    afterEach(async () => {
        if (LocalRecordingManager.isRecordingLocally()) {
            LocalRecordingManager.stopLocalRecording();
            await flushMicrotasks();
        }
        vi.unstubAllGlobals();
    });

    it('cleans up media resources and aborts writable stream on failed start', async () => {
        const wrongTrack = new FakeTrack('video', 'tab', 'window', 'other-handle');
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
        const videoTrack = new FakeTrack('video', 'tab');
        const gdmStream = new FakeMediaStream([ videoTrack ]);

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

    it('does not request another stop when a write fails before the stop event', async () => {
        const write = createDeferred();

        writableStream.write.mockReturnValueOnce(write.promise);
        await LocalRecordingManager.startLocalRecording(store, false);
        const recorder = FakeMediaRecorder.instances[0];

        recorder.emit('dataavailable', { data: new Blob([ 'chunk' ]) });
        await vi.waitFor(() => expect(writableStream.write).toHaveBeenCalledOnce());

        // MediaRecorder.stop() sets the state synchronously but fires the stop event in a later task.
        recorder.state = 'inactive';
        write.reject(new Error('disk full'));
        await vi.waitFor(() => expect(mocks.showErrorNotification).toHaveBeenCalledOnce());
        expect(mocks.stopLocalVideoRecording).not.toHaveBeenCalled();

        recorder.emit('stop', {});
        await vi.waitFor(() => expect(writableStream.abort).toHaveBeenCalledOnce());
    });

    it('does not stop a new recording when a write from the previous recording fails', async () => {
        const firstWrite = createDeferred();
        const firstWritable = createFakeWritableStream();
        const chunk = new Blob([ 'chunk' ]);

        firstWritable.write.mockReturnValueOnce(firstWrite.promise);
        showSaveFilePicker.mockResolvedValueOnce({ createWritable: async () => firstWritable });

        await LocalRecordingManager.startLocalRecording(store, false);
        FakeMediaRecorder.instances[0].emit('dataavailable', { data: chunk });
        await vi.waitFor(() => expect(firstWritable.write).toHaveBeenCalledOnce());

        LocalRecordingManager.stopLocalRecording();
        await LocalRecordingManager.startLocalRecording(store, false);
        const secondRecorder = FakeMediaRecorder.instances[1];

        firstWrite.reject(new Error('disk full'));
        await vi.waitFor(() => expect(firstWritable.abort).toHaveBeenCalledOnce());

        expect(dispatch).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'SHOW_ERROR_NOTIFICATION' }));
        expect(LocalRecordingManager.recorder).toBe(secondRecorder);

        secondRecorder.emit('dataavailable', { data: chunk });
        LocalRecordingManager.stopLocalRecording();
        await vi.waitFor(() => expect(writableStream.close).toHaveBeenCalledOnce());
        expect(writableStream.write).toHaveBeenCalledTimes(2);
    });

    it('notifies user and aborts stream if header rewrite or close fails on stop', async () => {
        writableStream.close.mockRejectedValueOnce(new Error('close failed'));

        await LocalRecordingManager.startLocalRecording(store, false);
        await vi.dynamicImportSettled();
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
        await vi.dynamicImportSettled();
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
        await vi.dynamicImportSettled();
        const firstRecorder = FakeMediaRecorder.instances[0];
        const chunk1 = new Blob([ new Uint8Array([ 1, 2, 3 ]) ], { type: 'video/webm' });

        firstRecorder.emit('dataavailable', { data: chunk1 });
        await flushMicrotasks();

        LocalRecordingManager.stopLocalRecording();
        await flushMicrotasks();

        // Start second recording before firstWritable.close() resolves.
        await LocalRecordingManager.startLocalRecording(store, false);
        await vi.dynamicImportSettled();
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

    describe.each([
        { mode: 'only self', onlySelf: true, others: [] },
        { mode: 'whole meeting', onlySelf: false, others: [ 'tab' ] }
    ])('$mode', ({ onlySelf, others }) => {
        it('follows the microphone being muted and unmuted', async () => {
            await start(onlySelf, [ createLocalTrack(microphone) ]);
            expect(getAudible()).toEqual([ ...others, 'microphone' ]);

            // The media track is muted before the state is updated.
            microphone.enabled = false;
            expect(getAudible()).toEqual(others);
            update(createLocalTrack(microphone, true));

            microphone.enabled = true;
            update(createLocalTrack(microphone));
            expect(getAudible()).toEqual([ ...others, 'microphone' ]);
        });

        it('keeps a muted microphone out while noise suppression enables its media track', async () => {
            await start(onlySelf, [ createLocalTrack(microphone, true) ]);
            expect(getAudible()).toEqual(others);

            update(createLocalTrack(microphone));
            update(createLocalTrack(microphone, true));
            expect(getAudible()).toEqual(others);
        });

        it('records a microphone which was muted when the recording started', async () => {
            microphone.enabled = false;
            await start(onlySelf, [ createLocalTrack(microphone, true) ]);
            expect(getAudible()).toEqual(others);

            microphone.enabled = true;
            update(createLocalTrack(microphone));
            expect(getAudible()).toEqual([ ...others, 'microphone' ]);
        });

        it('replaces, removes and adds the microphone', async () => {
            await start(onlySelf, [ createLocalTrack(microphone), createLocalTrack(camera) ]);

            // The old microphone is still live and enabled, like the one under a noise suppression effect.
            update(createLocalTrack(new FakeTrack('audio', 'other microphone')));
            expect(getAudible()).toEqual([ ...others, 'other microphone' ]);

            update();
            expect(getAudible()).toEqual(others);

            update(createLocalTrack(microphone));
            expect(getAudible()).toEqual([ ...others, 'microphone' ]);
        });

        it('records the microphone and the shared audio apart, so that the first outlives the second', async () => {
            const sharedAudio = new FakeTrack('audio', 'shared audio');
            const mixed = new FakeTrack('audio', 'microphone mixed with the shared audio');

            await start(onlySelf, [ createLocalTrack(mixed, false, {
                _originalTrack: microphone,
                setMuted: vi.fn()
            }) ], sharedAudio);
            expect(getAudible()).toEqual([ ...others, 'shared audio', 'microphone' ]);

            sharedAudio.stop();
            mixed.stop();
            expect(getAudible()).toEqual([ ...others, 'microphone' ]);
        });

        it('follows the shared audio being started, replaced, stopped and started again', async () => {
            await start(onlySelf, [ createLocalTrack(microphone) ]);

            share(new FakeTrack('audio', 'shared audio'));
            expect(getAudible()).toEqual([ ...others, 'microphone', 'shared audio' ]);

            // The old shared audio is still live, so only disconnecting it keeps it out.
            share(new FakeTrack('audio', 'other shared audio'));
            expect(getAudible()).toEqual([ ...others, 'microphone', 'other shared audio' ]);

            share();
            expect(getAudible()).toEqual([ ...others, 'microphone' ]);

            share(new FakeTrack('audio', 'shared audio'));
            expect(getAudible()).toEqual([ ...others, 'microphone', 'shared audio' ]);
        });

        it('keeps the shared audio while the microphone is muted, unmuted and replaced', async () => {
            await start(onlySelf, [ createLocalTrack(microphone) ]);
            share(new FakeTrack('audio', 'shared audio'));

            update(createLocalTrack(microphone, true));
            expect(getAudible()).toEqual([ ...others, 'shared audio' ]);

            update(createLocalTrack(microphone));
            expect(getAudible()).toEqual([ ...others, 'shared audio', 'microphone' ]);

            update(createLocalTrack(new FakeTrack('audio', 'other microphone')));
            expect(getAudible()).toEqual([ ...others, 'shared audio', 'other microphone' ]);
        });

        it('records the same shared audio once in each of two recordings', async () => {
            const sharedAudio = new FakeTrack('audio', 'shared audio');
            const state = createState([ createLocalTrack(microphone) ], sharedAudio);
            const sharedAudioStore = { dispatch: vi.fn(), getState: () => state } as unknown as IStore;

            await LocalRecordingManager.startLocalRecording(sharedAudioStore, onlySelf);
            LocalRecordingManager.updateDesktopAudio(state);
            expect(getAudible()).toEqual([ ...others, 'shared audio', 'microphone' ]);

            LocalRecordingManager.stopLocalRecording();
            expect(LocalRecordingManager).toMatchObject({
                desktopAudioSource: undefined,
                desktopAudioStream: undefined
            });

            await LocalRecordingManager.startLocalRecording(sharedAudioStore, onlySelf);
            expect(getAudible()).toEqual([ ...others, 'shared audio', 'microphone' ]);
        });

        it('does not stop the local tracks when the recording stops', async () => {
            await start(onlySelf, [ createLocalTrack(microphone), createLocalTrack(camera) ]);
            LocalRecordingManager.stopLocalRecording();

            expect(LocalRecordingManager.isRecordingLocally()).toBe(false);
            expect(microphone.readyState).toBe('live');
            expect(camera.readyState).toBe('live');
        });

        it('records the same microphone again in the next recording', async () => {
            await start(onlySelf, [ createLocalTrack(microphone) ]);
            LocalRecordingManager.stopLocalRecording();
            await start(onlySelf, [ createLocalTrack(microphone) ]);

            expect(getAudible()).toEqual([ ...others, 'microphone' ]);
        });
    });

    it('records a microphone added to a recording of only the camera', async () => {
        await start(true, [ createLocalTrack(camera) ]);
        expect(getAudible()).toEqual([]);
        expect(LocalRecordingManager.stream?.getAudioTracks()).toEqual([ expect.objectContaining({ silence: true }) ]);

        update(createLocalTrack(camera), createLocalTrack(microphone));
        expect(getAudible()).toEqual([ 'microphone' ]);
    });

    it('does not start an only self recording without a local track', async () => {
        await expect(start(true, [])).rejects.toThrow('NoLocalStreams');
    });

    it.each([ 'constructor', 'start' ])('cleans up and can record again when the %s of the recorder fails', async method => {
        const tracks = [ createLocalTrack(microphone), createLocalTrack(camera) ];
        let audioContext: AudioContext | undefined;
        const fail = () => {
            audioContext = LocalRecordingManager.audioContext;
            throw new Error('NotSupportedError');
        };

        vi.stubGlobal('MediaRecorder', class extends FakeMediaRecorder {
            constructor(stream: FakeMediaStream) {
                super(stream);
                method === 'constructor' && fail();
            }

            override start() {
                fail();
            }
        });
        await expect(start(true, tracks)).rejects.toThrow('NotSupportedError');

        expect(audioContext?.close).toHaveBeenCalledOnce();
        expect(LocalRecordingManager).toMatchObject({
            audioContext: undefined,
            audioDestination: undefined,
            microphoneSource: undefined,
            microphoneTrack: undefined
        });
        expect([ microphone.readyState, camera.readyState ]).toEqual([ 'live', 'live' ]);

        vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
        await start(true, tracks);
        expect(getAudible()).toEqual([ 'microphone' ]);
    });

    it('ignores the microphone and the shared audio when not recording', () => {
        expect(() => update(createLocalTrack(microphone))).not.toThrow();
        expect(() => share(new FakeTrack('audio', 'shared audio'))).not.toThrow();
    });

    it('isSupported returns false when navigator.mediaDevices is undefined', () => {
        vi.stubGlobal('navigator', {});

        expect(LocalRecordingManager.isSupported()).toBe(false);
    });

    it('isSupported returns true when all required browser APIs are available', () => {
        expect(LocalRecordingManager.isSupported()).toBe(true);
    });

    describe.each([
        { mode: 'only self', onlySelf: true },
        { mode: 'whole meeting', onlySelf: false }
    ])('$mode, when ts-ebml is not loaded in time', ({ onlySelf }) => {
        const chunks = [ new Blob([ 'first' ]), new Blob([ 'second' ]) ];
        let library: ReturnType<typeof createDeferred<void>>;
        let manager: typeof LocalRecordingManager;

        const record = async () => {
            await manager.startLocalRecording({
                dispatch,
                getState: () => createState([ createLocalTrack(microphone) ])
            } as unknown as IStore, onlySelf);

            return manager.recorder as unknown as FakeMediaRecorder;
        };

        beforeEach(async () => {
            library = createDeferred();
            vi.resetModules();
            vi.doMock('ts-ebml/dist/EBML.min.js', () => library.promise.then(() => mocks.ebml));
            manager = (await import('./LocalRecordingManager.web')).default;
        });

        afterEach(async () => {
            library.resolve();
            await vi.dynamicImportSettled();

            // Not doUnmock, which would leave the other tests with the real library.
            vi.doMock('ts-ebml/dist/EBML.min.js', () => mocks.ebml);
            vi.resetModules();
        });

        it.each([
            { outcome: 'fails to load', fails: true },
            { outcome: 'loads after the first chunk', fails: false }
        ])('saves the recording as it is when the library $outcome', async ({ fails }) => {
            const recorder = await record();

            // The chunk is written without waiting for the library.
            recorder.emit('dataavailable', { data: chunks[0] });
            await flushMicrotasks();
            expect(writableStream.write).toHaveBeenCalledTimes(1);

            if (fails) {
                library.reject(new Error('Loading failed'));
            } else {
                library.resolve();
            }
            await vi.dynamicImportSettled();
            recorder.emit('dataavailable', { data: chunks[1] });
            manager.stopLocalRecording();
            await flushMicrotasks();

            expect(writableStream.write.mock.calls.map(([ data ]) => data)).toEqual(chunks);
            expect(writableStream.seek).not.toHaveBeenCalled();
            expect(writableStream.close).toHaveBeenCalledTimes(1);
            expect(mocks.showErrorNotification).not.toHaveBeenCalled();
        });

        it('saves a short recording while the library is still loading', async () => {
            const recorder = await record();

            // The only chunk comes when the recording is stopped.
            recorder.emit('dataavailable', { data: chunks[0] });
            manager.stopLocalRecording();
            await flushMicrotasks();

            expect(writableStream.write.mock.calls).toEqual([ [ chunks[0] ] ]);
            expect(writableStream.seek).not.toHaveBeenCalled();
            expect(writableStream.close).toHaveBeenCalledTimes(1);
            expect(mocks.loggerWarn).toHaveBeenCalledExactlyOnceWith(
                'ts-ebml is not loaded, the local recording will have no duration');
        });

        it('writes the duration of the next recording once the library is loaded', async () => {
            const first = await record();

            first.emit('dataavailable', { data: chunks[0] });
            manager.stopLocalRecording();
            await flushMicrotasks();
            library.resolve();
            await vi.dynamicImportSettled();
            expect(mocks.ebml.tools.makeMetadataSeekable).not.toHaveBeenCalled();

            const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
            const second = await record();

            await vi.dynamicImportSettled();
            second.emit('dataavailable', { data: chunks[1] });
            now.mockReturnValue(8000);
            manager.stopLocalRecording();
            now.mockRestore();
            await vi.waitFor(() => expect(writableStream.close).toHaveBeenCalledTimes(2));

            // The reserved duration, and then the real one.
            expect(mocks.ebml.tools.makeMetadataSeekable.mock.calls.map(([ , duration ]) => duration))
                .toEqual([ 864000000, 7000 ]);
            expect(writableStream.seek).toHaveBeenCalledExactlyOnceWith(0);
            expect(mocks.loggerWarn).toHaveBeenCalledTimes(1);
        });
    });
});
