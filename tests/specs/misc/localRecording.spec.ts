import type { Participant } from '../../helpers/Participant';
import { setTestProperties } from '../../helpers/TestProperties';
import { config as testsConfig } from '../../helpers/TestsConfig';
import { joinMuc } from '../../helpers/joinMuc';
import { isLocalRecordingSupportedByBrowser } from '../../helpers/localRecording';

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
 * Makes the next recording save to a file in the private file system of the page. The driver cannot
 * operate the native save dialog, which is the only part of the recording that is replaced here.
 */
function saveNextRecordingTo(p: Participant, fileName: string): Promise<void> {
    return p.execute(name => {
        // @ts-ignore
        window.showSaveFilePicker = async () =>
            (await navigator.storage.getDirectory()).getFileHandle(name, { create: true });
    }, fileName);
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

function isRecordingLocally(p: Participant): Promise<boolean> {
    return p.execute(() => Boolean(APP.store.getState()['features/recording'].localRecordingRunning));
}

/**
 * Starts a recording of only the own audio and video from the dialog. Recording the whole meeting
 * needs the screen sharing picker of the browser, which the driver cannot operate either.
 */
async function startRecordingOnlySelf(p: Participant): Promise<void> {
    const dialog = p.getRecordingTranscriptionDialog();

    await p.getToolbar().clickRecordingButton();
    await dialog.waitForDisplay();
    await dialog.toggleRecordingOptions();
    await dialog.toggleLocalRecordingOnlySelfSwitch();
    await dialog.startRecording();

    await p.driver.waitUntil(() => isRecordingLocally(p), {
        timeout: 5_000,
        timeoutMsg: 'the local recording did not start'
    });
}

/**
 * Stops the recording from the dialog and waits for its file to be saved. What was written only shows
 * up in the file once it is closed, so until then the file is empty.
 */
async function stopRecordingAndWaitForFile(p: Participant, fileName: string): Promise<void> {
    const dialog = p.getRecordingTranscriptionDialog();

    await p.getToolbar().clickRecordingButton();
    await dialog.waitForDisplay();
    await dialog.stopRecording();

    await p.driver.waitUntil(() => p.execute(async name => {
        const directory = await navigator.storage.getDirectory();
        const file = await (await directory.getFileHandle(name)).getFile();

        return file.size > 0;
    }, fileName), {
        timeout: 10_000,
        timeoutMsg: `nothing was saved to ${fileName}`
    });

    expect(await isRecordingLocally(p)).toBe(false);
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
                recordingService: { enabled: false }
            }
        });
        p1 = ctx.p1;

        if (!await isLocalRecordingSupportedByBrowser(p1)) {
            ctx.skipSuiteTests = 'The browser does not support local recording';
        }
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
});
