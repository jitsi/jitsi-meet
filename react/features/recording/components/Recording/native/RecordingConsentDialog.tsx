import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import Dialog from 'react-native-dialog';
import { useDispatch, useSelector } from 'react-redux';

import { IReduxState } from '../../../../app/types';
import ConfirmDialog from '../../../../base/dialog/components/native/ConfirmDialog';
import { setAudioMuted, setAudioUnmutePermissions, setVideoMuted, setVideoUnmutePermissions } from '../../../../base/media/actions';
import { VIDEO_MUTISM_AUTHORITY } from '../../../../base/media/constants';
import Link from '../../../../base/react/components/native/Link';
import { setPendingConsent } from '../../../actions.any';
import { IRecordingConsentDialogProps } from '../../../reducer';
import styles from '../styles.native';

/**
 * Component that renders the dialog for explicit consent for recordings.
 *
 * @param {IRecordingConsentDialogProps} props - The component props.
 * @returns {JSX.Element}
 */
export default function RecordingConsentDialog({ audioWasMuted = false, videoWasMuted = false }: IRecordingConsentDialogProps) {
    const dispatch = useDispatch();
    const { t } = useTranslation();
    const { recordings } = useSelector((state: IReduxState) => state['features/base/config']);
    const { consentLearnMoreLink } = recordings ?? {};

    const consent = useCallback(() => {
        dispatch(setPendingConsent());
        dispatch(setAudioUnmutePermissions(false, true));
        dispatch(setVideoUnmutePermissions(false, true));

        return true;
    }, []);

    const consentAndUnmute = useCallback(() => {
        dispatch(setPendingConsent());
        dispatch(setAudioUnmutePermissions(false, true));
        dispatch(setVideoUnmutePermissions(false, true));

        // Restore to the mute state before consent was requested.
        dispatch(setAudioMuted(audioWasMuted, false));
        dispatch(setVideoMuted(videoWasMuted, VIDEO_MUTISM_AUTHORITY.USER, false));

        return true;
    }, [ audioWasMuted, videoWasMuted ]);

    return (
        <ConfirmDialog
            backLabel = { 'dialog.UnderstandAndUnmute' }
            confirmLabel = { 'dialog.Understand' }
            isBackHidden = { false }
            isCancelHidden = { true }
            onBack = { consentAndUnmute }
            onSubmit = { consent }
            title = { 'dialog.recordingInProgressTitle' }
            verticalButtons = { true }>
            <Dialog.Description>
                {t('dialog.recordingInProgressDescription')}
                {consentLearnMoreLink && (
                    <Link
                        style = { styles.learnMoreLink }
                        url = { consentLearnMoreLink }>
                        {` (${t('dialog.learnMore')})`}
                    </Link>
                )}
                {'.'}
            </Dialog.Description>
        </ConfirmDialog>
    );
}
