import { CONFERENCE_JOINED } from '../base/conference/actionTypes';
import { getLocalParticipant } from '../base/participants/functions';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import { REMOVE_POLL, SAVE_POLL } from '../polls/actionTypes';
import { savePoll } from '../polls/actions';
import { IPollData } from '../polls/types';

import { removePollFromHistory, savePollInHistory } from './actions';

/**
 * Returns a saved draft with {@code senderId} set to the current local participant.
 * History stores the id from the session that created the draft, and that id is
 * replaced on the next join.
 *
 * @param {IPollData} poll - The saved poll restored from history.
 * @param {string} [localId] - The current local participant id.
 * @returns {IPollData}
 */
function restoreSavedPoll(poll: IPollData, localId?: string): IPollData {
    return {
        ...poll,
        senderId: localId ?? poll.senderId
    };
}

MiddlewareRegistry.register(({ dispatch, getState }) => next => action => {
    const result = next(action);
    const { room: meetingId } = getState()['features/base/conference'];

    switch (action.type) {

    case CONFERENCE_JOINED: {
        const state = getState();
        const pollsHistory = meetingId && state['features/polls-history'].polls?.[meetingId];
        const localId = getLocalParticipant(state)?.id;

        if (!pollsHistory) {
            break;
        }

        for (const key in pollsHistory) {
            if (pollsHistory.hasOwnProperty(key) && pollsHistory[key].saved) {
                dispatch(savePoll(restoreSavedPoll(pollsHistory[key], localId)));
            }
        }
        break;
    }

    case REMOVE_POLL: {
        const { poll } = action;

        if (meetingId) {
            dispatch(removePollFromHistory(meetingId, poll.pollId, poll));
        }
        break;
    }

    case SAVE_POLL: {
        const { poll } = action;

        if (meetingId) {
            dispatch(savePollInHistory(meetingId, poll.pollId, poll));
        }
        break;
    }
    }

    return result;
});
