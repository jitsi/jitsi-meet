import { batch } from 'react-redux';

import { IReduxState, IStore } from '../app/types';
import { APP_WILL_MOUNT, APP_WILL_UNMOUNT } from '../base/app/actionTypes';
import { getConferenceState } from '../base/conference/functions';
import { JitsiConferenceEvents } from '../base/lib-jitsi-meet';
import { MEDIA_TYPE as TRACK_MEDIA_TYPE } from '../base/media/constants';
import {
    isAudioMuted,
    isScreenshareMuted,
    isVideoMuted
} from '../base/media/functions';
import { raiseHand } from '../base/participants/actions';
import { getLocalParticipant, hasRaisedHand } from '../base/participants/functions';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import StateListenerRegistry from '../base/redux/StateListenerRegistry';
import { playSound, registerSound, unregisterSound } from '../base/sounds/actions';
import { isLocalVideoTrackDesktop } from '../base/tracks/functions';
import { hideNotification, showNotification } from '../notifications/actions';
import { NOTIFICATION_TIMEOUT_TYPE } from '../notifications/constants';
import { muteLocal } from '../video-menu/actions.any';

import {
    DISABLE_MODERATION,
    ENABLE_MODERATION,
    LOCAL_PARTICIPANT_APPROVED,
    LOCAL_PARTICIPANT_MODERATION_NOTIFICATION,
    LOCAL_PARTICIPANT_REJECTED,
    PARTICIPANT_APPROVED,
    PARTICIPANT_REJECTED,
    REQUEST_DISABLE_AUDIO_MODERATION,
    REQUEST_DISABLE_DESKTOP_MODERATION,
    REQUEST_DISABLE_VIDEO_MODERATION,
    REQUEST_ENABLE_AUDIO_MODERATION,
    REQUEST_ENABLE_DESKTOP_MODERATION,
    REQUEST_ENABLE_VIDEO_MODERATION
} from './actionTypes';
import {
    disableModeration,
    enableModeration,
    localParticipantApproved,
    localParticipantRejected,
    participantApproved,
    participantRejected
} from './actions';
import {
    ASKED_TO_UNMUTE_NOTIFICATION_ID,
    ASKED_TO_UNMUTE_SOUND_ID,
    AUDIO_MODERATION_NOTIFICATION_ID,
    DESKTOP_MODERATION_NOTIFICATION_ID,
    MEDIA_TYPE,
    MediaType,
    VIDEO_MODERATION_NOTIFICATION_ID,
} from './constants';
import { ASKED_TO_UNMUTE_FILE } from './sounds';

/**
 * The names of the actions which the asked to unmute notification offers.
 */
const UNMUTE_ACTION_NAME_KEYS = {
    [MEDIA_TYPE.AUDIO]: 'notify.unmute',
    [MEDIA_TYPE.DESKTOP]: 'notify.unmuteScreen',
    [MEDIA_TYPE.VIDEO]: 'notify.unmuteVideo'
};

/**
 * Hides the asked to unmute notification if it offers to unmute the given media type. The notification is sticky, thus
 * it has to be hidden once the local participant has unmuted in another way, or is not allowed to unmute any more.
 *
 * @param {Store} store - The redux store.
 * @param {MediaType} mediaType - The media type.
 * @returns {void}
 */
function _hideAskedToUnmuteNotification({ dispatch, getState }: IStore, mediaType: MediaType) {
    const notification = getState()['features/notifications'].notifications
        .find(({ uid }) => uid === ASKED_TO_UNMUTE_NOTIFICATION_ID);

    if (notification?.props.customActionNameKey?.includes(UNMUTE_ACTION_NAME_KEYS[mediaType])) {
        dispatch(hideNotification(ASKED_TO_UNMUTE_NOTIFICATION_ID));
    }
}

MiddlewareRegistry.register(({ dispatch, getState }) => next => action => {
    const { type } = action;
    const { conference } = getConferenceState(getState());

    switch (type) {
    case APP_WILL_MOUNT: {
        dispatch(registerSound(ASKED_TO_UNMUTE_SOUND_ID, ASKED_TO_UNMUTE_FILE));
        break;
    }
    case APP_WILL_UNMOUNT: {
        dispatch(unregisterSound(ASKED_TO_UNMUTE_SOUND_ID));
        break;
    }
    case LOCAL_PARTICIPANT_MODERATION_NOTIFICATION: {
        let titleKey;
        let uid = '';
        const localParticipant = getLocalParticipant(getState);
        const raisedHand = hasRaisedHand(localParticipant);

        switch (action.mediaType) {
        case MEDIA_TYPE.AUDIO: {
            titleKey = 'notify.moderationInEffectTitle';
            uid = AUDIO_MODERATION_NOTIFICATION_ID;
            break;
        }
        case MEDIA_TYPE.VIDEO: {
            titleKey = 'notify.moderationInEffectVideoTitle';
            uid = VIDEO_MODERATION_NOTIFICATION_ID;
            break;
        }
        case MEDIA_TYPE.DESKTOP: {
            titleKey = 'notify.moderationInEffectCSTitle';
            uid = DESKTOP_MODERATION_NOTIFICATION_ID;
            break;
        }
        }

        dispatch(showNotification({
            customActionNameKey: [ 'notify.raiseHandAction' ],
            customActionHandler: [ () => batch(() => {
                !raisedHand && dispatch(raiseHand(true));
                dispatch(hideNotification(uid));
            }) ],
            titleKey,
            uid
        }, NOTIFICATION_TIMEOUT_TYPE.MEDIUM));

        break;
    }
    case REQUEST_DISABLE_AUDIO_MODERATION: {
        conference?.disableAVModeration(MEDIA_TYPE.AUDIO);
        break;
    }
    case REQUEST_DISABLE_DESKTOP_MODERATION: {
        conference?.disableAVModeration(MEDIA_TYPE.DESKTOP);
        break;
    }
    case REQUEST_DISABLE_VIDEO_MODERATION: {
        conference?.disableAVModeration(MEDIA_TYPE.VIDEO);
        break;
    }
    case REQUEST_ENABLE_AUDIO_MODERATION: {
        conference?.enableAVModeration(MEDIA_TYPE.AUDIO);
        break;
    }
    case REQUEST_ENABLE_DESKTOP_MODERATION: {
        conference?.enableAVModeration(MEDIA_TYPE.DESKTOP);
        break;
    }
    case REQUEST_ENABLE_VIDEO_MODERATION: {
        conference?.enableAVModeration(MEDIA_TYPE.VIDEO);
        break;
    }
    case ENABLE_MODERATION: {
        if (typeof APP !== 'undefined') {
            APP.API.notifyModerationChanged(action.mediaType, true);
        }
        break;
    }
    case DISABLE_MODERATION: {
        if (typeof APP !== 'undefined') {
            APP.API.notifyModerationChanged(action.mediaType, false);
        }
        break;
    }
    case LOCAL_PARTICIPANT_APPROVED: {
        if (typeof APP !== 'undefined') {
            const local = getLocalParticipant(getState());

            APP.API.notifyParticipantApproved(local?.id, action.mediaType);
        }
        break;
    }
    case PARTICIPANT_APPROVED: {
        if (typeof APP !== 'undefined') {
            APP.API.notifyParticipantApproved(action.id, action.mediaType);
        }
        break;
    }
    case LOCAL_PARTICIPANT_REJECTED: {
        if (typeof APP !== 'undefined') {
            const local = getLocalParticipant(getState());

            APP.API.notifyParticipantRejected(local?.id, action.mediaType);
        }
        break;
    }
    case PARTICIPANT_REJECTED: {
        if (typeof APP !== 'undefined') {
            APP.API.notifyParticipantRejected(action.id, action.mediaType);
        }
        break;
    }
    }

    return next(action);
});

const registeredConferences = new WeakSet<object>();

/**
 * Hides the asked to unmute notification when the local participant unmutes in another way than with the notification,
 * e.g. with the toolbar or a keyboard shortcut.
 */
[
    {
        isUnmuted: (state: IReduxState) => !isAudioMuted(state),
        mediaType: MEDIA_TYPE.AUDIO
    },
    {
        isUnmuted: isLocalVideoTrackDesktop,
        mediaType: MEDIA_TYPE.DESKTOP
    },
    {
        isUnmuted: (state: IReduxState) => !isVideoMuted(state),
        mediaType: MEDIA_TYPE.VIDEO
    }
].forEach(({ isUnmuted, mediaType }) => {
    StateListenerRegistry.register(
        isUnmuted,
        (unmuted, store) => {
            unmuted && _hideAskedToUnmuteNotification(store, mediaType);
        });
});

/**
 * Registers a change handler for state['features/base/conference'].conference to
 * set the event listeners needed for the A/V moderation feature to operate.
 */
StateListenerRegistry.register(
    state => state['features/base/conference'].conference,
    (conference, { dispatch, getState }) => {
        if (conference && !registeredConferences.has(conference)) {
            registeredConferences.add(conference);

            // local participant is allowed to unmute
            conference.on(JitsiConferenceEvents.AV_MODERATION_APPROVED, ({ mediaType }: { mediaType: MediaType; }) => {
                if (getState()['features/base/conference'].conference !== conference) {
                    return;
                }

                dispatch(localParticipantApproved(mediaType));

                const customActionNameKey = [];
                const customActionHandler = [];

                if ((mediaType === MEDIA_TYPE.AUDIO || getState()['features/av-moderation'].audioUnmuteApproved)
                        && isAudioMuted(getState())) {
                    customActionNameKey.push(UNMUTE_ACTION_NAME_KEYS[MEDIA_TYPE.AUDIO]);
                    customActionHandler.push(() => {
                        dispatch(muteLocal(false, TRACK_MEDIA_TYPE.AUDIO));
                        dispatch(hideNotification(ASKED_TO_UNMUTE_NOTIFICATION_ID));
                    });
                }

                if ((mediaType === MEDIA_TYPE.DESKTOP || getState()['features/av-moderation'].desktopUnmuteApproved)
                        && isScreenshareMuted(getState())) {
                    customActionNameKey.push(UNMUTE_ACTION_NAME_KEYS[MEDIA_TYPE.DESKTOP]);
                    customActionHandler.push(() => {
                        dispatch(muteLocal(false, TRACK_MEDIA_TYPE.SCREENSHARE));
                        dispatch(hideNotification(ASKED_TO_UNMUTE_NOTIFICATION_ID));

                        // Since permission is requested by raising the hand, lower it not to rely on dominant speaker detection
                        // to clear the hand.
                        dispatch(raiseHand(false));
                    });
                }

                if ((mediaType === MEDIA_TYPE.VIDEO || getState()['features/av-moderation'].videoUnmuteApproved)
                        && isVideoMuted(getState())) {
                    customActionNameKey.push(UNMUTE_ACTION_NAME_KEYS[MEDIA_TYPE.VIDEO]);
                    customActionHandler.push(() => {
                        dispatch(muteLocal(false, TRACK_MEDIA_TYPE.VIDEO));
                        dispatch(hideNotification(ASKED_TO_UNMUTE_NOTIFICATION_ID));

                        // Since permission is requested by raising the hand, lower it not to rely on dominant speaker detection
                        // to clear the hand.
                        dispatch(raiseHand(false));
                    });
                }

                dispatch(showNotification({
                    titleKey: 'notify.hostAskedUnmute',
                    customActionNameKey,
                    customActionHandler,
                    uid: ASKED_TO_UNMUTE_NOTIFICATION_ID
                }, NOTIFICATION_TIMEOUT_TYPE.STICKY));

                dispatch(playSound(ASKED_TO_UNMUTE_SOUND_ID));
            });

            conference.on(JitsiConferenceEvents.AV_MODERATION_REJECTED, ({ mediaType }: { mediaType: MediaType; }) => {
                if (getState()['features/base/conference'].conference !== conference) {
                    return;
                }

                dispatch(localParticipantRejected(mediaType));
                _hideAskedToUnmuteNotification({
                    dispatch,
                    getState
                }, mediaType);
            });

            conference.on(JitsiConferenceEvents.AV_MODERATION_CHANGED, ({ enabled, mediaType, actor }: {
                actor: Object; enabled: boolean; mediaType: MediaType;
            }) => {
                if (getState()['features/base/conference'].conference !== conference) {
                    return;
                }

                enabled ? dispatch(enableModeration(mediaType, actor)) : dispatch(disableModeration(mediaType, actor));
            });

            // this is received by moderators
            conference.on(
                JitsiConferenceEvents.AV_MODERATION_PARTICIPANT_APPROVED,
                ({ participant, mediaType }: { mediaType: MediaType; participant: { _id: string; }; }) => {
                    if (getState()['features/base/conference'].conference !== conference) {
                        return;
                    }

                    const { _id: id } = participant;

                    dispatch(participantApproved(id, mediaType));
                });

            // this is received by moderators
            conference.on(
                JitsiConferenceEvents.AV_MODERATION_PARTICIPANT_REJECTED,
                ({ participant, mediaType }: { mediaType: MediaType; participant: { _id: string; }; }) => {
                    if (getState()['features/base/conference'].conference !== conference) {
                        return;
                    }

                    const { _id: id } = participant;

                    dispatch(participantRejected(id, mediaType));
                });
        }
    });
