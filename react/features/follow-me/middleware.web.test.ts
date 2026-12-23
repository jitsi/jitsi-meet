// @vitest-environment happy-dom

import { jitsiLocalStorage } from '@jitsi/js-utils';
import { AnyAction, Store, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
    CONFERENCE_FAILED,
    CONFERENCE_JOIN_IN_PROGRESS,
    CONFERENCE_LEFT,
    CONFERENCE_WILL_LEAVE
} from '../base/conference/actionTypes';
import { PARTICIPANT_LEFT } from '../base/participants/actionTypes';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import PersistenceRegistry from '../base/redux/PersistenceRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import { updateSettings } from '../base/settings/actions';
import { ADD_STAGE_PARTICIPANT, CLEAR_STAGE_PARTICIPANTS } from '../filmstrip/actionTypes';
import { ACTIVE_PARTICIPANT_TIMEOUT } from '../filmstrip/constants';

import '../base/settings/reducer';
import '../filmstrip/reducer';
import './reducer';
import './middleware';
import '../filmstrip/middleware.web';

vi.mock('../../../modules/UI/videolayout/VideoLayout', () => ({ default: {} }));
vi.mock('../base/conference/functions', () => ({
    getCurrentConference: (state: any) => state['features/base/conference']?.conference
}));
vi.mock('../base/participants/actions', () => ({ pinParticipant: vi.fn() }));
vi.mock('../base/participants/functions', () => {
    return {
        getDominantSpeakerParticipant: () => undefined,
        getLocalParticipant: () => ({ id: 'local' }),
        getLocalScreenShareParticipant: () => undefined,
        getParticipantById: (_state: any, id: string) => id === 'moderator' ? { id, role: 'moderator' } : undefined,
        getPinnedParticipant: () => undefined,
        isScreenShareParticipant: () => false
    };
});
vi.mock('./subscriber', () => ({}));
vi.mock('../video-layout/actions.any', () => ({ setTileView: vi.fn() }));
vi.mock('../video-layout/actions.web', () => ({ setTileView: vi.fn() }));
vi.mock('../video-layout/constants', () => ({ LAYOUTS: { TILE_VIEW: 'tile-view' } }));
vi.mock('../video-layout/functions.web', () => ({ getCurrentLayout: () => 'stage-filmstrip-view' }));
vi.mock('../whiteboard/constants', () => ({ WHITEBOARD_ID: 'whiteboard' }));
vi.mock('../whiteboard/functions', () => ({ isWhiteboardVisible: () => false }));
vi.mock('../filmstrip/functions.web', () => {
    return {
        getActiveParticipantsIds: (state: any) =>
            state['features/filmstrip'].activeParticipants.map((p: { participantId: string; }) => p.participantId),
        getPinnedActiveParticipants: (state: any) =>
            state['features/filmstrip'].activeParticipants.filter((p: { pinned: boolean; }) => p.pinned),
        isFilmstripResizable: () => false,
        isStageFilmstripAvailable: () => true,
        isStageFilmstripTopPanel: () => false,
        updateRemoteParticipants: vi.fn(),
        updateRemoteParticipantsOnLeave: vi.fn()
    };
});
vi.mock('../filmstrip/subscriber.web', () => ({}));

describe('follow-me maxStageParticipants persistence and stage capacity', () => {
    let store: Store<any, AnyAction>;
    let currentConference: Record<string, unknown>;
    let onFollowMeCommand: (command: { attributes: Record<string, any>; }, id: string) => void;

    const addStageParticipant = (participantId: string, pinned = true) =>
        store.dispatch({ participantId, pinned, type: ADD_STAGE_PARTICIPANT });

    const onStage = () =>
        store.getState()['features/filmstrip'].activeParticipants.map((p: { participantId: string; }) => p.participantId);

    const savedPreference = () => store.getState()['features/base/settings'].maxStageParticipants;

    const persistedPreference = () => {
        const raw = jitsiLocalStorage.getItem('features/base/settings');

        return raw ? JSON.parse(raw).maxStageParticipants : undefined;
    };

    const joinConference = () => {
        currentConference = {
            addCommandListener: (_command: string, listener: typeof onFollowMeCommand) => {
                onFollowMeCommand = listener;
            }
        };

        store.dispatch({
            conference: currentConference,
            type: CONFERENCE_JOIN_IN_PROGRESS
        });
    };

    beforeEach(() => {
        vi.useFakeTimers();
        jitsiLocalStorage.clear();
        PersistenceRegistry.getPersistedState();

        const rootReducer = ReducerRegistry.combineReducers({
            'features/base/conference': (state = {}, action: AnyAction) => {
                if (action.type === CONFERENCE_JOIN_IN_PROGRESS) {
                    return { ...state, conference: action.conference };
                }

                return state;
            },
            'features/base/config': (state = {}) => state,
            'features/etherpad': (state = { editing: false }) => state
        });

        store = createStore(rootReducer, MiddlewareRegistry.applyMiddleware());
        store.dispatch(updateSettings({ maxStageParticipants: 1 }));
        PersistenceRegistry.persistState(store.getState());
        joinConference();
    });

    afterEach(() => {
        store.dispatch({ type: CLEAR_STAGE_PARTICIPANTS });
        vi.clearAllTimers();
        vi.useRealTimers();
        jitsiLocalStorage.clear();
    });

    it('applies moderator maxStageParticipants temporarily without overwriting saved or persisted preference', () => {
        onFollowMeCommand({
            attributes: {
                maxStageParticipants: '4'
            }
        }, 'moderator');

        expect(savedPreference()).toBe(1);
        PersistenceRegistry.persistState(store.getState());
        expect(persistedPreference()).toBe(1);

        addStageParticipant('p1');
        addStageParticipant('p2');
        addStageParticipant('p3');
        addStageParticipant('p4');

        expect(onStage()).toEqual([ 'p1', 'p2', 'p3', 'p4' ]);
    });

    it('updates effective stage capacity when moderator changes override without touching saved preference', () => {
        onFollowMeCommand({
            attributes: {
                maxStageParticipants: '4'
            }
        }, 'moderator');

        addStageParticipant('p1');
        addStageParticipant('p2');
        addStageParticipant('p3');
        addStageParticipant('p4');
        expect(onStage()).toEqual([ 'p1', 'p2', 'p3', 'p4' ]);

        onFollowMeCommand({
            attributes: {
                maxStageParticipants: '2'
            }
        }, 'moderator');

        expect(savedPreference()).toBe(1);
        PersistenceRegistry.persistState(store.getState());
        expect(persistedPreference()).toBe(1);
        expect(onStage()).toEqual([ 'p3', 'p4' ]);
    });

    it('restores follower stage capacity when Follow Me ends and trims excess stage participants', () => {
        onFollowMeCommand({
            attributes: {
                maxStageParticipants: '4'
            }
        }, 'moderator');

        addStageParticipant('p1');
        addStageParticipant('p2');
        addStageParticipant('p3');
        expect(onStage()).toEqual([ 'p1', 'p2', 'p3' ]);

        onFollowMeCommand({
            attributes: {
                off: true
            }
        }, 'moderator');

        expect(savedPreference()).toBe(1);
        expect(onStage()).toEqual([ 'p3' ]);

        addStageParticipant('p4');
        expect(onStage()).toEqual([ 'p4' ]);
    });

    it('restores follower stage capacity when the Follow Me moderator leaves', () => {
        onFollowMeCommand({
            attributes: {
                maxStageParticipants: '3'
            }
        }, 'moderator');

        addStageParticipant('p1');
        addStageParticipant('p2');
        addStageParticipant('p3');
        expect(onStage()).toEqual([ 'p1', 'p2', 'p3' ]);

        store.dispatch({
            participant: { id: 'moderator' },
            type: PARTICIPANT_LEFT
        });

        expect(savedPreference()).toBe(1);
        expect(onStage()).toEqual([ 'p3' ]);
    });

    it('does not leak temporary override into a subsequent conference', () => {
        onFollowMeCommand({
            attributes: {
                maxStageParticipants: '4'
            }
        }, 'moderator');

        addStageParticipant('p1');
        addStageParticipant('p2');
        expect(onStage()).toEqual([ 'p1', 'p2' ]);

        store.dispatch({ type: CONFERENCE_LEFT });
        store.dispatch({ type: CLEAR_STAGE_PARTICIPANTS });
        joinConference();

        expect(savedPreference()).toBe(1);
        addStageParticipant('p3');
        addStageParticipant('p4');
        expect(onStage()).toEqual([ 'p4' ]);
    });

    it('also clears temporary override on CONFERENCE_WILL_LEAVE and CONFERENCE_FAILED', () => {
        for (const actionType of [ CONFERENCE_WILL_LEAVE, CONFERENCE_FAILED ]) {
            onFollowMeCommand({
                attributes: {
                    maxStageParticipants: '4'
                }
            }, 'moderator');

            addStageParticipant('p1');
            addStageParticipant('p2');
            expect(onStage()).toEqual([ 'p1', 'p2' ]);

            store.dispatch({ conference: currentConference, type: actionType });
            expect(onStage()).toEqual([ 'p2' ]);
            store.dispatch({ type: CLEAR_STAGE_PARTICIPANTS });
        }
    });

    it('ignores late leave/failure actions from a previous conference', () => {
        const previousConference = { id: 'old-conference' };

        onFollowMeCommand({
            attributes: {
                maxStageParticipants: '4'
            }
        }, 'moderator');

        addStageParticipant('p1');
        addStageParticipant('p2');
        expect(onStage()).toEqual([ 'p1', 'p2' ]);

        store.dispatch({ conference: previousConference, type: CONFERENCE_LEFT });
        expect(onStage()).toEqual([ 'p1', 'p2' ]);
    });

    it('rejects malformed or out-of-range incoming values without corrupting preference or capacity', () => {
        const invalidValues: unknown[] = [
            NaN,
            Infinity,
            -Infinity,
            'NaN',
            'Infinity',
            '-Infinity',
            'abc',
            '',
            '   ',
            '2.5',
            2.5,
            '-1',
            -1,
            '0',
            0,
            '7',
            7,
            null,
            true
        ];

        for (const value of invalidValues) {
            onFollowMeCommand({
                attributes: {
                    maxStageParticipants: value
                }
            }, 'moderator');

            expect(savedPreference()).toBe(1);
            PersistenceRegistry.persistState(store.getState());
            expect(persistedPreference()).toBe(1);
        }

        // Valid override remains intact if an invalid update follows.
        onFollowMeCommand({
            attributes: {
                maxStageParticipants: '3'
            }
        }, 'moderator');
        addStageParticipant('p1');
        addStageParticipant('p2');
        addStageParticipant('p3');
        expect(onStage()).toEqual([ 'p1', 'p2', 'p3' ]);

        onFollowMeCommand({
            attributes: {
                maxStageParticipants: 'not-a-number'
            }
        }, 'moderator');
        expect(savedPreference()).toBe(1);
        expect(onStage()).toEqual([ 'p1', 'p2', 'p3' ]);
    });

    it('persists explicit user changes to maxStageParticipants', () => {
        store.dispatch(updateSettings({ maxStageParticipants: 3 }));
        PersistenceRegistry.persistState(store.getState());

        expect(savedPreference()).toBe(3);
        expect(persistedPreference()).toBe(3);

        addStageParticipant('p1');
        addStageParticipant('p2');
        addStageParticipant('p3');
        expect(onStage()).toEqual([ 'p1', 'p2', 'p3' ]);
    });

    it('applies maxStageParticipants before pinnedStageParticipants in the same command', () => {
        onFollowMeCommand({
            attributes: {
                maxStageParticipants: '3',
                pinnedStageParticipants: JSON.stringify([
                    { participantId: 'p1', pinned: true },
                    { participantId: 'p2', pinned: true },
                    { participantId: 'p3', pinned: true }
                ])
            }
        }, 'moderator');

        expect(savedPreference()).toBe(1);
        expect(onStage()).toEqual([ 'p1', 'p2', 'p3' ]);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('keeps unpinned stage participant timer behavior intact', () => {
        addStageParticipant('p1', false);
        vi.advanceTimersByTime(ACTIVE_PARTICIPANT_TIMEOUT - 1);
        expect(onStage()).toEqual([ 'p1' ]);
        vi.advanceTimersByTime(1);
        expect(onStage()).toEqual([]);
    });

    it('ignores malformed pinnedStageParticipants without breaking subsequent stage sync', () => {
        const initial = JSON.stringify([
            { participantId: 'p1', pinned: true }
        ]);

        onFollowMeCommand({
            attributes: {
                maxStageParticipants: '3',
                pinnedStageParticipants: initial
            }
        }, 'moderator');
        expect(onStage()).toEqual([ 'p1' ]);

        // Malformed JSON should not throw or poison stored state.
        expect(() => {
            onFollowMeCommand({
                attributes: {
                    maxStageParticipants: '3',
                    pinnedStageParticipants: '{not-valid-json'
                }
            }, 'moderator');
        }).not.toThrow();
        expect(store.getState()['features/follow-me'].state?.pinnedStageParticipants).toBe(initial);
        expect(onStage()).toEqual([ 'p1' ]);

        // Valid JSON with an unexpected shape should also be ignored safely.
        expect(() => {
            onFollowMeCommand({
                attributes: {
                    maxStageParticipants: '3',
                    pinnedStageParticipants: '{}'
                }
            }, 'moderator');
        }).not.toThrow();
        expect(store.getState()['features/follow-me'].state?.pinnedStageParticipants).toBe(initial);

        // Subsequent valid command continues to sync stage participants cleanly.
        onFollowMeCommand({
            attributes: {
                maxStageParticipants: '3',
                pinnedStageParticipants: JSON.stringify([
                    { participantId: 'p2', pinned: true }
                ])
            }
        }, 'moderator');
        expect(onStage()).toEqual([ 'p2' ]);
    });
});

