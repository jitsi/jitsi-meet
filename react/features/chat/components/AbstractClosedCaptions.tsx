import React, { ComponentType, useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { IReduxState } from '../../app/types';
import { MEET_FEATURES } from '../../base/jwt/constants';
import { IMessageGroup, groupMessagesBySender } from '../../base/util/messageGrouping';
import { maybeShowPremiumFeatureDialog } from '../../jaas/actions';
import { openRecordingTranscriptionDialog } from '../../recording/actions';
import { setRequestingSubtitles } from '../../subtitles/actions.any';
import { canStartSubtitles } from '../../subtitles/functions.any';
import { ISubtitle } from '../../subtitles/types';
import { isTranscribing } from '../../transcribing/functions';

export type AbstractProps = {
    canStartSubtitles: boolean;
    filteredSubtitles: ISubtitle[];
    groupedSubtitles: IMessageGroup<ISubtitle>[];
    isButtonPressed: boolean;
    isTranscribing: boolean;
    startClosedCaptions: () => void;
};

const AbstractClosedCaptions = (Component: ComponentType<AbstractProps>) => () => {
    const dispatch = useDispatch();
    const subtitles = useSelector((state: IReduxState) => state['features/subtitles'].subtitlesHistory);
    const language = useSelector((state: IReduxState) => state['features/subtitles']._language);
    const selectedLanguage = language?.replace('translation-languages:', '');
    const _isTranscribing = useSelector(isTranscribing);
    const _canStartSubtitles = useSelector(canStartSubtitles);
    const [ isButtonPressed, setButtonPressed ] = useState(false);
    const subtitlesError = useSelector((state: IReduxState) => state['features/subtitles']._hasError);
    const isAsyncTranscriptionEnabled = useSelector((state: IReduxState) =>
        state['features/base/conference'].conference?.getMetadataHandler()?.getMetadata()?.asyncTranscription);

    const filteredSubtitles = useMemo(() => {
        const transcriptionMessages = new Map<string, ISubtitle>();
        const translationMessages = selectedLanguage ? new Map<string, ISubtitle>() : null;

        for (const subtitle of subtitles) {
            if (subtitle.isTranscription) {
                transcriptionMessages.set(subtitle.id, subtitle);
            } else if (translationMessages && subtitle.language === selectedLanguage) {
                translationMessages.set(subtitle.id, subtitle);
            }
        }

        if (!translationMessages) {
            // When no language is selected, show all original transcriptions.
            return Array.from(transcriptionMessages.values());
        }

        // When a language is selected, for each finalized transcription message:
        // 1. Use its translation if available
        // 2. Fall back to the original transcription if no translation exists
        const result: ISubtitle[] = [];

        for (const message of transcriptionMessages.values()) {
            if (!message.interim) {
                result.push(translationMessages.get(message.id) ?? message);
            }
        }

        return result;
    }, [ subtitles, selectedLanguage ]);

    const groupedSubtitles = useMemo(() =>
        groupMessagesBySender(filteredSubtitles), [ filteredSubtitles ]);

    const startClosedCaptions = useCallback(() => {
        if (dispatch(maybeShowPremiumFeatureDialog(MEET_FEATURES.RECORDING))) {
            return;
        }

        if (isAsyncTranscriptionEnabled) {
            dispatch(openRecordingTranscriptionDialog({ recordAudioAndVideo: false }));
        } else {
            if (isButtonPressed) {
                return;
            }
            dispatch(setRequestingSubtitles(true, false, null));
            setButtonPressed(true);
        }

    }, [ isAsyncTranscriptionEnabled, dispatch, isButtonPressed, setButtonPressed ]);

    useEffect(() => {
        if (subtitlesError && isButtonPressed && !isAsyncTranscriptionEnabled) {
            setButtonPressed(false);
        }
    }, [ subtitlesError, isButtonPressed, isAsyncTranscriptionEnabled ]);

    useEffect(() => {
        if (!_isTranscribing && isButtonPressed && !isAsyncTranscriptionEnabled) {
            setButtonPressed(false);
        }
    }, [ _isTranscribing, isButtonPressed, isAsyncTranscriptionEnabled ]);

    useEffect(() => {
        if (isButtonPressed && !isAsyncTranscriptionEnabled) {
            setButtonPressed(false);
        }
    }, [ isButtonPressed, isAsyncTranscriptionEnabled ]);

    return (
        <Component
            canStartSubtitles = { _canStartSubtitles }
            filteredSubtitles = { filteredSubtitles }
            groupedSubtitles = { groupedSubtitles }
            isButtonPressed = { isButtonPressed }
            isTranscribing = { _isTranscribing }
            startClosedCaptions = { startClosedCaptions } />
    );
};

export default AbstractClosedCaptions;

