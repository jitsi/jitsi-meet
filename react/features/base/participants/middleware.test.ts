import i18n from 'i18next';
import { AnyAction, Reducer, createStore } from 'redux';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import main from '../../../../lang/main.json';
import { IReduxState } from '../../app/types';
import { UPDATE_BREAKOUT_ROOMS } from '../../breakout-rooms/actionTypes';
import MiddlewareRegistry from '../redux/MiddlewareRegistry';
import ReducerRegistry from '../redux/ReducerRegistry';
import StateListenerRegistry from '../redux/StateListenerRegistry';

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
vi.mock('../../notifications/actions', () => ({
    showNotification: (props: Object) => ({ props, type: 'SHOW_NOTIFICATION' })
}));
vi.mock('../../notifications/constants', () => ({
    NOTIFICATION_TIMEOUT_TYPE: {},
    RAISE_HAND_NOTIFICATION_ID: 'RAISE_HAND_NOTIFICATION'
}));
vi.mock('../../participants-pane/actions', () => ({}));
vi.mock('../../presence-status/constants', () => ({}));
vi.mock('../../reactions/constants', () => ({ RAISE_HAND_SOUND_ID: 'RAISE_HAND_SOUND' }));
vi.mock('../../recording/constants', () => ({}));
vi.mock('../../visitors/functions', () => ({ iAmVisitor: () => false }));
vi.mock('../conference/functions', () => ({
    forEachConference: () => false,
    getCurrentConference: (state: IReduxState) => state['features/base/conference'].conference
}));
vi.mock('../config/functions.any', () => ({}));
vi.mock('../lib-jitsi-meet', () => ({
    JitsiConferenceEvents: {
        PARTICIPANT_PROPERTY_CHANGED: 'propertyChanged',
        PERMISSIONS_RECEIVED: 'permissionsReceived'
    }
}));
vi.mock('../sounds/actions', () => ({ playSound: () => ({ type: 'PLAY_SOUND' }) }));
vi.mock('../util/uri', () => ({}));
vi.mock('./functions', () => ({
    getLocalParticipant: (state: IReduxState) => state['features/base/participants'].local,
    getNormalizedDisplayName: (name: string) => name,
    getParticipantById: (state: IReduxState, id: string) => state['features/base/participants'].remote.get(id),
    getParticipantDisplayName: (state: IReduxState, id: string) =>
        state['features/base/participants'].remote.get(id)?.name,
    getRaiseHandsQueue: (state: IReduxState) => state['features/base/participants'].raisedHandsQueue,
    getRemoteParticipants: (state: IReduxState) => state['features/base/participants'].remote,
    hasRaisedHand: (participant?: IParticipant) => Boolean(participant?.raisedHandTimestamp),
    isLocalParticipantModerator: () => false,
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
    describe('raised hand notification', () => {
        beforeAll(() => i18n.init({
            lng: 'en',
            resources: { en: { translation: main } }
        }));

        it('counts the other raised hands', () => {
            const names = [ 'Asha', 'Bilal', 'Chen' ];
            const titles: string[] = [];
            const handlers: { [event: string]: Function; } = {};
            const conference = {
                getParticipants: () => [],
                on: (event: string, handler: Function) => {
                    handlers[event] = handler;
                }
            };
            const reducer: Reducer<IReduxState['features/base/participants']>
                = ReducerRegistry._elements['features/base/participants'];
            const initialState = {
                'features/base/conference': {} as { conference?: Object; },
                'features/base/config': {},
                'features/base/participants': {
                    ...reducer(undefined, { type: '@@INIT' }),
                    remote: new Map(names.map(name => [ name, { conference, id: name, name } ])) as any
                }
            };
            const store = createStore((state: typeof initialState = initialState, action: AnyAction) => {
                action.type === 'SHOW_NOTIFICATION' && titles.push(action.props.title);

                return {
                    ...state,
                    'features/base/conference': action.type === 'JOINED'
                        ? { conference } : state['features/base/conference'],
                    'features/base/participants': reducer(state['features/base/participants'], action)
                };
            }, MiddlewareRegistry.applyMiddleware());

            vi.stubGlobal('APP', { API: { notifyRaiseHandUpdated: vi.fn() } });
            StateListenerRegistry.subscribe(store);
            store.dispatch({ type: 'JOINED' });
            names.forEach((name, index) =>
                handlers.propertyChanged({ getId: () => name }, 'raisedHand', undefined, `${index + 1}`));
            vi.unstubAllGlobals();

            expect(titles).toEqual([ 'Asha', 'Bilal and 1 more person', 'Chen and 2 more people' ]);
        });
    });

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
