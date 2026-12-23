import { batch } from 'react-redux';

import { IStore } from '../app/types';
import {
    CONFERENCE_JOIN_IN_PROGRESS,
    CONFERENCE_LEFT,
    UPDATE_CONFERENCE_METADATA
} from '../base/conference/actionTypes';
import { getCurrentConference } from '../base/conference/functions';
import { IJitsiConference } from '../base/conference/reducer';
import { SET_CONFIG } from '../base/config/actionTypes';
import { MEDIA_TYPE } from '../base/media/constants';
import { PARTICIPANT_LEFT } from '../base/participants/actionTypes';
import { participantJoined, participantLeft, pinParticipant } from '../base/participants/actions';
import { getLocalParticipant, getParticipantById, getParticipantDisplayName } from '../base/participants/functions';
import { FakeParticipant } from '../base/participants/types';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import { SET_DYNAMIC_BRANDING_DATA } from '../dynamic-branding/actionTypes';
import { showWarningNotification } from '../notifications/actions';
import { NOTIFICATION_TIMEOUT_TYPE } from '../notifications/constants';

import { RESET_SHARED_VIDEO_STATUS, SET_SHARED_VIDEO_STATUS } from './actionTypes';
import {
    hideConfirmPlayingDialog,
    resetSharedVideoStatus,
    setAllowedUrlDomians,
    setConfirmShowVideo,
    setSharedVideoStatus,
    showConfirmPlayingDialog,
    stopSharedVideo
} from './actions';
import {
    DEFAULT_ALLOWED_URL_DOMAINS,
    PLAYBACK_START,
    PLAYBACK_STATUSES,
    SHARED_VIDEO,
    VIDEO_PLAYER_PARTICIPANT_NAME
} from './constants';
import {
    isShareVideoDisabled,
    isSharedVideoEnabled,
    isSharingStatus,
    isURLAllowedForSharedVideo,
    sendShareVideoCommand
} from './functions';
import logger from './logger';


/**
 * Middleware that captures actions related to video sharing and updates
 * components not hooked into redux.
 *
 * @param {Store} store - The redux store.
 * @returns {Function}
 */
MiddlewareRegistry.register(store => next => action => {
    const { dispatch, getState } = store;

    if (!isSharedVideoEnabled(getState())) {
        return next(action);
    }

    switch (action.type) {
    case CONFERENCE_JOIN_IN_PROGRESS: {
        const { conference } = action;
        const localParticipantId = getLocalParticipant(getState())?.id;

        conference.addCommandListener(SHARED_VIDEO,
            ({ value, attributes }: { attributes: {
                muted: string; state: string; time: string; }; value: string; },
            from: string) => {
                const state = getState();
                const sharedVideoStatus = attributes.state;

                const { ownerId } = state['features/shared-video'];

                if (ownerId && ownerId !== from) {
                    logger.warn(
                        `User with id: ${from} sent shared video command: ${sharedVideoStatus} while we are playing.`);

                    return;
                }

                const videoParticipant = getParticipantById(state, value);

                // The command only ever adds or removes the shared video placeholder, never another participant.
                if (videoParticipant && videoParticipant.fakeParticipant !== FakeParticipant.SharedVideo) {
                    logger.warn(`User with id: ${from} sent shared video command: ${sharedVideoStatus} for ${value}.`);

                    return;
                }

                const { pendingConfirm } = state['features/shared-video'];

                if (isSharingStatus(sharedVideoStatus)) {
                    // Only our start command makes us the owner. Any other command of ours that comes back while
                    // we are not the owner was sent before we stopped the video, and must not start it again.
                    if (!ownerId && localParticipantId === from && sharedVideoStatus !== PLAYBACK_START) {
                        return;
                    }

                    // confirmShowVideo is undefined the first time we receive
                    // when confirmShowVideo is false we ignore everything except stop that resets it
                    if (state['features/shared-video'].confirmShowVideo === false) {
                        // Keep the asked video as its sharer plays it, to start it there once confirmed.
                        if (pendingConfirm?.from === from && pendingConfirm.videoUrl === value
                                && (pendingConfirm.attributes.state !== attributes.state
                                    || pendingConfirm.attributes.time !== attributes.time
                                    || pendingConfirm.attributes.muted !== attributes.muted)) {
                            dispatch(setConfirmShowVideo(false, { ...pendingConfirm, attributes }));
                        }

                        return;
                    }

                    if (isURLAllowedForSharedVideo(value, state['features/shared-video'].allowedUrlDomains, true)
                        || localParticipantId === from
                        || state['features/shared-video'].confirmShowVideo // if confirmed skip asking again

                        // jibri cannot confirm the dialog, just play
                        || (state['features/base/config'].iAmRecorder && conference.isHidden())) {
                        handleSharingVideoStatus(store, value, {
                            ...attributes,
                            from
                        }, conference);
                    } else {
                        dispatch(showConfirmPlayingDialog(getParticipantDisplayName(state, from), {
                            attributes,
                            conference,
                            from,
                            videoUrl: value
                        }, video => handleSharingVideoStatus(store, video.videoUrl, {
                            ...video.attributes,
                            from: video.from
                        }, video.conference)));
                    }

                    return;
                }

                // Only the sharer of the asked video ends the request.
                if (sharedVideoStatus === 'stop' && (!pendingConfirm || pendingConfirm.from === from)) {
                    if (state['features/shared-video'].confirmShowVideo === false) {
                        dispatch(showWarningNotification({
                            titleKey: 'dialog.shareVideoLinkStopped',
                            titleArguments: {
                                name: getParticipantDisplayName(state, from)
                            }
                        }, NOTIFICATION_TIMEOUT_TYPE.LONG));
                    }

                    dispatch(hideConfirmPlayingDialog());

                    if (videoParticipant) {
                        dispatch(participantLeft(value, conference, {
                            fakeParticipant: FakeParticipant.SharedVideo
                        }));
                    }

                    if (localParticipantId !== from) {
                        dispatch(resetSharedVideoStatus());
                    }
                }
            }
        );
        break;
    }
    case CONFERENCE_LEFT:
        dispatch(setAllowedUrlDomians(DEFAULT_ALLOWED_URL_DOMAINS));
        dispatch(resetSharedVideoStatus());
        break;
    case PARTICIPANT_LEFT: {
        const state = getState();
        const conference = getCurrentConference(state);
        const { ownerId: stateOwnerId, pendingConfirm, videoUrl: statevideoUrl } = state['features/shared-video'];

        if (action.participant.id === stateOwnerId) {
            const videoParticipant = statevideoUrl ? getParticipantById(state, statevideoUrl) : undefined;

            batch(() => {
                dispatch(resetSharedVideoStatus());

                // The id may belong to a participant that joined after the shared video was started with it.
                if (videoParticipant?.fakeParticipant === FakeParticipant.SharedVideo) {
                    dispatch(participantLeft(statevideoUrl ?? '', conference, {
                        fakeParticipant: FakeParticipant.SharedVideo
                    }));
                }
            });
        } else if (action.participant.id === pendingConfirm?.from) {
            // The sharer left before being answered, and nobody will stop the video for them.
            batch(() => {
                dispatch(hideConfirmPlayingDialog());
                dispatch(resetSharedVideoStatus());
            });
        }
        break;
    }
    case UPDATE_CONFERENCE_METADATA: {
        const result = next(action);
        const state = getState();
        const { ownerId, status } = state['features/shared-video'];

        // A moderator restricted video sharing while the local participant shares a video,
        // and the local participant does not have the permission for it.
        if (isShareVideoDisabled(state)
                && ownerId === getLocalParticipant(state)?.id
                && isSharingStatus(status ?? '')) {
            dispatch(stopSharedVideo());
            dispatch(showWarningNotification({
                titleKey: 'notify.sharedVideoRestricted'
            }, NOTIFICATION_TIMEOUT_TYPE.LONG));
        }

        return result;
    }
    case SET_CONFIG:
    case SET_DYNAMIC_BRANDING_DATA: {
        const result = next(action);
        const state = getState();
        const { sharedVideoAllowedURLDomains: allowedURLDomainsFromConfig = [] } = state['features/base/config'];
        const { sharedVideoAllowedURLDomains: allowedURLDomainsFromBranding = [] } = state['features/dynamic-branding'];

        dispatch(setAllowedUrlDomians([
            ...DEFAULT_ALLOWED_URL_DOMAINS,
            ...allowedURLDomainsFromBranding,
            ...allowedURLDomainsFromConfig
        ]));

        return result;
    }
    case SET_SHARED_VIDEO_STATUS: {
        const state = getState();
        const conference = getCurrentConference(state);
        const localParticipantId = getLocalParticipant(state)?.id;
        const { videoUrl, status, ownerId, time, muted, volume } = action;
        const operator = status === PLAYBACK_STATUSES.PLAYING ? 'is' : '';

        logger.debug(`User with id: ${ownerId} ${operator} ${status} video sharing.`);

        if (typeof APP !== 'undefined') {
            APP.API.notifyAudioOrVideoSharingToggled(MEDIA_TYPE.VIDEO, status, ownerId);
        }

        // when setting status we need to send the command for that, but not do it for the start command
        // as we are sending the command in playSharedVideo and setting the start status once
        // we receive the response, this way we will start the video at the same time when remote participants
        // start it, on receiving the command
        if (status === 'start') {
            break;
        }

        if (localParticipantId === ownerId) {
            sendShareVideoCommand({
                conference,
                localParticipantId,
                muted,
                status,
                time,
                id: videoUrl,
                volume
            });
        }
        break;
    }
    case RESET_SHARED_VIDEO_STATUS: {
        const state = getState();
        const localParticipantId = getLocalParticipant(state)?.id;
        const { ownerId: stateOwnerId, videoUrl: statevideoUrl } = state['features/shared-video'];

        if (!stateOwnerId) {
            break;
        }

        logger.debug(`User with id: ${stateOwnerId} stop video sharing.`);

        if (typeof APP !== 'undefined') {
            APP.API.notifyAudioOrVideoSharingToggled(MEDIA_TYPE.VIDEO, 'stop', stateOwnerId);
        }

        if (localParticipantId === stateOwnerId) {
            const conference = getCurrentConference(state);

            sendShareVideoCommand({
                conference,
                id: statevideoUrl ?? '',
                localParticipantId,
                muted: true,
                status: 'stop',
                time: 0,
                volume: 0
            });
        }
        break;
    }
    }

    return next(action);
});

/**
 * Handles the playing, pause and start statuses for the shared video.
 * Dispatches participantJoined event and, if necessary, pins it.
 * Sets the SharedVideoStatus if the event was triggered by the local user.
 *
 * @param {Store} store - The redux store.
 * @param {string} videoUrl - The id of the video to the shared.
 * @param {Object} attributes - The attributes received from the share video command.
 * @param {JitsiConference} conference - The current conference.
 * @returns {void}
 */
function handleSharingVideoStatus(store: IStore, videoUrl: string,
        { state, time, from, muted }: { from: string; muted: string; state: string; time: string; },
        conference: IJitsiConference) {
    const { dispatch, getState } = store;
    const localParticipantId = getLocalParticipant(getState())?.id;
    const oldStatus = getState()['features/shared-video']?.status ?? '';
    const oldVideoUrl = getState()['features/shared-video'].videoUrl;

    if (oldVideoUrl && oldVideoUrl !== videoUrl) {
        logger.warn(
            `User with id: ${from} sent videoUrl: ${videoUrl} while we are playing: ${oldVideoUrl}`);

        return;
    }

    // If the video was not started (no participant) we want to create the participant
    // this can be triggered by start, but also by paused or playing
    // commands (joining late) and getting the current state
    if (state === PLAYBACK_START || !isSharingStatus(oldStatus)) {
        const youtubeId = videoUrl.match(/http/) ? false : videoUrl;
        const avatarURL = youtubeId ? `https://img.youtube.com/vi/${youtubeId}/0.jpg` : '';

        dispatch(participantJoined({
            conference,
            fakeParticipant: FakeParticipant.SharedVideo,
            id: videoUrl,
            avatarURL,
            name: VIDEO_PLAYER_PARTICIPANT_NAME
        }));

        dispatch(pinParticipant(videoUrl));

        if (localParticipantId === from) {
            dispatch(setSharedVideoStatus({
                videoUrl,
                status: state,
                time: Number(time),
                ownerId: localParticipantId
            }));
        }
    }

    if (localParticipantId !== from) {
        dispatch(setSharedVideoStatus({
            muted: muted === 'true',
            ownerId: from,
            status: state,
            time: Number(time),
            videoUrl
        }));
    }
}
