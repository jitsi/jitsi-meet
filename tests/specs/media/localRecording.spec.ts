import type { Participant } from '../../helpers/Participant';
import { setTestProperties } from '../../helpers/TestProperties';
import { isLocalRecordingSupportedByBrowser } from '../../helpers/localRecording';
import { ensureOneParticipant } from '../../helpers/participants';

/**
 * How long, in milliseconds, each part of the recording lasts.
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

setTestProperties(__filename, {
    description: 'The microphone and the shared audio in the file of a local recording',
    usesBrowsers: [ 'p1' ]
});

/**
 * Saves the recording to the private file system of the page, because the native file picker can't be driven.
 */
async function replaceFilePicker(p: Participant): Promise<void> {
    await p.execute(() => {
        // @ts-ignore
        window.showSaveFilePicker = async () => {
            const root = await navigator.storage.getDirectory();

            // Don't leave the previous recording to be taken for the new one.
            await root.removeEntry('recording.webm').catch(() => undefined);

            return root.getFileHandle('recording.webm', { create: true });
        };
    });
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
 * Starts recording only the local participant, through the recording dialog.
 */
async function startRecording(p: Participant): Promise<void> {
    const dialog = p.getRecordingTranscriptionDialog();

    await p.execute(() => {
        // @ts-ignore
        window.recordingStart = undefined;
    });
    await p.getToolbar().clickRecordingButton();
    await dialog.waitForDisplay();
    await dialog.toggleRecordingOptions();
    await dialog.toggleLocalRecordingOnlySelfSwitch();
    await dialog.startRecording();
    await p.driver.waitUntil(
        // @ts-ignore
        () => p.execute(() => Boolean(window.recordingStart)), {
            timeout: 5000,
            timeoutMsg: 'The local recording did not start'
        });
}

/**
 * Stops the recording through the recording dialog.
 */
async function stopRecording(p: Participant): Promise<void> {
    const dialog = p.getRecordingTranscriptionDialog();

    await p.getToolbar().clickRecordingButton();
    await dialog.waitForDisplay();
    await dialog.stopRecording();
}

/**
 * Decodes the recorded file and returns the RMS of the audio between the given times.
 *
 * @param {Participant} p - The participant who recorded.
 * @param {Array<Array<number>>} parts - The start and end of each part, in milliseconds from the start of the file.
 */
async function getRecordedRms(p: Participant, parts: number[][]): Promise<number[]> {
    // The file is empty until it is closed, shortly after the recording stops.
    await p.driver.waitUntil(() => p.execute(async () => {
        const root = await navigator.storage.getDirectory();

        return (await (await root.getFileHandle('recording.webm')).getFile()).size > 0;
    }), {
        timeout: 5000,
        timeoutMsg: 'The local recording was not saved'
    });

    return p.execute(async ranges => {
        const root = await navigator.storage.getDirectory();
        const file = await (await root.getFileHandle('recording.webm')).getFile();
        const audio = await new OfflineAudioContext(1, 48000, 48000).decodeAudioData(await file.arrayBuffer());

        return ranges.map(([ from, to ]) => {
            const samples = audio.getChannelData(0).subarray(from * 48, to * 48);

            return Math.sqrt(samples.reduce((sum, sample) => sum + (sample * sample), 0) / samples.length);
        });
    }, parts);
}

describe('Local recording', () => {
    it('setup', async () => {
        await ensureOneParticipant({
            configOverwrite: {
                localRecording: {
                    disable: false,
                    disableSelfRecording: false
                },
                recordingService: { enabled: false },
                startWithAudioMuted: false,
                startWithVideoMuted: false
            }
        });

        if (!await isLocalRecordingSupportedByBrowser(ctx.p1)) {
            ctx.skipSuiteTests = 'The browser does not support local recording';

            return;
        }

        // The label of the recording button changes once the role of p1 arrives.
        await ctx.p1.driver.waitUntil(() => ctx.p1.isModerator(), {
            timeout: 5000,
            timeoutMsg: 'p1 did not become a moderator in time'
        });
        await replaceFilePicker(ctx.p1);
        await trackRecordingStart(ctx.p1);
    });

    it('records the microphone only while it is unmuted', async () => {
        const { p1 } = ctx;

        await startRecording(p1);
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

        await stopRecording(p1);

        const [ before, during, after ] = await getRecordedRms(p1, [
            [ 0, muting ],
            [ muted + MARGIN, unmuting ],
            [ unmuted + MARGIN, stopping ]
        ]);

        expect(before).toBeGreaterThan(AUDIBLE_RMS);
        expect(during).toBeLessThan(AUDIBLE_RMS);
        expect(after).toBeGreaterThan(AUDIBLE_RMS);
    });

    it('records the shared audio only while it is shared', async () => {
        const { p1 } = ctx;
        const toolbar = p1.getToolbar();

        await replaceScreenAudio(p1);

        // Only the shared audio can be heard.
        await toolbar.clickAudioMuteButton();
        await startRecording(p1);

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
        await stopRecording(p1);

        const [ before, shared, stopped, sharedAgain ] = await getRecordedRms(p1, parts);

        expect(before).toBeLessThan(AUDIBLE_RMS);
        expect(shared).toBeGreaterThan(AUDIBLE_RMS);
        expect(stopped).toBeLessThan(AUDIBLE_RMS);
        expect(sharedAgain).toBeGreaterThan(AUDIBLE_RMS);

        await toolbar.clickStopDesktopSharingButton();
        await toolbar.clickAudioUnmuteButton();
    });

    it('does not stop the microphone and the camera when the recording stops', async () => {
        expect(await ctx.p1.execute(() => {
            const tracks = APP.store.getState()['features/base/tracks'];

            return [ 'audio', 'video' ].map(
                type => tracks.find(t => t.local && t.mediaType === type)?.jitsiTrack.getTrack().readyState);
        })).toEqual([ 'live', 'live' ]);
    });
});
