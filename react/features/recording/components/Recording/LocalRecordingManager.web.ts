// @ts-ignore
import * as ebml from 'ts-ebml/dist/EBML.min.js';
import { v4 as uuidV4 } from 'uuid';

import { IReduxState, IStore } from '../../../app/types';
import { getRoomName } from '../../../base/conference/functions';
import { isMobileBrowser } from '../../../base/environment/utils';
import { browser } from '../../../base/lib-jitsi-meet';
import { MEDIA_TYPE } from '../../../base/media/constants';
import {
    getLocalMicrophoneTrack,
    getLocalTrack,
    getTrackState,
    isLocalTrackMuted
} from '../../../base/tracks/functions';
import { isEmbedded } from '../../../base/util/embedUtils';
import { showErrorNotification } from '../../../notifications/actions';
import { stopLocalVideoRecording } from '../../actions.any';
import logger from '../../logger';

interface ISelfRecording {
    on: boolean;
    withVideo: boolean;
}

interface ILocalRecordingManager {
    audioContext: AudioContext | undefined;
    audioDestination: MediaStreamAudioDestinationNode | undefined;
    closeAudioMixer: () => void;
    desktopAudioSource: MediaStreamAudioSourceNode | undefined;
    desktopAudioStream: MediaStream | undefined;
    getFilename: () => string;
    initializeAudioMixer: () => void;
    isRecordingLocally: () => boolean;
    isSupported: () => boolean;
    mediaType: string;
    microphoneSource: MediaStreamAudioSourceNode | undefined;
    microphoneTrack: MediaStreamTrack | undefined;
    mixAudioStream: (stream: MediaStream) => void;
    recorder: MediaRecorder | undefined;
    roomName: string;
    selfRecording: ISelfRecording;
    startLocalRecording: (store: IStore, onlySelf: boolean) => Promise<void>;
    startTime: number | undefined;
    stopLocalRecording: () => void;
    stream: MediaStream | undefined;
    updateDesktopAudio: (state: IReduxState) => void;
    updateMicrophone: (state: IReduxState) => void;
}

/**
 * After a lot of trial and error, this is the preferred media type for
 * local recording. It is the only one that works across all platforms, with the
 * only caveat being that the resulting file wouldn't be seekable.
 *
 * We solve that by fixing the first Blob in order to reserve the space for the
 * corrected metadata, and after the recording is done, we do it again, this time with
 * the real duration, and overwrite the first part of the file.
 */
const PREFERRED_MEDIA_TYPE = 'video/webm;codecs=vp8,opus';

const VIDEO_BIT_RATE = 2500000; // 2.5Mbps in bits

/**
 * How often to check whether the camera has another media track, in milliseconds.
 */
const CAMERA_CHECK_INTERVAL = 200;


const LocalRecordingManager: ILocalRecordingManager = {
    recorder: undefined,
    stream: undefined,
    audioContext: undefined,
    audioDestination: undefined,
    desktopAudioSource: undefined,
    desktopAudioStream: undefined,
    microphoneSource: undefined,
    microphoneTrack: undefined,
    roomName: '',
    selfRecording: {
        on: false,
        withVideo: false
    },
    startTime: undefined,

    get mediaType() {
        if (this.selfRecording.on && !this.selfRecording.withVideo) {
            return 'audio/webm;';
        }

        return PREFERRED_MEDIA_TYPE;
    },

    /**
     * Initializes audio context used for mixing audio tracks.
     *
     * @returns {void}
     */
    initializeAudioMixer() {
        this.audioContext = new AudioContext();
        this.audioDestination = this.audioContext.createMediaStreamDestination();

        // Without any source the mixer outputs no data, and Chrome doesn't write the video before the first audio data.
        const silence = this.audioContext.createConstantSource();

        silence.offset.value = 0;
        silence.start();
        silence.connect(this.audioDestination);
    },

    /**
     * Closes the audio context used for mixing audio tracks and forgets the sources mixed in it, so that the next
     * recording connects them again.
     *
     * @returns {void}
     */
    closeAudioMixer() {
        this.audioContext?.close().catch(() => {}); // eslint-disable-line @typescript-eslint/no-empty-function
        this.audioContext = undefined;
        this.audioDestination = undefined;
        this.desktopAudioSource = undefined;
        this.desktopAudioStream = undefined;
        this.microphoneSource = undefined;
        this.microphoneTrack = undefined;
    },

    /**
     * Mixes multiple audio tracks to the destination media stream.
     *
     * @param {MediaStream} stream - The stream to mix.
     * @returns {void}
     * */
    mixAudioStream(stream) {
        if (stream.getAudioTracks().length > 0 && this.audioDestination) {
            this.audioContext?.createMediaStreamSource(stream).connect(this.audioDestination);
        }
    },

    /**
     * Updates the shared desktop audio in the mix: it is the one shared now, if any.
     *
     * @param {IReduxState} state - The redux state.
     * @returns {void}
     */
    updateDesktopAudio(state) {
        const stream: MediaStream | undefined = state['features/screen-share'].desktopAudioTrack?.getOriginalStream();

        if (!this.audioContext || !this.audioDestination || stream === this.desktopAudioStream) {
            return;
        }

        this.desktopAudioSource?.disconnect();
        this.desktopAudioSource = stream && this.audioContext.createMediaStreamSource(stream);
        this.desktopAudioSource?.connect(this.audioDestination);
        this.desktopAudioStream = stream;
    },

    /**
     * Updates the microphone in the mix: it is the one in use now, and none while it is muted. The latter can't be left
     * to the media track alone, because the noise suppression effect enables it even when the microphone is muted.
     *
     * @param {IReduxState} state - The redux state.
     * @returns {void}
     */
    updateMicrophone(state) {
        const track = isLocalTrackMuted(getTrackState(state), MEDIA_TYPE.AUDIO)
            ? undefined
            : getLocalMicrophoneTrack(state);

        if (!this.audioContext || !this.audioDestination || track === this.microphoneTrack) {
            return;
        }

        this.microphoneSource?.disconnect();
        this.microphoneSource = track && this.audioContext.createMediaStreamSource(new MediaStream([ track ]));
        this.microphoneSource?.connect(this.audioDestination);
        this.microphoneTrack = track;
    },

    /**
     * Returns a filename based ono the Jitsi room name in the URL and timestamp.
     *
     * @returns {string}
     * */
    getFilename() {
        const now = new Date();
        const timestamp = now.toISOString();

        return `${this.roomName}_${timestamp}`;
    },

    /**
     * Stops local recording.
     *
     * @returns {void}
     * */
    stopLocalRecording() {
        this.recorder?.stop();
    },

    /**
     * Starts a local recording.
     *
     * @param {IStore} store - The redux store.
     * @param {boolean} onlySelf - Whether to record only self streams.
     * @returns {void}
     */
    async startLocalRecording(store, onlySelf) {
        if (this.isRecordingLocally()) {
            throw new Error('LocalRecordingAlreadyInProgress');
        }

        const { dispatch, getState } = store;

        this.roomName = getRoomName(getState()) ?? '';

        let gdmStream: MediaStream | undefined;
        let writableStream: FileSystemWritableFileStream | undefined;
        let firstChunk: Blob | undefined;

        try {
            // Get a handle to the file we are going to write.
            const options = {
                startIn: 'downloads',
                suggestedName: `${this.getFilename()}.webm`,
            };

            // @ts-expect-error
            const fileHandle: FileSystemFileHandle | undefined = await window.showSaveFilePicker(options);

            writableStream = await fileHandle?.createWritable();

            const supportsCaptureHandle = !isEmbedded();
            const tabId = uuidV4();

            this.selfRecording.on = onlySelf;
            const tracks = getTrackState(getState());

            if (onlySelf) {
                let videoTrack: MediaStreamTrack | undefined = getLocalTrack(tracks, MEDIA_TYPE.VIDEO)?.jitsiTrack?.track;

                if (videoTrack && videoTrack.readyState !== 'live') {
                    videoTrack = undefined;
                }

                if (!getLocalMicrophoneTrack(getState()) && !videoTrack) {
                    throw new Error('NoLocalStreams');
                }

                this.selfRecording.withVideo = Boolean(videoTrack);
                this.initializeAudioMixer();
                this.stream = new MediaStream([
                    ...this.audioDestination?.stream.getAudioTracks() || [],
                    ...videoTrack ? [ createCameraTrack(getState) ] : []
                ]);
            } else {
                if (supportsCaptureHandle) {
                    // @ts-ignore
                    navigator.mediaDevices.setCaptureHandleConfig({
                        handle: `JitsiMeet-${tabId}`,
                        permittedOrigins: [ '*' ]
                    });
                }

                gdmStream = await navigator.mediaDevices.getDisplayMedia({
                    video: {
                        displaySurface: 'browser',
                        frameRate: 30
                    },
                    audio: {
                        autoGainControl: false,
                        channelCount: 2,
                        echoCancellation: false,
                        noiseSuppression: false,
                        // @ts-ignore
                        restrictOwnAudio: false,
                        // @ts-ignore
                        suppressLocalAudioPlayback: false,
                    },
                    // @ts-ignore
                    preferCurrentTab: true,
                    surfaceSwitching: 'exclude'
                });

                const gdmVideoTrack = gdmStream.getVideoTracks()[0];

                if (supportsCaptureHandle) {
                    const isBrowser = gdmVideoTrack.getSettings().displaySurface === 'browser';
                    const matchesHandle = (supportsCaptureHandle // @ts-ignore
                        && gdmVideoTrack.getCaptureHandle()?.handle === `JitsiMeet-${tabId}`);

                    if (!isBrowser || !matchesHandle) {
                        throw new Error('WrongSurfaceSelected');
                    }
                }

                this.initializeAudioMixer();

                if (!gdmStream.getAudioTracks().length) {
                    throw new Error('NoAudioTrackFound');
                }

                this.mixAudioStream(gdmStream);

                this.stream = new MediaStream([
                    ...this.audioDestination?.stream.getAudioTracks() || [],
                    gdmVideoTrack
                ]);
            }

            this.updateDesktopAudio(getState());
            this.updateMicrophone(getState());

            this.recorder = new MediaRecorder(this.stream, {
                // @ts-ignore
                audioBitrateMode: 'constant',
                mimeType: this.mediaType,
                videoBitsPerSecond: VIDEO_BIT_RATE
            });

            const { recorder } = this;

            // Serialize all chunk writes so the stop handler can await them before closing the
            // stream. Without this, the stop event fires concurrently with the last dataavailable
            // callback's async fixDuration call, and close() races the write — leaving an empty
            // file for recordings shorter than the 5-second timeslice.
            let writeQueue: Promise<void> = Promise.resolve();
            let writeFailed = false;

            this.recorder.addEventListener('dataavailable', e => {
                if (e.data && e.data.size > 0) {
                    const chunk = e.data;

                    writeQueue = writeQueue.then(async () => {
                        if (writeFailed) {
                            return;
                        }

                        let data = chunk;

                        if (!firstChunk) {
                            firstChunk = data = await fixDuration(chunk, 864000000); // Reserve 24h.
                        }

                        await writableStream?.write(data);
                    }).catch(err => {
                        if (!writeFailed) {
                            writeFailed = true;
                            logger.error('Error while writing local recording chunk', err);
                            dispatch(showErrorNotification({
                                descriptionKey: 'recording.error',
                                titleKey: 'dialog.recording'
                            }));

                            // A write can fail between stop() and the stop event, or after another recording starts.
                            if (this.recorder === recorder && recorder.state !== 'inactive') {
                                dispatch(stopLocalVideoRecording());
                            }
                        }
                    });
                }
            });

            this.recorder.addEventListener('start', () => {
                this.startTime = Date.now();
            });

            this.recorder.addEventListener('stop', async () => {
                const duration = Date.now() - this.startTime!;

                cleanupMediaResources(this, gdmStream);

                if (writableStream) {
                    try {
                        // Wait for all pending dataavailable writes before closing the stream.
                        await writeQueue;

                        if (writeFailed) {
                            await writableStream.abort();
                        } else {
                            if (firstChunk) {
                                await writableStream.seek(0);
                                await writableStream.write(await fixDuration(firstChunk, duration));
                            }
                            await writableStream.close();
                        }
                    } catch (e) {
                        logger.error('Error while writing to the local recording file', e);
                        dispatch(showErrorNotification({
                            descriptionKey: 'recording.error',
                            titleKey: 'dialog.recording'
                        }));
                        await writableStream.abort().catch(abortErr => {
                            logger.error('Error aborting local recording writable stream', abortErr);
                        });
                    }
                }
            });

            if (!onlySelf) {
                gdmStream?.addEventListener('inactive', () => {
                    dispatch(stopLocalVideoRecording());
                });

                this.stream.addEventListener('inactive', () => {
                    dispatch(stopLocalVideoRecording());
                });
            }

            this.recorder.start(5000);
        } catch (err) {
            cleanupMediaResources(this, gdmStream);

            if (writableStream) {
                await writableStream.abort().catch(abortErr => {
                    logger.error('Error aborting local recording writable stream', abortErr);
                });
            }

            throw err;
        }
    },

    /**
     * Whether or not local recording is supported.
     *
     * @returns {boolean}
     */
    isSupported() {
        return browser.isChromiumBased()
            && !browser.isElectron()
            && !browser.isReactNative()
            && !isMobileBrowser()

            // @ts-expect-error
            && Boolean(navigator.mediaDevices?.setCaptureHandleConfig)
            // @ts-expect-error
            && typeof window.showSaveFilePicker !== 'undefined'
            && MediaRecorder.isTypeSupported(PREFERRED_MEDIA_TYPE);
    },

    /**
     * Whether or not we're currently recording locally.
     *
     * @returns {boolean}
     */
    isRecordingLocally() {
        return Boolean(this.recorder);
    }

};

/**
 * Stops active media tracks, closes the audio mixer, and resets media-related state.
 *
 * @param {ILocalRecordingManager} manager - The local recording manager instance.
 * @param {MediaStream} gdmStream - Optional display media stream to stop.
 * @returns {void}
 */
function cleanupMediaResources(manager: ILocalRecordingManager, gdmStream?: MediaStream): void {
    manager.stream?.getTracks().forEach((track: MediaStreamTrack) => track.stop());
    gdmStream?.getTracks().forEach((track: MediaStreamTrack) => track.stop());

    manager.recorder = undefined;
    manager.closeAudioMixer();
    manager.startTime = undefined;
    manager.stream = undefined;
    manager.selfRecording.on = false;
    manager.selfRecording.withVideo = false;
}

/**
 * Creates a video track which always shows the camera in use. A recorder can't change its tracks, so the frames of the
 * camera are copied to this one until it is stopped.
 *
 * @param {Function} getState - The redux function to get the state.
 * @returns {MediaStreamTrack}
 */
function createCameraTrack(getState: IStore['getState']): MediaStreamTrack {
    const cameraTrack = new window.MediaStreamTrackGenerator({ kind: 'video' });
    const writer = cameraTrack.writable.getWriter();
    let reader: ReadableStreamDefaultReader<VideoFrame> | undefined;
    let source: MediaStreamTrack | undefined;

    const copyFrames = async (from: ReadableStreamDefaultReader<VideoFrame>) => {
        for (;;) {
            const { done, value: frame } = await from.read();

            if (done) {
                return;
            }

            try {
                await writer.write(frame);
            } finally {
                frame.close();
            }
        }
    };

    const update = () => {
        const track: MediaStreamTrack | undefined
            = getLocalTrack(getTrackState(getState()), MEDIA_TYPE.VIDEO)?.jitsiTrack?.track;

        if (!track || track === source || track.readyState !== 'live') {
            return;
        }

        reader?.cancel().catch(() => undefined);
        source = track;
        reader = new window.MediaStreamTrackProcessor({ track }).readable.getReader();
        copyFrames(reader).catch(error => {
            // Stopping the recording closes the writer.
            cameraTrack.readyState === 'live' && logger.error('Failed to record the camera', error);
        });
    };

    update();

    // The media track also changes without any action, e.g. when a background effect is set on the jitsi track.
    const timer = setInterval(() => {
        if (cameraTrack.readyState === 'live') {
            update();
        } else {
            clearInterval(timer);
            reader?.cancel().catch(() => undefined);
        }
    }, CAMERA_CHECK_INTERVAL);

    return cameraTrack;
}

/**
 * Fixes the duration in the WebM container metadata.
 * Note: cues are omitted.
 *
 * @param {Blob} data - The first Blob of WebM data.
 * @param {number} duration - Actual duration of the video in milliseconds.
 * @returns {Promise<Blob>}
 */
async function fixDuration(data: Blob, duration: number): Promise<Blob> {
    const decoder = new ebml.Decoder();
    const reader = new ebml.Reader();

    reader.logging = false;
    reader.drop_default_duration = false;

    const dataBuf = await data.arrayBuffer();
    const elms = decoder.decode(dataBuf);

    for (const elm of elms) {
        reader.read(elm);
    }
    reader.stop();

    const newMetadataBuf = ebml.tools.makeMetadataSeekable(
        reader.metadatas,
        duration,
        [] // No cues
    );

    const body = new Uint8Array(dataBuf).subarray(reader.metadataSize);

    // @ts-ignore
    return new Blob([ newMetadataBuf, body ], { type: data.type });
}

export default LocalRecordingManager;
