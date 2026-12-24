import { differenceWith, isEqual } from 'lodash-es';

import { IStore } from '../app/types';
import {
    CONFERENCE_FAILED,
    CONFERENCE_JOIN_IN_PROGRESS,
    CONFERENCE_LEFT,
    CONFERENCE_WILL_LEAVE
} from '../base/conference/actionTypes';
import { getCurrentConference } from '../base/conference/functions';
import { PARTICIPANT_LEFT } from '../base/participants/actionTypes';
import { pinParticipant } from '../base/participants/actions';
import { getParticipantById, getPinnedParticipant } from '../base/participants/functions';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import { addStageParticipant, setFilmstripVisible, togglePinStageParticipant } from '../filmstrip/actions';
import { getPinnedActiveParticipants } from '../filmstrip/functions';
import { setTileView } from '../video-layout/actions.any';

import {
    setFollowMeMaxStageParticipants,
    setFollowMeModerator,
    setFollowMeState
} from './actions';
import { FOLLOW_ME_COMMAND } from './constants';
import {
    IPinnedStageParticipant,
    isFollowMeActive,
    parseMaxStageParticipants,
    parsePinnedStageParticipants
} from './functions';
import logger from './logger';

import './subscriber';

/**
 * The timeout after which a follow-me command that has been received will be
 * ignored if not consumed.
 *
 * @type {number} in seconds
 * @private
 */
const _FOLLOW_ME_RECEIVED_TIMEOUT = 30;

/**
 * An instance of a timeout used as a workaround when attempting to pin a
 * non-existent participant, which may be caused by participant join information
 * not being received yet.
 *
 * @type {TimeoutID}
 */
let nextOnStageTimeout: number | undefined;

/**
 * Represents "Follow Me" feature which enables a moderator to (partially)
 * control the user experience/interface (e.g. Filmstrip visibility) of (other)
 * non-moderator participant.
 */
MiddlewareRegistry.register(store => next => action => {
    switch (action.type) {
    case CONFERENCE_JOIN_IN_PROGRESS: {
        const { conference } = action;

        _clearNextOnStageTimeout();
        conference.addCommandListener(
            FOLLOW_ME_COMMAND, ({ attributes }: any, id: string) => {
                if (getCurrentConference(store.getState()) === conference) {
                    _onFollowMeCommand(attributes, id, store);
                }
            });
        break;
    }
    case CONFERENCE_FAILED:
    case CONFERENCE_LEFT:
    case CONFERENCE_WILL_LEAVE: {
        const state = store.getState();
        const currentConference = getCurrentConference(state);
        const isThisConference = !action.conference || !currentConference || action.conference === currentConference;

        if (isThisConference) {
            _clearNextOnStageTimeout();

            if (isFollowMeActive(state) || state['features/follow-me'].maxStageParticipants !== undefined) {
                store.dispatch(setFollowMeModerator());
            }
        }
        break;
    }
    case PARTICIPANT_LEFT:
        if (store.getState()['features/follow-me'].moderator === action.participant.id) {
            _clearNextOnStageTimeout();
            store.dispatch(setFollowMeModerator());
        }
        break;
    }

    return next(action);
});

/**
 * Notifies this instance about a "Follow Me" command received by the Jitsi
 * conference.
 *
 * @param {Object} attributes - The attributes carried by the command.
 * @param {string} id - The identifier of the participant who issuing the
 * command. A notable idiosyncrasy to be mindful of here is that the command
 * may be issued by the local participant.
 * @param {Object} store - The redux store. Used to calculate and dispatch
 * updates.
 * @private
 * @returns {void}
 */
function _onFollowMeCommand(attributes: any = {}, id: string, store: IStore) {
    const state = store.getState();

    // We require to know who issued the command because (1) only a
    // moderator is allowed to send commands and (2) a command MUST be
    // issued by a defined commander.
    if (typeof id === 'undefined') {
        return;
    }

    const participantSendingCommand = getParticipantById(state, id);

    if (participantSendingCommand) {
        // The Command(s) API will send us our own commands and we don't want
        // to act upon them.
        if (participantSendingCommand.local) {
            return;
        }

        if (participantSendingCommand.role !== 'moderator') {
            logger.warn('Received follow-me command not from moderator');

            return;
        }
    } else {
        // This is the case of jibri receiving commands from a hidden participant.
        const { iAmRecorder } = state['features/base/config'];
        const { conference } = state['features/base/conference'];

        // As this participant is not stored in redux store we do the checks on the JitsiParticipant from lib-jitsi-meet
        const participant = conference?.getParticipantById(id);

        if (!iAmRecorder || !participant || participant.getRole() !== 'moderator'
            || !participant.isHiddenFromRecorder()) {
            logger.warn('Something went wrong with follow-me command');

            return;
        }
    }

    if (!isFollowMeActive(state)) {
        store.dispatch(setFollowMeModerator(id, attributes.recorder));
    }

    // just a command that follow me was turned off
    if (attributes.off) {
        _clearNextOnStageTimeout();
        store.dispatch(setFollowMeModerator());

        return;
    }

    // when recorder flag is on, follow me is handled only on recorder side
    if (attributes.recorder && !store.getState()['features/base/config'].iAmRecorder) {
        return;
    }

    const oldState = state['features/follow-me'].state || {};
    let stageParticipants;
    let nextState = attributes;

    if (attributes.pinnedStageParticipants !== undefined) {
        stageParticipants = parsePinnedStageParticipants(attributes.pinnedStageParticipants);

        if (stageParticipants === undefined) {
            logger.warn('Received invalid pinnedStageParticipants in follow-me command',
                attributes.pinnedStageParticipants);
            nextState = {
                ...attributes,
                pinnedStageParticipants: oldState.pinnedStageParticipants
            };
        }
    }

    store.dispatch(setFollowMeState(nextState));

    // XMPP will translate all booleans to strings, so explicitly check against
    // the string form of the boolean {@code true}.
    if (oldState.filmstripVisible !== attributes.filmstripVisible) {
        store.dispatch(setFilmstripVisible(attributes.filmstripVisible === 'true'));
    }

    if (oldState.tileViewEnabled !== attributes.tileViewEnabled) {
        store.dispatch(setTileView(attributes.tileViewEnabled === 'true'));
    }

    // For now gate etherpad checks behind a web-app check to be extra safe
    // against calling a web-app global.
    if (typeof APP !== 'undefined'
        && oldState.sharedDocumentVisible !== attributes.sharedDocumentVisible) {
        const isEtherpadVisible = attributes.sharedDocumentVisible === 'true';
        const documentManager = APP.UI.getSharedDocumentManager();

        if (documentManager
                && isEtherpadVisible !== state['features/etherpad'].editing) {
            documentManager.toggleEtherpad();
        }
    }

    const pinnedParticipant = getPinnedParticipant(state);
    const idOfParticipantToPin = attributes.nextOnStage;

    // Cancel an outstanding pin whenever the moderator changes or clears the requested target.
    if (oldState.nextOnStage !== idOfParticipantToPin) {
        _clearNextOnStageTimeout();
    }

    if (typeof idOfParticipantToPin !== 'undefined'
            && (!pinnedParticipant || idOfParticipantToPin !== pinnedParticipant.id)
            && oldState.nextOnStage !== attributes.nextOnStage) {
        _pinVideoThumbnailById(store, idOfParticipantToPin);
    } else if (typeof idOfParticipantToPin === 'undefined' && pinnedParticipant) {
        store.dispatch(pinParticipant(null));
    }

    if (attributes.maxStageParticipants !== undefined
        && oldState.maxStageParticipants !== attributes.maxStageParticipants) {
        const maxStageParticipants = parseMaxStageParticipants(attributes.maxStageParticipants);

        if (maxStageParticipants === undefined) {
            logger.warn('Received invalid maxStageParticipants in follow-me command',
                attributes.maxStageParticipants);
        } else if (store.getState()['features/follow-me'].maxStageParticipants !== maxStageParticipants) {
            store.dispatch(setFollowMeMaxStageParticipants(maxStageParticipants));
        }
    } else if (attributes.maxStageParticipants === undefined
        && oldState.maxStageParticipants !== undefined
        && store.getState()['features/follow-me'].maxStageParticipants !== undefined) {
        store.dispatch(setFollowMeMaxStageParticipants(undefined));
    }

    if (stageParticipants !== undefined) {
        const oldStageParticipants = parsePinnedStageParticipants(oldState.pinnedStageParticipants) ?? [];

        if (!isEqual(stageParticipants, oldStageParticipants)) {
            const toRemove = differenceWith(oldStageParticipants, stageParticipants, isEqual);
            const toAdd = differenceWith(stageParticipants, oldStageParticipants, isEqual);

            // Take the participants off the stage as the moderator did: unpinning keeps the active speaker on the
            // stage, unpinned, until it stops speaking.
            toRemove.forEach(({ participantId }) => {
                const pinnedLocally = getPinnedActiveParticipants(store.getState())
                    .some((p: IPinnedStageParticipant) => p.participantId === participantId);

                // An already unpinned participant is managed by the local stage timer.
                if (pinnedLocally) {
                    store.dispatch(togglePinStageParticipant(participantId));
                }
            });
            toAdd.forEach(p => store.dispatch(addStageParticipant(p.participantId, true)));
        }
    }
}

/**
 * Cancels the pending Follow Me pin retry.
 *
 * @returns {void}
 */
function _clearNextOnStageTimeout() {
    clearTimeout(nextOnStageTimeout);
    nextOnStageTimeout = undefined;
}

/**
 * Pins the video thumbnail given by clickId.
 *
 * @param {Object} store - The redux store.
 * @param {string} clickId - The identifier of the participant to pin.
 * @param {number} retries - The number of remaining attempts to discover the participant.
 * @private
 * @returns {void}
 */
function _pinVideoThumbnailById(store: IStore, clickId: string, retries = _FOLLOW_ME_RECEIVED_TIMEOUT) {
    _clearNextOnStageTimeout();

    if (getParticipantById(store.getState(), clickId)) {
        store.dispatch(pinParticipant(clickId));
    } else if (retries > 0) {
        nextOnStageTimeout = window.setTimeout(() => {
            nextOnStageTimeout = undefined;
            const state = store.getState();

            if (isFollowMeActive(state) && state['features/follow-me'].state?.nextOnStage === clickId) {
                _pinVideoThumbnailById(store, clickId, retries - 1);
            }
        }, 1000);
    }
}
