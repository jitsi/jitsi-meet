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
