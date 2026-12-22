import { AnyAction, Reducer, createStore } from 'redux';
import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../../app/types';
import { UPDATE_BREAKOUT_ROOMS } from '../../breakout-rooms/actionTypes';
import MiddlewareRegistry from '../redux/MiddlewareRegistry';
import ReducerRegistry from '../redux/ReducerRegistry';

import { OVERWRITE_PARTICIPANT_NAME, PARTICIPANT_UPDATED } from './actionTypes';
import { raiseHand, raiseHandUpdateQueue } from './actions';
import './middleware';
import './reducer';
import { IParticipant } from './types';

const { rooms } = vi.hoisted(() => {
    return {
        rooms: {
            main: {
                id: 'main',
                participants: {
                    'main@conference.example.com/local': { displayName: 'Me' }
                }
            },
            room1: {
                id: 'room1',
                participants: {
                    'room1@breakout.example.com/abcd': { displayName: 'Old name' }
                }
            }
        }
    };
});

vi.mock('../../av-moderation/actions', () => ({}));
vi.mock('../../av-moderation/constants', () => ({}));
vi.mock('../../av-moderation/functions', () => ({}));
vi.mock('../../breakout-rooms/functions', () => ({ getBreakoutRooms: () => rooms }));
vi.mock('../../e2ee/actions', () => ({}));
vi.mock('../../e2ee/constants', () => ({}));
vi.mock('../../notifications/actions', () => ({}));
vi.mock('../../notifications/constants', () => ({}));
vi.mock('../../participants-pane/actions', () => ({}));
vi.mock('../../presence-status/constants', () => ({}));
vi.mock('../../reactions/constants', () => ({}));
vi.mock('../../recording/constants', () => ({}));
vi.mock('../../visitors/functions', () => ({ iAmVisitor: () => false }));
vi.mock('../conference/functions', () => ({}));
vi.mock('../config/functions.any', () => ({}));
vi.mock('../lib-jitsi-meet', () => ({ JitsiConferenceEvents: {} }));
vi.mock('../sounds/actions', () => ({}));
vi.mock('../util/uri', () => ({}));
vi.mock('./functions', () => ({
    getLocalParticipant: (state: IReduxState) => state['features/base/participants'].local,
    getNormalizedDisplayName: (name: string) => name,
    getRaiseHandsQueue: (state: IReduxState) => state['features/base/participants'].raisedHandsQueue,
    hasRaisedHand: (participant?: IParticipant) => Boolean(participant?.raisedHandTimestamp),
    isParticipantModerator: (participant?: IParticipant) => participant?.role === 'moderator'
}));
vi.mock('./logger', () => ({ default: {} }));
vi.mock('./sounds', () => ({}));
vi.mock('./subscriber', () => ({}));

const overwriteName = (id: string, name: string) => {
    const actions: AnyAction[] = [];
    const store = createStore((state = {
        'features/base/config': {},
        'features/base/participants': { overwrittenNameList: {} },
        'features/breakout-rooms': { roomCounter: 1 }
    }, action) => {
        actions.push(action);

        return state;
    }, MiddlewareRegistry.applyMiddleware());

    store.dispatch({
        id,
        name,
        type: OVERWRITE_PARTICIPANT_NAME
    });

    return actions;
};

const createParticipantsStore = (participants: Partial<IReduxState['features/base/participants']>) => {
    const reducer: Reducer<IReduxState['features/base/participants']> = ReducerRegistry._elements['features/base/participants'];
    const conference = { setLocalParticipantProperty: vi.fn() };
    const initialState = {
        'features/base/conference': { conference },
        'features/base/config': {},
        'features/base/participants': {
            ...reducer(undefined, { type: '@@INIT' }),
            ...participants
        }
    };
    const reduceParticipants = (state: typeof initialState = initialState, action: AnyAction) => ({
        ...state,
        'features/base/participants': reducer(state['features/base/participants'], action)
    });
    const store = createStore(reduceParticipants, MiddlewareRegistry.applyMiddleware());

    return { conference, store };
};

describe('participants middleware', () => {
    describe('raise hand', () => {
        it('keeps an already raised local hand in its original queue position', () => {
            const { conference, store } = createParticipantsStore({
                local: { id: 'local', local: true, raisedHandTimestamp: 100 },
                raisedHandsQueue: [
                    { id: 'local', raisedHandTimestamp: 100, hasBeenNotified: true },
                    { id: 'remote', raisedHandTimestamp: 200 }
                ]
            });

            store.dispatch(raiseHand(true));

            expect(store.getState()['features/base/participants'].local?.raisedHandTimestamp).toBe(100);
            expect(store.getState()['features/base/participants'].raisedHandsQueue).toEqual([
                { id: 'local', raisedHandTimestamp: 100, hasBeenNotified: true },
                { id: 'remote', raisedHandTimestamp: 200 }
            ]);
            expect(conference.setLocalParticipantProperty).not.toHaveBeenCalled();
        });

        it('lets the local participant lower and raise their hand again', () => {
            const { store } = createParticipantsStore({
                local: { id: 'local', local: true, raisedHandTimestamp: 100 },
                raisedHandsQueue: [ { id: 'local', raisedHandTimestamp: 100 } ]
            });

            store.dispatch(raiseHand(false));
            expect(store.getState()['features/base/participants'].raisedHandsQueue).toEqual([]);

            store.dispatch(raiseHand(true));
            expect(store.getState()['features/base/participants'].raisedHandsQueue).toEqual([
                { id: 'local', raisedHandTimestamp: expect.any(Number) }
            ]);
        });

        it('does not add duplicate queue entries for an already raised remote hand', () => {
            const { store } = createParticipantsStore({
                raisedHandsQueue: [
                    { id: 'remote', raisedHandTimestamp: 100 },
                    { id: 'other', raisedHandTimestamp: 200 }
                ]
            });

            store.dispatch(raiseHandUpdateQueue({ id: 'remote', raisedHandTimestamp: 300 }));

            expect(store.getState()['features/base/participants'].raisedHandsQueue).toEqual([
                { id: 'remote', raisedHandTimestamp: 100 },
                { id: 'other', raisedHandTimestamp: 200 }
            ]);
        });
    });

    describe('OVERWRITE_PARTICIPANT_NAME', () => {
        it('renames a participant who is in a breakout room', () => {
            const update = overwriteName('room1@breakout.example.com/abcd', 'Alice')
                .find(action => action.type === UPDATE_BREAKOUT_ROOMS);

            expect(update?.rooms.room1.participants['room1@breakout.example.com/abcd'].displayName).toBe('Alice');
            expect(update?.rooms.main).toBe(rooms.main);
            expect(update?.updatedNames).toBe(true);
        });

        it('leaves the stored rooms untouched', () => {
            overwriteName('room1@breakout.example.com/abcd', 'Alice');

            expect(rooms.room1.participants['room1@breakout.example.com/abcd'].displayName).toBe('Old name');
        });

        it('renames a participant of the current room through a participant update', () => {
            const actions = overwriteName('abcd', 'Alice');

            expect(actions.find(action => action.type === PARTICIPANT_UPDATED)?.participant).toEqual({
                id: 'abcd',
                name: 'Alice'
            });
            expect(actions.map(action => action.type)).not.toContain(UPDATE_BREAKOUT_ROOMS);
        });
    });
});
