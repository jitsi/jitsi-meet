import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';

import { IReduxState } from '../../../app/types';
import { IGUMPendingState } from '../../../base/media/types';
import { getLocalTrack } from '../../../base/tracks/functions.any';

// Separate the live update from the focused button's pressed-state event.
const ANNOUNCEMENT_DELAY_MS = 200;

const STATUS_DURATION_MS = 1500;

const messages = {
    audio: {
        muted: 'toolbar.accessibilityLabel.microphoneMuted',
        unmuted: 'toolbar.accessibilityLabel.microphoneUnmuted'
    },
    video: {
        muted: 'toolbar.accessibilityLabel.videoStopped',
        unmuted: 'toolbar.accessibilityLabel.videoStarted'
    }
};

/**
 * Announce settled local track changes even when a mouse click releases toolbar focus.
 *
 * @param {Object} props - The local media type to monitor.
 * @returns {ReactElement}
 */
export default function LocalTrackStatus({ mediaType }: { mediaType: 'audio' | 'video'; }) {
    const { t } = useTranslation();
    const trackMuted = useSelector((state: IReduxState) =>
        getLocalTrack(state['features/base/tracks'], mediaType)?.muted);
    const { gumPending, muted: requestedMute } = useSelector((state: IReduxState) => state['features/base/media'][mediaType]);

    // A missing track can mean a device switch. Wait for the track to match the requested state.
    const muted = Boolean(requestedMute);
    const settled = gumPending === IGUMPendingState.NONE && (trackMuted ?? true) === muted;
    const skipInitialCapture = useSelector((state: IReduxState) => state['features/base/config'].disableInitialGUM);

    // With on-demand capture, the first missing track is off even when media defaults to unmuted.
    const announcedMuted = useRef(skipInitialCapture && trackMuted === undefined ? true : muted);
    const [ message, setMessage ] = useState('');

    useEffect(() => {
        if (!settled || muted === announcedMuted.current) {
            return;
        }

        const timer = window.setTimeout(() => {
            announcedMuted.current = muted;
            setMessage(t(messages[mediaType][muted ? 'muted' : 'unmuted']));
        }, ANNOUNCEMENT_DELAY_MS);

        return () => window.clearTimeout(timer);
    }, [ mediaType, muted, settled, t ]);

    useEffect(() => {
        if (message) {
            const timer = window.setTimeout(() => setMessage(''), STATUS_DURATION_MS);

            return () => window.clearTimeout(timer);
        }
    }, [ message ]);

    return (
        <span
            className = 'sr-only'
            role = 'status'>
            { message }
        </span>
    );
}
