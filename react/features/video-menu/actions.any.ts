import {
    AUDIO_MUTE,
    DESKTOP_MUTE,
    VIDEO_MUTE,
    createRemoteMuteConfirmedEvent,
    createToolbarEvent
} from '../analytics/AnalyticsEvents';
import { sendAnalytics } from '../analytics/functions';
import { IStore } from '../app/types';
import {
    rejectParticipantAudio,
    rejectParticipantDesktop,
    rejectParticipantVideo
} from '../av-moderation/actions';
import {
    MediaType as AVModerationMediaType,
    MEDIA_TYPE as AV_MODERATION_MEDIA_TYPE
} from '../av-moderation/constants';
import { canRejectParticipant } from '../av-moderation/functions';
import { getCurrentConference } from '../base/conference/functions';
import { setAudioMuted, setScreenshareMuted, setVideoMuted } from '../base/media/actions';
import {
    MEDIA_TYPE,
    MediaType,
    SCREENSHARE_MUTISM_AUTHORITY,
    VIDEO_MUTISM_AUTHORITY
} from '../base/media/constants';
import { muteRemoteParticipant } from '../base/participants/actions';
import { getParticipantById, getRemoteParticipants } from '../base/participants/functions';
import { isParticipantMediaMuted } from '../base/tracks/functions.any';

import { MUTE_ALL_IQS_PER_SECOND, MUTE_ALL_MESSAGES_PER_SECOND } from './constants';
import logger from './logger';

/**
 * The pending {@link muteAllParticipants} send per media type, so that a second request replaces the first one
 * instead of sending at twice the rate.
 */
const pendingMuteAll = new Map<MediaType, ReturnType<typeof setTimeout>>();

/**
 * Mutes the local participant.
 *
 * @param {boolean} enable - Whether to mute or unmute.
 * @param {MEDIA_TYPE} mediaType - The type of the media channel to mute.
 * @returns {Function}
 */
export function muteLocal(enable: boolean, mediaType: MediaType) {
    return (dispatch: IStore['dispatch']) => {
        switch (mediaType) {
        case MEDIA_TYPE.AUDIO: {
            sendAnalytics(createToolbarEvent(AUDIO_MUTE, { enable }));
            dispatch(setAudioMuted(enable, /* ensureTrack */ true));
            break;
        }
        case MEDIA_TYPE.SCREENSHARE: {
            sendAnalytics(createToolbarEvent(DESKTOP_MUTE, { enable }));
            dispatch(setScreenshareMuted(enable, SCREENSHARE_MUTISM_AUTHORITY.USER, /* ensureTrack */ true));
            break;
        }
        case MEDIA_TYPE.VIDEO: {
            sendAnalytics(createToolbarEvent(VIDEO_MUTE, { enable }));
            dispatch(setVideoMuted(enable, VIDEO_MUTISM_AUTHORITY.USER, /* ensureTrack */ true));
            break;
        }
        default: {
            logger.error(`Unsupported media type: ${mediaType}`);

            return;
        }
        }
    };
}

/**
 * Mutes the remote participant with the given ID.
 *
 * @param {string} participantId - ID of the participant to mute.
 * @param {MEDIA_TYPE} mediaType - The type of the media channel to mute.
 * @returns {Function}
 */
export function muteRemote(participantId: string, mediaType: MediaType) {
    return (dispatch: IStore['dispatch']) => {
        sendAnalytics(createRemoteMuteConfirmedEvent(participantId, mediaType));

        // TODO(saghul): reconcile these 2 types.
        const muteMediaType = mediaType === MEDIA_TYPE.SCREENSHARE ? 'desktop' : mediaType;

        dispatch(muteRemoteParticipant(participantId, muteMediaType));
    };
}

/**
 * Mutes the remote participant with the given ID, and removes it from the A/V moderation whitelist.
 *
 * The order of the two operations is important. Jicofo mutes a participant on the bridge only if the participant
 * is not allowed to unmute when jicofo receives the mute request. Jicofo does not calculate the mute state again
 * when the whitelist changes. If the mute request is sent first, the participant is still on the whitelist, thus
 * jicofo only forwards the mute request to the participant. A participant that does not obey the mute request
 * continues to send media until the moderator mutes it a second time.
 *
 * @param {string} participantId - ID of the participant to mute.
 * @param {MEDIA_TYPE} mediaType - The type of the media channel to mute.
 * @returns {Function}
 */
export function muteRemoteAndReject(participantId: string, mediaType: MediaType) {
    return (dispatch: IStore['dispatch']) => {
        if (mediaType === MEDIA_TYPE.AUDIO) {
            dispatch(rejectParticipantAudio(participantId));
        } else if (mediaType === MEDIA_TYPE.VIDEO) {
            dispatch(rejectParticipantVideo(participantId));
        } else if (mediaType === MEDIA_TYPE.SCREENSHARE) {
            dispatch(rejectParticipantDesktop(participantId));
        }

        dispatch(muteRemote(participantId, mediaType));
    };
}

/**
 * Mutes all participants.
 *
 * Each participant costs one mute IQ to jicofo and, when A/V moderation allowed it to unmute, one reject message to
 * the A/V moderation component. Prosody closes a session that sends these faster than its rate limit, so the
 * requests go out in batches of {@link MUTE_ALL_IQS_PER_SECOND} IQs and {@link MUTE_ALL_MESSAGES_PER_SECOND}
 * messages per second. A participant that is already muted and has nothing to reject is skipped.
 *
 * @param {Array<string>} exclude - Array of participant IDs to not mute.
 * @param {MEDIA_TYPE} mediaType - The media type to mute.
 * @returns {Function}
 */
export function muteAllParticipants(exclude: Array<string>, mediaType: MediaType) {
    return (dispatch: IStore['dispatch'], getState: IStore['getState']) => {
        const conference = getCurrentConference(getState());
        const queue = Array.from(getRemoteParticipants(getState()).keys()).filter(id => !exclude.includes(id));
        const moderationMediaType = mediaType === MEDIA_TYPE.SCREENSHARE
            ? AV_MODERATION_MEDIA_TYPE.DESKTOP : mediaType as AVModerationMediaType;

        clearTimeout(pendingMuteAll.get(mediaType));
        pendingMuteAll.delete(mediaType);

        const sendBatch = () => {
            const state = getState();

            if (getCurrentConference(state) !== conference) {
                pendingMuteAll.delete(mediaType);

                return;
            }

            let iqs = 0;
            let messages = 0;

            while (queue.length) {
                const participant = getParticipantById(state, queue[0]);
                const reject = canRejectParticipant(participant, moderationMediaType, state);

                // The mute IQ goes out after a reject even for a muted participant. Jicofo mutes on the bridge only
                // a participant that is not allowed to unmute when the mute IQ arrives.
                if (!participant || participant.fakeParticipant
                        || (!reject && isParticipantMediaMuted(participant, mediaType, state))) {
                    queue.shift();
                    continue;
                }

                if (iqs >= MUTE_ALL_IQS_PER_SECOND || (reject && messages >= MUTE_ALL_MESSAGES_PER_SECOND)) {
                    break;
                }

                queue.shift();
                iqs++;

                if (reject) {
                    messages++;
                    dispatch(muteRemoteAndReject(participant.id, mediaType));
                } else {
                    dispatch(muteRemote(participant.id, mediaType));
                }
            }

            if (queue.length) {
                pendingMuteAll.set(mediaType, setTimeout(sendBatch, 1000));
            } else {
                pendingMuteAll.delete(mediaType);
            }
        };

        sendBatch();
    };
}
