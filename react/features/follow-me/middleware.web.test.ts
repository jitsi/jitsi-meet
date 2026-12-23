// @vitest-environment happy-dom

import { jitsiLocalStorage } from '@jitsi/js-utils';
import { AnyAction, Store, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
    CONFERENCE_FAILED,
    CONFERENCE_JOINED,
    CONFERENCE_JOIN_IN_PROGRESS,
    CONFERENCE_LEFT,
    CONFERENCE_WILL_JOIN,
    CONFERENCE_WILL_LEAVE
} from '../base/conference/actionTypes';
import { PARTICIPANT_LEFT } from '../base/participants/actionTypes';
import { pinParticipant } from '../base/participants/actions';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import PersistenceRegistry from '../base/redux/PersistenceRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import { updateSettings } from '../base/settings/actions';
import { ADD_STAGE_PARTICIPANT, CLEAR_STAGE_PARTICIPANTS } from '../filmstrip/actionTypes';
import { ACTIVE_PARTICIPANT_TIMEOUT } from '../filmstrip/constants';

import { setFollowMeModerator } from './actions';

import '../base/settings/reducer';
import '../filmstrip/reducer';
import './reducer';
import './middleware';
import '../filmstrip/middleware.web';

const knownParticipants = vi.hoisted(() => new Set<string>());

vi.mock('../../../modules/UI/videolayout/VideoLayout', () => ({ default: {} }));
vi.mock('../base/conference/functions', () => ({
    // Keep the lookup order consistent with the production conference selector.
    getCurrentConference: (state: any) => {
        const { conference, joining, leaving, membersOnly, passwordRequired } = state['features/base/conference'];

        if (conference) {
            return conference === leaving ? undefined : conference;
        }

        return joining || passwordRequired || membersOnly;
    }
}));
vi.mock('../base/participants/actions', () => ({
    pinParticipant: vi.fn((id: string | null) => ({ type: 'TEST_PIN_PARTICIPANT', id }))
}));
vi.mock('../base/participants/functions', () => {
    return {
        getDominantSpeakerParticipant: () => undefined,
        getLocalParticipant: () => ({ id: 'local' }),
        getLocalScreenShareParticipant: () => undefined,
        getParticipantById: (_state: any, id: string) => {
            if (id === 'moderator') {
                return { id, role: 'moderator' };
            }

            return knownParticipants.has(id) ? { id, role: 'participant' } : undefined;
        },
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

    const joinConference = (completeJoin = true) => {
        currentConference = {
            addCommandListener: (_command: string, listener: typeof onFollowMeCommand) => {
                onFollowMeCommand = listener;
            }
        };

        store.dispatch({ conference: currentConference, type: CONFERENCE_WILL_JOIN });
        store.dispatch({ conference: currentConference, type: CONFERENCE_JOIN_IN_PROGRESS });

        if (completeJoin) {
            store.dispatch({ conference: currentConference, type: CONFERENCE_JOINED });
        }
    };

    beforeEach(() => {
        vi.useFakeTimers();
        vi.mocked(pinParticipant).mockClear();
        knownParticipants.clear();
        jitsiLocalStorage.clear();
        PersistenceRegistry.getPersistedState();

        const rootReducer = ReducerRegistry.combineReducers({
            'features/base/conference': (state: {
                conference?: unknown;
                joining?: unknown;
                leaving?: unknown;
            } = {}, action: AnyAction) => {
                const { conference, type } = action;

                switch (type) {
                case CONFERENCE_WILL_JOIN:
                    return { ...state, joining: conference };
                case CONFERENCE_JOINED:
                    return { conference };
                case CONFERENCE_FAILED:
                    return (state.conference || state.joining) === conference ? {} : state;
                case CONFERENCE_LEFT:
                case CONFERENCE_WILL_LEAVE: {
                    const isCurrent = state.conference === conference || state.joining === conference;
                    let leaving = state.leaving === conference ? undefined : state.leaving;

                    if (type === CONFERENCE_WILL_LEAVE && isCurrent) {
                        leaving = conference;
                    }

                    return {
                        conference: state.conference === conference ? undefined : state.conference,
                        joining: state.joining === conference ? undefined : state.joining,
                        leaving
                    };
                }
                default:
                    return state;
                }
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

        store.dispatch({ conference: currentConference, type: CONFERENCE_LEFT });
        store.dispatch({ type: CLEAR_STAGE_PARTICIPANTS });
        joinConference();

        expect(savedPreference()).toBe(1);
        addStageParticipant('p3');
        addStageParticipant('p4');
        expect(onStage()).toEqual([ 'p4' ]);
    });

    it('also clears temporary override on CONFERENCE_WILL_LEAVE and CONFERENCE_FAILED', () => {
        for (const actionType of [ CONFERENCE_WILL_LEAVE, CONFERENCE_FAILED ]) {
            joinConference();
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

    it('applies the first Follow Me command while the conference is still joining', () => {
        store.dispatch({ conference: currentConference, type: CONFERENCE_WILL_LEAVE });
        joinConference(false);
        const conferenceState = store.getState()['features/base/conference'];

        expect(conferenceState.conference).toBeUndefined();
        expect(conferenceState.joining).toBe(currentConference);

        knownParticipants.add('already-present');
        onFollowMeCommand({ attributes: { nextOnStage: 'already-present' } }, 'moderator');

        expect(store.getState()['features/follow-me'].moderator).toBe('moderator');
        expect(pinParticipant).toHaveBeenCalledExactlyOnceWith('already-present');
    });

    it('pins a late participant while the same Follow Me target is still requested', () => {
        onFollowMeCommand({ attributes: { nextOnStage: 'late' } }, 'moderator');
        expect(pinParticipant).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(1);

        onFollowMeCommand({ attributes: { nextOnStage: 'late', filmstripVisible: 'true' } }, 'moderator');
        expect(vi.getTimerCount()).toBe(1);

        knownParticipants.add('late');
        vi.advanceTimersByTime(1000);
        expect(pinParticipant).toHaveBeenCalledExactlyOnceWith('late');
        expect(vi.getTimerCount()).toBe(0);
    });

    it.each([
        { off: true },
        {}
    ])('cancels a pending pin when the moderator sends %j', attributes => {
        onFollowMeCommand({ attributes: { nextOnStage: 'late' } }, 'moderator');
        onFollowMeCommand({ attributes }, 'moderator');
        expect(vi.getTimerCount()).toBe(0);

        knownParticipants.add('late');
        vi.advanceTimersByTime(1000);
        expect(pinParticipant).not.toHaveBeenCalled();
    });

    it('retries only the newest pin when both participants are initially unknown', () => {
        onFollowMeCommand({ attributes: { nextOnStage: 'previous' } }, 'moderator');
        onFollowMeCommand({ attributes: { nextOnStage: 'new' } }, 'moderator');
        expect(vi.getTimerCount()).toBe(1);

        knownParticipants.add('previous');
        knownParticipants.add('new');
        vi.advanceTimersByTime(1000);
        expect(pinParticipant).toHaveBeenCalledExactlyOnceWith('new');
    });

    it('gives a replacement target its own full retry window', () => {
        onFollowMeCommand({ attributes: { nextOnStage: 'previous' } }, 'moderator');
        vi.advanceTimersByTime(29000);

        onFollowMeCommand({ attributes: { nextOnStage: 'new' } }, 'moderator');
        vi.advanceTimersByTime(2000);
        knownParticipants.add('new');
        vi.advanceTimersByTime(1000);

        expect(pinParticipant).toHaveBeenCalledExactlyOnceWith('new');
        expect(vi.getTimerCount()).toBe(0);
    });

    it('stops retrying a target that remains unknown for thirty seconds', () => {
        onFollowMeCommand({ attributes: { nextOnStage: 'late' } }, 'moderator');
        vi.advanceTimersByTime(30000);
        expect(vi.getTimerCount()).toBe(0);

        knownParticipants.add('late');
        vi.advanceTimersByTime(1000);
        expect(pinParticipant).not.toHaveBeenCalled();
    });

    it('cancels a pending pin when the Follow Me moderator leaves', () => {
        onFollowMeCommand({ attributes: { nextOnStage: 'late' } }, 'moderator');
        store.dispatch({ type: PARTICIPANT_LEFT, participant: { id: 'moderator' } });
        expect(vi.getTimerCount()).toBe(0);

        knownParticipants.add('late');
        vi.advanceTimersByTime(1000);
        expect(pinParticipant).not.toHaveBeenCalled();
    });

    it.each([ CONFERENCE_FAILED, CONFERENCE_WILL_LEAVE, CONFERENCE_LEFT ])(
        'cancels a pending pin on %s even after Follow Me state was reset', actionType => {
            onFollowMeCommand({ attributes: { nextOnStage: 'late' } }, 'moderator');
            store.dispatch(setFollowMeModerator());

            expect(store.getState()['features/follow-me'].moderator).toBeUndefined();
            expect(vi.getTimerCount()).toBe(1);

            store.dispatch({ conference: { id: 'previous' }, type: actionType });
            expect(vi.getTimerCount()).toBe(1);

            store.dispatch({ conference: currentConference, type: actionType });
            expect(vi.getTimerCount()).toBe(0);
        });

    it.each([ CONFERENCE_FAILED, CONFERENCE_WILL_LEAVE, CONFERENCE_LEFT ])(
        'cancels a pending pin on %s and ignores commands from the old conference', actionType => {
            const oldCommand = onFollowMeCommand;

            onFollowMeCommand({ attributes: { nextOnStage: 'late' } }, 'moderator');
            store.dispatch({ conference: currentConference, type: actionType });
            expect(vi.getTimerCount()).toBe(0);

            joinConference();
            knownParticipants.add('late');
            oldCommand({ attributes: { nextOnStage: 'late' } }, 'moderator');
            vi.advanceTimersByTime(1000);
            expect(pinParticipant).not.toHaveBeenCalled();
        });
});

