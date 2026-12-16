import { IStore } from '../app/types';
import { openSheet } from '../base/dialog/actions';
import { navigate } from '../mobile/navigation/components/conference/ConferenceNavigationContainerRef';
import { screen } from '../mobile/navigation/routes';

import { showStartRecordingNotificationWithCallback } from './actions.any';
import HighlightDialog from './components/Recording/native/HighlightDialog';

export * from './actions.any';

/**
 * Opens the highlight dialog.
 *
 * @returns {Function}
 */
export function openHighlightDialog() {
    return (dispatch: IStore['dispatch']) => {
        dispatch(openSheet(HighlightDialog));
    };
}

/**
 * Opens the recording and transcription screen. On native it is a screen of the conference navigator, so it is
 * opened by navigating to it rather than as a dialog: that gives it the navigator's header and back button, and
 * lets it close itself by navigating back.
 *
 * @param {Object} params - The parameters of the screen.
 * @param {boolean} params.recordAudioAndVideo - Pass {@code false} to open with the transcription options
 * expanded, putting the focus on transcription.
 * @returns {Function}
 */
export function openRecordingTranscriptionDialog(params?: { recordAudioAndVideo?: boolean; }) {
    return () => {
        navigate(screen.conference.recording, params);
    };
}

/**
 * Displays the notification suggesting to start the recording.
 *
 * @returns {void}
 */
export function showStartRecordingNotification() {
    return (dispatch: IStore['dispatch']) => {
        const openDialogCallback = () => dispatch(openRecordingTranscriptionDialog());

        dispatch(showStartRecordingNotificationWithCallback(openDialogCallback));
    };
}
