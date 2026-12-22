import i18next from 'i18next';
import React, { useCallback, useMemo } from 'react';
import { makeStyles } from 'tss-react/mui';

import { openDialog } from '../../../base/dialog/actions';
import TranslationWithMarkup from '../../../base/i18n/components/web/TranslationWithMarkup';
import { createTranslationLineBreak, translate } from '../../../base/i18n/functions';
import Dialog from '../../../base/ui/components/web/Dialog';
import { onActivationKey } from '../../../base/ui/functions.web';
import { RecordingTranscriptionDialog } from '../../../recording/components/Recording';
import { openSettingsDialog } from '../../../settings/actions.web';
import { SETTINGS_TABS } from '../../../settings/constants';
import { toggleLanguageSelectorDialog } from '../../actions.web';
import AbstractLanguageSelectorDialog, {
    IAbstractLanguageSelectorDialogProps
} from '../AbstractLanguageSelectorDialog';

import LanguageList from './LanguageList';


const useStyles = makeStyles()(theme => {
    return {
        paragraphWrapper: {
            fontSize: '0.875rem',
            margin: '10px 0px',
            color: theme.palette.dialogText
        },
        spanWrapper: {
            fontWeight: 700,
            cursor: 'pointer',
            color: theme.palette.link01,
            '&:hover, &:focus-visible': {
                backgroundColor: theme.palette.languageSelectorHover,
                color: theme.palette.link01Hover
            }
        }
    };
});


const LanguageSelectorDialog = (props: IAbstractLanguageSelectorDialogProps) => {
    const { dispatch, language, listItems, onLanguageSelected, startWithRecordingDialog, subtitles, t } = props;

    const { classes: styles } = useStyles();

    const onSelected = useCallback((e: string) => {
        dispatch(toggleLanguageSelectorDialog());

        if (startWithRecordingDialog) {
            dispatch(openDialog('RecordingTranscriptionDialog', RecordingTranscriptionDialog, {
                recordAudioAndVideo: false
            }));
        } else {
            onLanguageSelected(e);
        }
    }, [ startWithRecordingDialog, language ]);

    const onSourceLanguageClick = useCallback(() => {
        dispatch(openSettingsDialog(SETTINGS_TABS.MORE, false));
    }, []);

    const onSourceLanguageKeyDown = useMemo(() => onActivationKey(onSourceLanguageClick), [ onSourceLanguageClick ]);

    return (
        <Dialog
            cancel = {{ hidden: true }}
            disableEnter = { true }
            ok = {{ hidden: true }}
            titleKey = 'transcribing.subtitles'>
            <p className = { styles.paragraphWrapper } >
                <TranslationWithMarkup
                    components = { [ <b key = 'source-language' />, createTranslationLineBreak() ] }
                    i18nKey = 'transcribing.sourceLanguageDesc'
                    values = {{ sourceLanguage: t(`languages:${i18next.language}`).toLowerCase() }} /><span
                    className = { styles.spanWrapper }
                    onClick = { onSourceLanguageClick }
                    onKeyDown = { onSourceLanguageKeyDown }
                    role = 'button'
                    tabIndex = { 0 }>{t('transcribing.sourceLanguageHere')}.</span>
            </p>
            <LanguageList
                items = { listItems }
                onLanguageSelected = { onSelected }
                selectedLanguage = { subtitles } />
        </Dialog>
    );
};

/*
 * We apply AbstractLanguageSelector to fill in the AbstractProps common
 * to both the web and native implementations.
 */
// eslint-disable-next-line new-cap
export default translate(AbstractLanguageSelectorDialog(LanguageSelectorDialog));
