import { AnyAction, Store, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CONFERENCE_JOIN_IN_PROGRESS } from '../base/conference/actionTypes';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import { SETTINGS_UPDATED } from '../base/settings/actionTypes';
import { SET_FOLLOW_ME_MODERATOR, SET_FOLLOW_ME_STATE } from '../follow-me/actionTypes';

import {
    ADD_STAGE_PARTICIPANT,
    CLEAR_STAGE_PARTICIPANTS,
    REMOVE_STAGE_PARTICIPANT,
    SET_STAGE_PARTICIPANTS,
    TOGGLE_PIN_STAGE_PARTICIPANT
} from './actionTypes';
import { ACTIVE_PARTICIPANT_TIMEOUT } from './constants';

import '../follow-me/middleware';
import './middleware.web';

interface IStageParticipant {
    participantId: string;
    pinned: boolean;
}

interface IState {
    dominant?: string;
    'features/base/conference': { joining?: object; };
    'features/base/settings': { maxStageParticipants: number; };
    'features/filmstrip': { activeParticipants: IStageParticipant[]; };
    'features/follow-me': { moderator?: string; state?: object; };
}

// Keep the import graph away from the large video, the layout and the participants, which need a running app.
// The real ./actions.web and ./functions.web import those too, so they are mocked as well, and the store uses the
// small reducer below instead of the real ones. The mocks copy the shape of the real action creators and
// selectors: a change to that shape has to be made here too, the test won't notice it.
vi.mock('../../../modules/UI/videolayout/VideoLayout', () => ({ default: {} }));
vi.mock('../base/conference/functions', () => ({
    getCurrentConference: (state: IState) => state['features/base/conference'].joining
}));
vi.mock('../base/participants/actions', () => ({ pinParticipant: vi.fn() }));
vi.mock('../base/participants/functions', () => {
    return {
        getDominantSpeakerParticipant: (state: IState) => state.dominant ? { id: state.dominant } : undefined,
        getLocalParticipant: () => ({ id: 'local' }),
        getLocalScreenShareParticipant: () => undefined,
        getParticipantById: (_state: IState, id: string) => id === 'moderator' ? { id, role: 'moderator' } : undefined,
        getPinnedParticipant: () => undefined,
        isScreenShareParticipant: () => false
    };
});
vi.mock('../follow-me/subscriber', () => ({}));
vi.mock('../video-layout/actions.any', () => ({ setTileView: vi.fn() }));
vi.mock('../video-layout/actions.web', () => ({ setTileView: vi.fn() }));
vi.mock('../video-layout/constants', () => ({ LAYOUTS: { TILE_VIEW: 'tile-view' } }));
vi.mock('../video-layout/functions.web', () => ({ getCurrentLayout: () => 'stage-filmstrip-view' }));
vi.mock('../whiteboard/constants', () => ({ WHITEBOARD_ID: 'whiteboard' }));
vi.mock('../whiteboard/functions', () => ({ isWhiteboardVisible: () => false }));
vi.mock('./actions.web', () => {
    return {
        addStageParticipant: (participantId: string, pinned = false) => {
            return { participantId, pinned, type: 'ADD_STAGE_PARTICIPANT' };
        },
        removeStageParticipant: (participantId: string) => ({ participantId, type: 'REMOVE_STAGE_PARTICIPANT' }),
        setFilmstripHeight: vi.fn(),
        setFilmstripVisible: vi.fn(),
        setFilmstripWidth: vi.fn(),
        setScreenshareFilmstripParticipant: vi.fn(),
        setStageParticipants: (queue: IStageParticipant[]) => ({ queue, type: 'SET_STAGE_PARTICIPANTS' }),
        togglePinStageParticipant: (participantId: string) => {
            return { participantId, type: 'TOGGLE_PIN_STAGE_PARTICIPANT' };
        }
    };
});
vi.mock('./functions.web', () => {
    return {
        getActiveParticipantsIds: (state: IState) =>
            state['features/filmstrip'].activeParticipants.map(p => p.participantId),
        getPinnedActiveParticipants: (state: IState) =>
            state['features/filmstrip'].activeParticipants.filter(p => p.pinned),
        isFilmstripResizable: () => false,
        isStageFilmstripAvailable: () => true,
        isStageFilmstripTopPanel: () => false,
        updateRemoteParticipants: vi.fn(),
        updateRemoteParticipantsOnLeave: vi.fn()
    };
});
vi.mock('./subscriber.web', () => ({}));

/**
 * The stage part of the filmstrip reducer, the follow me state, plus the dominant speaker.
 *
 * @param {IState} state - The current state.
 * @param {AnyAction} action - The dispatched action.
 * @returns {IState}
 */
const reducer = (state: IState | undefined, action: AnyAction): IState => {
    const current = state ?? {
        'features/base/conference': {},
        'features/base/settings': { maxStageParticipants: 1 },
        'features/filmstrip': { activeParticipants: [] },
        'features/follow-me': {}
    };
    const setStage = (activeParticipants: IStageParticipant[]) => {
        return { ...current, 'features/filmstrip': { activeParticipants } };
    };

    switch (action.type) {
    case CONFERENCE_JOIN_IN_PROGRESS:
        return { ...current, 'features/base/conference': { joining: action.conference } };
    case 'SET_DOMINANT':
        return { ...current, dominant: action.id };
    case 'SET_MAX_STAGE_PARTICIPANTS':
        return { ...current, 'features/base/settings': { maxStageParticipants: action.max } };
    case SET_FOLLOW_ME_MODERATOR:
        return { ...current, 'features/follow-me': { ...current['features/follow-me'], moderator: action.id } };
    case SET_FOLLOW_ME_STATE:
        return { ...current, 'features/follow-me': { ...current['features/follow-me'], state: action.state } };
    case SET_STAGE_PARTICIPANTS:
        return setStage(action.queue);
    case REMOVE_STAGE_PARTICIPANT:
        return setStage(current['features/filmstrip'].activeParticipants
            .filter(p => p.participantId !== action.participantId));
    case CLEAR_STAGE_PARTICIPANTS:
        return setStage([]);
    }

    return current;
};

describe('stage filmstrip timers', () => {
    let store: Store<IState, AnyAction>;
    let onFollowMeCommand: (command: { attributes: object; }, id: string) => void;

    const stage = () => store.getState()['features/filmstrip'].activeParticipants;
    const onStage = () => stage().map(p => p.participantId);
    const add = (participantId: string, pinned = false) =>
        store.dispatch({ participantId, pinned, type: ADD_STAGE_PARTICIPANT });
    const togglePin = (participantId: string) => store.dispatch({ participantId, type: TOGGLE_PIN_STAGE_PARTICIPANT });

    // A follow me command from the moderator, with the pinned stage participants as follow-me/subscriber.ts sends them.
    const followMe = (...pinned: string[]) => onFollowMeCommand({
        attributes: {
            pinnedStageParticipants: JSON.stringify(pinned.map(participantId => {
                return { participantId, pinned: true };
            }))
        }
    }, 'moderator');

    beforeEach(() => {
        vi.useFakeTimers();
        store = createStore(reducer, MiddlewareRegistry.applyMiddleware());

        // Lets follow-me/middleware.ts register its command listener, as when joining a conference.
        store.dispatch({
            conference: {
                addCommandListener: (_command: string, listener: typeof onFollowMeCommand) => {
                    onFollowMeCommand = listener;
                }
            },
            type: CONFERENCE_JOIN_IN_PROGRESS
        });
    });

    afterEach(() => {
        try {
            // Every stage timer belongs to a participant on the stage, so clearing the stage must leave no timer
            // running: the module-level timers map then has nothing to carry over to the next test.
            store.dispatch({ type: CLEAR_STAGE_PARTICIPANTS });
            expect(vi.getTimerCount()).toBe(0);
        } finally {
            vi.clearAllTimers();
            vi.useRealTimers();
        }
    });

    it('removes an active speaker from the stage after the timeout', () => {
        add('a');

        vi.advanceTimersByTime(ACTIVE_PARTICIPANT_TIMEOUT - 1);
        expect(onStage()).toEqual([ 'a' ]);

        vi.advanceTimersByTime(1);
        expect(onStage()).toEqual([]);
    });

    it('keeps a pinned participant on the stage', () => {
        add('a', true);

        vi.advanceTimersByTime(ACTIVE_PARTICIPANT_TIMEOUT * 2);
        expect(onStage()).toEqual([ 'a' ]);
    });

    it('gives a participant back on the stage the full timeout', () => {
        add('a');
        vi.advanceTimersByTime(ACTIVE_PARTICIPANT_TIMEOUT / 4);

        // The only stage slot goes to b, then back to a.
        add('b');
        expect(onStage()).toEqual([ 'b' ]);
        vi.advanceTimersByTime(ACTIVE_PARTICIPANT_TIMEOUT / 4);
        add('a');
        expect(onStage()).toEqual([ 'a' ]);

        // The timer a got when it first came on the stage must not take it off now.
        vi.advanceTimersByTime(ACTIVE_PARTICIPANT_TIMEOUT / 2);
        expect(onStage()).toEqual([ 'a' ]);

        vi.advanceTimersByTime(ACTIVE_PARTICIPANT_TIMEOUT / 2);
        expect(onStage()).toEqual([]);
    });

    it('drops the timer of a participant pushed off the stage', () => {
        add('a');
        add('b');

        expect(onStage()).toEqual([ 'b' ]);
        expect(vi.getTimerCount()).toBe(1);
    });

    it('removes a participant unpinned while speaking once they stopped being the active speaker', () => {
        add('a', true);
        store.dispatch({ id: 'a', type: 'SET_DOMINANT' });

        togglePin('a');
        expect(stage()).toEqual([ { participantId: 'a', pinned: false } ]);

        // Still the active speaker when the timeout first elapses, so a stays.
        vi.advanceTimersByTime(ACTIVE_PARTICIPANT_TIMEOUT);
        expect(onStage()).toEqual([ 'a' ]);

        store.dispatch({ id: 'x', type: 'SET_DOMINANT' });
        vi.advanceTimersByTime(ACTIVE_PARTICIPANT_TIMEOUT);
        expect(onStage()).toEqual([]);
    });

    it('removes the active speaker from the stage when asked to explicitly', () => {
        add('a', true);
        store.dispatch({ id: 'a', type: 'SET_DOMINANT' });

        store.dispatch({ participantId: 'a', type: REMOVE_STAGE_PARTICIPANT });
        expect(onStage()).toEqual([]);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('removes the local participant from the stage when the self view is disabled while they speak', () => {
        add('local');
        store.dispatch({ id: 'local', type: 'SET_DOMINANT' });

        store.dispatch({ settings: { disableSelfView: true }, type: SETTINGS_UPDATED });
        expect(onStage()).toEqual([]);
    });

    it('fits the stage to fewer slots even when that takes the active speaker off it', () => {
        store.dispatch({ max: 2, type: 'SET_MAX_STAGE_PARTICIPANTS' });
        add('a');
        add('b');
        store.dispatch({ id: 'a', type: 'SET_DOMINANT' });

        store.dispatch({ max: 1, type: 'SET_MAX_STAGE_PARTICIPANTS' });
        store.dispatch({ settings: { maxStageParticipants: 1 }, type: SETTINGS_UPDATED });
        expect(onStage()).toEqual([ 'b' ]);
    });

    // The moderator pins and unpins on their own stage. A participant following them gets only the pinned stage
    // participants through follow me, and must end up with the same stage as the moderator.
    describe.each([
        [ 'the moderator', { pin: togglePin, unpin: togglePin } ],
        [ 'a participant following the moderator', { pin: (id: string) => followMe(id), unpin: () => followMe() } ]
    ])('when the moderator unpins a participant, for %s', (_who, { pin, unpin }) => {
        it('keeps the active speaker on the stage, unpinned, until they stop speaking', () => {
            pin('a');
            expect(stage()).toEqual([ { participantId: 'a', pinned: true } ]);
            store.dispatch({ id: 'a', type: 'SET_DOMINANT' });

            unpin('a');
            expect(stage()).toEqual([ { participantId: 'a', pinned: false } ]);
            expect(vi.getTimerCount()).toBe(1);

            vi.advanceTimersByTime(ACTIVE_PARTICIPANT_TIMEOUT);
            expect(onStage()).toEqual([ 'a' ]);

            store.dispatch({ id: 'x', type: 'SET_DOMINANT' });
            vi.advanceTimersByTime(ACTIVE_PARTICIPANT_TIMEOUT);
            expect(onStage()).toEqual([]);
            expect(vi.getTimerCount()).toBe(0);
        });

        it('takes a participant who is not speaking off the stage at once', () => {
            pin('a');
            store.dispatch({ id: 'x', type: 'SET_DOMINANT' });

            unpin('a');
            expect(onStage()).toEqual([]);
            expect(vi.getTimerCount()).toBe(0);
        });
    });

    it('keeps the existing timer when the moderator unpins someone already unpinned locally', () => {
        followMe('a');
        store.dispatch({ id: 'a', type: 'SET_DOMINANT' });

        // Unpinned here while speaking, so a stays on the stage with a timer, then stops speaking.
        togglePin('a');
        store.dispatch({ id: 'x', type: 'SET_DOMINANT' });
        expect(stage()).toEqual([ { participantId: 'a', pinned: false } ]);

        vi.advanceTimersByTime(ACTIVE_PARTICIPANT_TIMEOUT / 2);
        followMe();
        expect(stage()).toEqual([ { participantId: 'a', pinned: false } ]);

        vi.advanceTimersByTime(ACTIVE_PARTICIPANT_TIMEOUT / 2);
        expect(onStage()).toEqual([]);
        expect(vi.getTimerCount()).toBe(0);
    });
});
