import type { Participant } from '../../helpers/Participant';
import { setTestProperties } from '../../helpers/TestProperties';
import { config as testsConfig } from '../../helpers/TestsConfig';
import { joinMuc } from '../../helpers/joinMuc';
import {
    isLocalRecordingSupportedByBrowser,
    isRecordingLocally,
    saveNextRecordingTo,
    startRecordingOnlySelf,
    stopRecordingAndWaitForFile
} from '../../helpers/localRecording';

setTestProperties(__filename, {
    description: 'Records locally and checks the saved files',
    usesBrowsers: [ 'p1' ]
});

/**
 * How long each recording runs. The recorder hands over a chunk every 5 seconds, so this is long
 * enough for the file to consist of more than one.
 */
const RECORDING_TIME_MS = 7_000;

/**
 * How long, in milliseconds, each part of a recording whose audio is checked lasts.
 */
const PART_DURATION = 4000;

/**
 * The RMS from which the recording is considered audible. The fake microphone is never this quiet for a whole part.
 */
const AUDIBLE_RMS = 0.002;

/**
 * How long, in milliseconds, a change of the audio may take to reach the recording.
 */
const MARGIN = 1000;

/**
 * What the browser makes of a saved recording.
 */
interface IPlaybackResult {
    /** How many bytes of audio were decoded. */
    audioBytes: number;

    /** The duration from the metadata of the file, in seconds. */
    duration: number;

    /** Why the file could not be played to its end, if it could not. */
    error?: string;

    /** The position at which the playback ended, in seconds. */
    playedUntil: number;

    /** The width of the video. */
    videoWidth: number;
}

/**
 * Makes the save dialog behave as if the user had cancelled it.
 */
function cancelNextSaveDialog(p: Participant): Promise<void> {
    return p.execute(() => {
        // @ts-ignore
        window.showSaveFilePicker = () =>
            Promise.reject(new DOMException('The user aborted a request.', 'AbortError'));
    });
}

/**
 * Plays a saved recording from start to end, at a higher speed.
 */
async function playRecording(p: Participant, fileName: string): Promise<IPlaybackResult> {
    return await p.execute(async name => {
        const directory = await navigator.storage.getDirectory();
        const file = await (await directory.getFileHandle(name)).getFile();
        const video = document.createElement('video');

        video.muted = true;
        video.src = URL.createObjectURL(file);

        // Always settles: a script that does not would block the driver.
        const error = await new Promise<string | undefined>(resolve => {
            setTimeout(() => resolve('timeout'), 8_000);
            video.onended = () => resolve(undefined);
            video.onerror = () => resolve(video.error?.message || 'unknown error');
            video.playbackRate = 4;
            video.play().catch(e => resolve(String(e)));
        });

        const result = {
            // @ts-ignore
            audioBytes: video.webkitAudioDecodedByteCount,
            duration: video.duration,
            error,
            playedUntil: video.currentTime,
            videoWidth: video.videoWidth
        };

        video.pause();
        URL.revokeObjectURL(video.src);

        return result;
    }, fileName);
}

/**
 * Checks that a saved recording plays to its end, has audio and video, and that its metadata has the
 * real duration rather than the 24 hours the recorder reserves at the start.
 */
async function expectPlayableRecording(p: Participant, fileName: string): Promise<void> {
    const result = await playRecording(p, fileName);

    await p.log(`${fileName}: ${JSON.stringify(result)}`);

    expect(result.error).toBeFalsy();
    expect(result.videoWidth).toBeGreaterThan(0);
    expect(result.audioBytes).toBeGreaterThan(0);
    expect(result.duration).toBeGreaterThan(RECORDING_TIME_MS / 1000 - 1);
    expect(result.duration).toBeLessThan(60);
    expect(result.playedUntil).toBeGreaterThan(result.duration - 1);
}

/**
 * Keeps the time at which the recorder starts in the page, because this process notices it later.
 */
async function trackRecordingStart(p: Participant): Promise<void> {
    await p.execute(() => {
        const start = MediaRecorder.prototype.start;

        MediaRecorder.prototype.start = function(timeslice) {
            this.addEventListener('start', () => {
                // @ts-ignore
                window.recordingStart = performance.now();
            });
            start.call(this, timeslice);
        };
    });
}

/**
 * Returns how long the recording has been running, in milliseconds.
 */
function getRecordingTime(p: Participant): Promise<number> {
    // @ts-ignore
    return p.execute(() => performance.now() - window.recordingStart);
}

/**
 * Shares a tone instead of the audio of a real screen, because the fake screen of the browser has no audio.
 */
async function replaceScreenAudio(p: Participant): Promise<void> {
    await p.execute(() => {
        const getDisplayMedia = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);

        navigator.mediaDevices.getDisplayMedia = async options => {
            const stream = await getDisplayMedia(options);
            const context = new AudioContext();
            const oscillator = context.createOscillator();
            const destination = context.createMediaStreamDestination();

            oscillator.connect(destination);
            oscillator.start();

            return new MediaStream([ ...stream.getVideoTracks(), ...destination.stream.getAudioTracks() ]);
        };
    });
}

/**
 * Starts recording only the local participant and waits for the recorder to start, from which the times
 * of getRecordingTime are counted.
 */
async function startTimedRecording(p: Participant): Promise<void> {
    await p.execute(() => {
        // @ts-ignore
        window.recordingStart = undefined;
    });
    await startRecordingOnlySelf(p);
    await p.driver.waitUntil(
        // @ts-ignore
        () => p.execute(() => Boolean(window.recordingStart)), {
            timeout: 5000,
            timeoutMsg: 'The local recording did not start'
        });
}

/**
 * Decodes a saved recording and returns the RMS of the audio between the given times.
 *
 * @param {Participant} p - The participant who recorded.
 * @param {string} fileName - The name of the file the recording was saved to.
 * @param {Array<Array<number>>} parts - The start and end of each part, in milliseconds from the start of the file.
 */
async function getRecordedRms(p: Participant, fileName: string, parts: number[][]): Promise<number[]> {
    return p.execute(async (name, ranges) => {
        const directory = await navigator.storage.getDirectory();
        const file = await (await directory.getFileHandle(name)).getFile();
        const audio = await new OfflineAudioContext(1, 48000, 48000).decodeAudioData(await file.arrayBuffer());

        return ranges.map(([ from, to ]) => {
            const samples = audio.getChannelData(0).subarray(from * 48, to * 48);

            return Math.sqrt(samples.reduce((sum, sample) => sum + (sample * sample), 0) / samples.length);
        });
    }, fileName, parts);
}

describe('Local recording', () => {
    let p1: Participant;

    it('setup', async () => {
        await joinMuc({
            name: 'p1',
            token: testsConfig.jwt.preconfiguredToken
        }, {
            configOverwrite: {
                localRecording: {
                    disable: false,
                    disableSelfRecording: false
                },

                // Leaves local recording as the only, and so the selected, service in the dialog.
                recordingService: { enabled: false },
                startWithAudioMuted: false,
                startWithVideoMuted: false
            }
        });
        p1 = ctx.p1;

        if (!await isLocalRecordingSupportedByBrowser(p1)) {
            ctx.skipSuiteTests = 'The browser does not support local recording';

            return;
        }

        // The label of the recording button changes once the role of p1 arrives.
        await p1.driver.waitUntil(() => p1.isModerator(), {
            timeout: 5000,
            timeoutMsg: 'p1 did not become a moderator in time'
        });
        await trackRecordingStart(p1);
    });

    it('does not record when the save dialog is cancelled', async () => {
        await cancelNextSaveDialog(p1);

        const dialog = p1.getRecordingTranscriptionDialog();

        await p1.getToolbar().clickRecordingButton();
        await dialog.waitForDisplay();
        await dialog.startRecording();
        await p1.driver.$('[data-testid="recording.failedToStart"]').waitForExist({
            timeout: 5_000,
            timeoutMsg: 'the failed start was not reported'
        });

        expect(await isRecordingLocally(p1)).toBe(false);
    });

    it('saves a playable file', async () => {
        await saveNextRecordingTo(p1, 'first.webm');
        await startRecordingOnlySelf(p1);
        await p1.driver.pause(RECORDING_TIME_MS);
        await stopRecordingAndWaitForFile(p1, 'first.webm');

        await expectPlayableRecording(p1, 'first.webm');
    });

    it('saves a second recording to its own file', async () => {
        await saveNextRecordingTo(p1, 'second.webm');
        await startRecordingOnlySelf(p1);

        // The UI does not offer a second start while a recording runs, but the iframe API command does not
        // check for one. It must leave the running recording alone.
        await cancelNextSaveDialog(p1);
        await p1.execute(() => {
            APP.store.dispatch({
                type: 'START_LOCAL_RECORDING',
                onlySelf: true
            });
        });

        await p1.driver.pause(RECORDING_TIME_MS);
        expect(await isRecordingLocally(p1)).toBe(true);
        await stopRecordingAndWaitForFile(p1, 'second.webm');

        await expectPlayableRecording(p1, 'second.webm');
        await expectPlayableRecording(p1, 'first.webm');
    });

    it('records the microphone only while it is unmuted', async () => {
        await saveNextRecordingTo(p1, 'microphone.webm');
        await startTimedRecording(p1);
        await p1.driver.pause(PART_DURATION);

        const muting = await getRecordingTime(p1);

        await p1.getToolbar().clickAudioMuteButton();

        const muted = await getRecordingTime(p1);

        await p1.driver.pause(PART_DURATION);

        const unmuting = await getRecordingTime(p1);

        await p1.getToolbar().clickAudioUnmuteButton();

        const unmuted = await getRecordingTime(p1);

        await p1.driver.pause(PART_DURATION);

        const stopping = await getRecordingTime(p1);

        await stopRecordingAndWaitForFile(p1, 'microphone.webm');

        const [ before, during, after ] = await getRecordedRms(p1, 'microphone.webm', [
            [ 0, muting ],
            [ muted + MARGIN, unmuting ],
            [ unmuted + MARGIN, stopping ]
        ]);

        expect(before).toBeGreaterThan(AUDIBLE_RMS);
        expect(during).toBeLessThan(AUDIBLE_RMS);
        expect(after).toBeGreaterThan(AUDIBLE_RMS);
    });

    it('records the shared audio only while it is shared', async () => {
        const toolbar = p1.getToolbar();

        await replaceScreenAudio(p1);

        // Only the shared audio can be heard.
        await toolbar.clickAudioMuteButton();
        await saveNextRecordingTo(p1, 'shared-audio.webm');
        await startTimedRecording(p1);

        const parts: number[][] = [];
        const recordPart = async () => {
            const from = await getRecordingTime(p1) + MARGIN;

            await p1.driver.pause(PART_DURATION);
            parts.push([ from, await getRecordingTime(p1) ]);
        };

        await recordPart();
        await toolbar.clickDesktopSharingButton();
        await recordPart();
        await toolbar.clickStopDesktopSharingButton();
        await recordPart();
        await toolbar.clickDesktopSharingButton();
        await recordPart();
        await stopRecordingAndWaitForFile(p1, 'shared-audio.webm');

        const [ before, shared, stopped, sharedAgain ] = await getRecordedRms(p1, 'shared-audio.webm', parts);

        expect(before).toBeLessThan(AUDIBLE_RMS);
        expect(shared).toBeGreaterThan(AUDIBLE_RMS);
        expect(stopped).toBeLessThan(AUDIBLE_RMS);
        expect(sharedAgain).toBeGreaterThan(AUDIBLE_RMS);

        await toolbar.clickStopDesktopSharingButton();
        await toolbar.clickAudioUnmuteButton();
    });

    it('does not stop the microphone and the camera when the recording stops', async () => {
        expect(await p1.execute(() => {
            const tracks = APP.store.getState()['features/base/tracks'];

            return [ 'audio', 'video' ].map(
                type => tracks.find(t => t.local && t.mediaType === type)?.jitsiTrack.getTrack().readyState);
        })).toEqual([ 'live', 'live' ]);
    });
});
