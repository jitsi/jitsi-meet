import { applyMiddleware, createStore } from 'redux';
import thunk from 'redux-thunk';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { IStore } from '../app/types';
import { setVideoMuted } from '../base/media/actions';
import { VIDEO_MUTISM_AUTHORITY } from '../base/media/constants';
import '../base/media/reducer';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import { createDesiredLocalTracks } from '../base/tracks/actions';

import { autoAssignToBreakoutRooms, moveToRoom } from './actions';

// Keep the participants in the order given, so that each run assigns them the same way.
vi.mock('lodash-es', async importOriginal => {
    return {
        ...await importOriginal<typeof import('lodash-es')>(),
        shuffle: (array: string[]) => [ ...array ]
    };
});

// Keep the import graph away from lib-jitsi-meet and i18n, which need the globals of the app.
vi.mock('../analytics/functions', () => ({ sendAnalytics: () => undefined }));
vi.mock('../av-moderation/actions', () => ({}));
vi.mock('../av-moderation/functions', () => ({ shouldShowModeratedNotification: () => false }));
vi.mock('../base/conference/actions', () => ({
    conferenceWillLeave: () => ({ type: 'CONFERENCE_WILL_LEAVE' }),
    createConference: () => ({ type: 'CREATE_CONFERENCE' })
}));
vi.mock('../base/conference/functions', () => {
    return {
        getCurrentConference: (getState: () => any) => getState()['features/base/conference'].conference
    };
});
vi.mock('../base/participants/functions', () => {
    return {
        getRemoteParticipants: (getState: () => any) => getState()['features/base/participants'].remote
    };
});
vi.mock('../base/tracks/actions', () => ({
    createDesiredLocalTracks: vi.fn(() => ({ type: 'CREATE_DESIRED_LOCAL_TRACKS' }))
}));
vi.mock('../base/tracks/functions', () => ({}));
vi.mock('../notifications/actions', () => ({
    clearNotifications: () => ({ type: 'CLEAR_NOTIFICATIONS' }),
    showNotification: () => ({ type: 'SHOW_NOTIFICATION' })
}));
vi.mock('../notifications/functions', () => ({}));

const MAIN_ROOM_JID = 'room@conference.example.com';

describe('moveToRoom on native', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.clearAllMocks();
    });

    it.each([
        [ 'on', 0 ],
        [ 'off', VIDEO_MUTISM_AUTHORITY.USER ]
    ] as const)('keeps the camera %s after returning to the foreground', async (_, muted) => {
        vi.stubGlobal('navigator', { product: 'ReactNative' });

        const conference = { leave: vi.fn() };
        const reducer = ReducerRegistry.combineReducers({
            'features/base/conference': () => ({ conference }),
            'features/breakout-rooms': () => ({ rooms: { side: { id: 'side' } } })
        });
        const store = createStore(reducer, applyMiddleware(thunk)) as unknown as IStore;

        store.dispatch(setVideoMuted(Boolean(muted)));
        store.dispatch(setVideoMuted(true, VIDEO_MUTISM_AUTHORITY.BACKGROUND));
        const backgroundMute = store.getState()['features/base/media'].video.muted;

        await store.dispatch(moveToRoom('side'));

        expect(createDesiredLocalTracks).toHaveBeenCalledOnce();
        expect(store.getState()['features/base/media'].video.muted).toBe(backgroundMute);

        store.dispatch(setVideoMuted(false, VIDEO_MUTISM_AUTHORITY.BACKGROUND));
        expect(store.getState()['features/base/media'].video.muted).toBe(muted);
    });
});

interface IParticipant {
    fakeParticipant?: string;
    id: string;
    role?: string;
}

/**
 * Runs the auto-assignment in a meeting with the given breakout rooms and participants.
 *
 * @param {number} roomCount - The number of breakout rooms.
 * @param {Array<IParticipant>} participants - The remote participants in the main room.
 * @param {number[]} initialSizes - The number of people already in each breakout room.
 * @returns {Object} The participants sent to each breakout room, and the error thrown, if any.
 */
function autoAssign(roomCount: number, participants: IParticipant[], initialSizes: number[] = []) {
    const rooms: any = {
        main: {
            id: 'main',
            isMainRoom: true,
            jid: MAIN_ROOM_JID,

            // Virtual participants (shared video, whiteboard, screen shares) are not in the MUC.
            participants: Object.fromEntries(participants.filter(p => !p.fakeParticipant).map(({ id }) => [
                `${MAIN_ROOM_JID}/${id}`,
                { jid: `${id}@example.com/web` }
            ]))
        }
    };

    for (let i = 0; i < roomCount; i++) {
        const id = `breakout${i}`;
        const jid = `${id}@breakout.example.com`;

        rooms[id] = { id, jid, participants: {} };
        for (let j = 0; j < (initialSizes[i] ?? 0); j++) {
            const occupant = `existing${i}-${j}`;

            rooms[id].participants[`${jid}/${occupant}`] = { jid: `${occupant}@example.com/web` };
        }
    }

    const sent: { [room: string]: string[]; } = {};
    const conference = {
        getBreakoutRooms: () => {
            return {
                sendParticipantToRoom: (participantJid: string, roomJid: string) => {
                    (sent[roomJid.split('@')[0]] ??= []).push(participantJid.split('@')[0]);
                }
            };
        },
        getParticipantById: (id: string) => (rooms.main.participants[`${MAIN_ROOM_JID}/${id}`]
            ? { getJid: () => `${MAIN_ROOM_JID}/${id}` } : undefined)
    };
    const state: any = {
        'features/base/conference': { conference },
        'features/base/participants': { remote: new Map(participants.map(p => [ p.id, p ])) },
        'features/breakout-rooms': { rooms }
    };
    const getState = () => state;
    const dispatch = (action: any): any => (typeof action === 'function' ? action(dispatch, getState) : action);
    let error;

    try {
        dispatch(autoAssignToBreakoutRooms());
    } catch (e) {
        error = e;
    }

    return {
        error,
        sizes: Array.from({ length: roomCount }, (_, i) => sent[`breakout${i}`]?.length ?? 0),
        sent
    };
}

/**
 * Creates remote participants.
 *
 * @param {number} count - How many.
 * @returns {Array<IParticipant>}
 */
function createParticipants(count: number): IParticipant[] {
    return Array.from({ length: count }, (_, i) => {
        return { id: `p${i}` };
    });
}

describe('autoAssignToBreakoutRooms', () => {
    it.each([
        [ 4, 3, [ 2, 1, 1 ] ],
        [ 6, 5, [ 2, 1, 1, 1, 1 ] ],
        [ 9, 4, [ 3, 2, 2, 2 ] ],
        [ 8, 4, [ 2, 2, 2, 2 ] ],
        [ 2, 4, [ 1, 1, 0, 0 ] ]
    ])('spreads %i participants over %i rooms as %j', (participantCount, roomCount, sizes) => {
        expect(autoAssign(roomCount, createParticipants(participantCount)).sizes).toEqual(sizes);
    });

    it('sends newcomers to the smaller rooms on a second auto-assignment', () => {
        const first = autoAssign(3, createParticipants(4));
        const { sent } = autoAssign(3, [ { id: 'late1' }, { id: 'late2' } ], first.sizes);

        expect(sent).toEqual({ breakout1: [ 'late1' ], breakout2: [ 'late2' ] });
    });

    it('starts with an empty room even when it is last', () => {
        const { sizes } = autoAssign(3, createParticipants(1), [ 1, 2, 0 ]);

        expect(sizes).toEqual([ 0, 0, 1 ]);
    });

    it('leaves out the shared video, the whiteboard and screen shares', () => {
        const { sent, sizes } = autoAssign(2, [
            { id: 'video', fakeParticipant: 'SharedVideo' },
            { id: 'whiteboard', fakeParticipant: 'Whiteboard' },
            { id: 'p0-v1', fakeParticipant: 'RemoteScreenShare' },
            ...createParticipants(4)
        ]);

        expect(sizes).toEqual([ 2, 2 ]);
        expect(Object.values(sent).flat().sort()).toEqual([ 'p0', 'p1', 'p2', 'p3' ]);
    });

    it('moves remote moderators like any other participant', () => {
        const { sent } = autoAssign(2, [ { id: 'mod', role: 'moderator' }, ...createParticipants(1) ]);

        expect(Object.values(sent).flat().sort()).toEqual([ 'mod', 'p0' ]);
    });

    it('does nothing without breakout rooms or participants', () => {
        expect(autoAssign(0, createParticipants(3))).toEqual({ error: undefined, sizes: [], sent: {} });
        expect(autoAssign(3, [])).toEqual({ error: undefined, sizes: [ 0, 0, 0 ], sent: {} });
    });
});
