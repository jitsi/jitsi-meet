import React, { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

import { IReduxState } from '../../../../app/types';
import Dialog from '../../../../base/ui/components/web/Dialog';
import { grantRecordingConsent, grantRecordingConsentAndUnmute } from '../../../actions.web';


/**
 * Component that renders the dialog for explicit consent for recordings.
 * The prejoin mute state is read from Redux by the action creator.
 *
 * @returns {JSX.Element}
 */
export default function RecordingConsentDialog() {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const { recordings } = useSelector((state: IReduxState) => state['features/base/config']);
    const { consentLearnMoreLink } = recordings ?? {};

    useEffect(() => {
        APP.API.notifyRecordingConsentDialogOpen(true);

        return () => {
            APP.API.notifyRecordingConsentDialogOpen(false);
        };
    }, []);

    const consent = useCallback(() => {
        dispatch(grantRecordingConsent());
    }, []);

    const consentAndUnmute = useCallback(() => {
        dispatch(grantRecordingConsentAndUnmute());
    }, []);

    return (
        <Dialog
            back = {{
                hidden: false,
                onClick: consentAndUnmute,
                translationKey: 'dialog.UnderstandAndUnmute'
            }}
            cancel = {{ hidden: true }}

            // Granting the consent hides the dialog. Hidden before that, it would be taken for unanswered.
            disableAutoHideOnSubmit = { true }
            disableBackdropClose = { true }
            disableEscape = { true }
            hideCloseButton = { true }
            ok = {{ translationKey: 'dialog.Understand' }}
            onSubmit = { consent }
            titleKey = 'dialog.recordingInProgressTitle'>
            { t('dialog.recordingInProgressDescription') }
            { consentLearnMoreLink && (
                <>
                    {' '}
                    <a
                        href = { consentLearnMoreLink }
                        rel = 'noopener noreferrer'
                        target = '_blank'>
                        { t('dialog.learnMore') }
                    </a>
                    {'.'}
                </>
            ) }
        </Dialog>
    );
}
