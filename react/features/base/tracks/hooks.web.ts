import { useEffect, useState } from 'react';

import { JitsiTrackEvents } from '../lib-jitsi-meet';

import { ITrack } from './types';

/**
 * The audio level above which someone is shown as speaking.
 */
const SPEAKING_AUDIO_LEVEL = 0.009;

/**
 * Whether there is speech on an audio track right now. Web only: there are no audio levels on mobile.
 *
 * @param {ITrack|undefined} track - The audio track.
 * @param {number} [holdMs] - How long to go on after the last sound, to bridge the gaps between words.
 * @returns {boolean}
 */
export function useIsSpeaking(track?: ITrack, holdMs = 0): boolean {
    const [ isSpeaking, setIsSpeaking ] = useState(false);
    const jitsiTrack = track?.jitsiTrack;

    useEffect(() => {
        if (!jitsiTrack) {
            return;
        }

        let holdTimeout: number | undefined;

        const onAudioLevel = (level: number) => {
            const isLoud = level > SPEAKING_AUDIO_LEVEL;

            if (isLoud || !holdMs) {
                setIsSpeaking(isLoud);
            }

            // Counted from the last sound: a track whose audio is cut off reports no quiet level.
            if (isLoud && holdMs) {
                window.clearTimeout(holdTimeout);
                holdTimeout = window.setTimeout(() => setIsSpeaking(false), holdMs);
            }
        };

        jitsiTrack.on(JitsiTrackEvents.TRACK_AUDIO_LEVEL_CHANGED, onAudioLevel);

        return () => {
            jitsiTrack.off(JitsiTrackEvents.TRACK_AUDIO_LEVEL_CHANGED, onAudioLevel);
            window.clearTimeout(holdTimeout);
            setIsSpeaking(false);
        };
    }, [ holdMs, jitsiTrack ]);

    return isSpeaking;
}
