import type { Participant } from './Participant';

/**
 * Mirrors LocalRecordingManager.isSupported() plus the embedding guard that supportsLocalRecording()
 * adds. These browser capability gates are frequently unmet in the automated test browser,
 * regardless of the localRecording.disable config value.
 *
 * @param {Participant} participant - The participant whose browser to check.
 * @returns {Promise<boolean>}
 */
export async function isLocalRecordingSupportedByBrowser(participant: Participant): Promise<boolean> {
    return participant.execute(() => {
        const browser = JitsiMeetJS.util.browser;
        const PREFERRED_MEDIA_TYPE = 'video/webm;codecs=vp8,opus';

        const isSupported = browser.isChromiumBased()
            && !browser.isElectron()
            && !browser.isReactNative()
            && !browser.isMobileDevice()

            // @ts-ignore
            && Boolean(navigator.mediaDevices.setCaptureHandleConfig)

            // @ts-ignore
            && typeof window.showSaveFilePicker !== 'undefined'
            && MediaRecorder.isTypeSupported(PREFERRED_MEDIA_TYPE);

        let embeddedOk = true;

        try {
            if (window.self !== window.top) {
                embeddedOk = window.self.location.host === window.parent.location.host;
            }
        } catch (e) {
            embeddedOk = false;
        }

        return isSupported && embeddedOk;
    });
}

/**
 * Makes the next recording save to a file in the private file system of the page. The driver cannot
 * operate the native save dialog, which is the only part of the recording that is replaced here.
 *
 * @param {Participant} p - The participant who records.
 * @param {string} fileName - The name of the file to save to.
 * @returns {Promise<void>}
 */
export function saveNextRecordingTo(p: Participant, fileName: string): Promise<void> {
    return p.execute(name => {
        // @ts-ignore
        window.showSaveFilePicker = async () => {
            const directory = await navigator.storage.getDirectory();

            // A file left from an earlier recording is not empty, so it would be taken for the new one.
            await directory.removeEntry(name).catch(() => undefined);

            return directory.getFileHandle(name, { create: true });
        };
    }, fileName);
}

/**
 * Whether the participant is recording locally.
 *
 * @param {Participant} p - The participant to check.
 * @returns {Promise<boolean>}
 */
export function isRecordingLocally(p: Participant): Promise<boolean> {
    return p.execute(() => Boolean(APP.store.getState()['features/recording'].localRecordingRunning));
}

/**
 * Starts a recording of only the own audio and video from the dialog. Recording the whole meeting
 * needs the screen sharing picker of the browser, which the driver cannot operate either.
 *
 * @param {Participant} p - The participant who records.
 * @returns {Promise<void>}
 */
export async function startRecordingOnlySelf(p: Participant): Promise<void> {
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
 *
 * @param {Participant} p - The participant who records.
 * @param {string} fileName - The name of the file the recording is saved to.
 * @returns {Promise<void>}
 */
export async function stopRecordingAndWaitForFile(p: Participant, fileName: string): Promise<void> {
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
