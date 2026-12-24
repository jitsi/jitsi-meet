import { AnyAction, createStore } from 'redux';
import thunk from 'redux-thunk';
import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { UPDATE_CONFERENCE_METADATA } from '../base/conference/actionTypes';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import StateListenerRegistry from '../base/redux/StateListenerRegistry';

import { setWhiteboardOpen } from './actions';
import { WHITEBOARD_ID } from './constants';
import { getCollabDetails, isWhiteboardOpen } from './functions';
import './middleware.web';
import './reducer';

const generateKey = vi.hoisted(() => vi.fn());

vi.mock('@jitsi/excalidraw', () => ({ generateCollaborationLinkData: generateKey }));
vi.mock('../analytics/AnalyticsEvents', () => ({ createOpenWhiteboardEvent: vi.fn() }));
vi.mock('../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../base/conference/functions', () => ({
    getCurrentConference: (state: IReduxState) => state['features/base/conference'].conference
}));
vi.mock('../base/dialog/actions', () => ({}));
vi.mock('../base/dialog/functions', () => ({ isDialogOpen: () => false }));
vi.mock('../base/participants/actions', () => ({
    participantJoined: () => ({ type: 'JOINED' }),
    participantLeft: () => ({ type: 'LEFT' }),
    pinParticipant: () => ({ type: 'PINNED' })
}));
vi.mock('../base/participants/functions', () => ({
    getParticipantCount: () => 2,
    getRemoteParticipants: () => new Map()
}));
vi.mock('../breakout-rooms/functions', () => ({
    getCurrentRoomId: (state: IReduxState) => state['features/base/conference'].conference?.getName(),
    isInBreakoutRoom: () => false
}));
vi.mock('../filmstrip/actions.web', () => ({}));
vi.mock('../filmstrip/functions.web', () => ({ isStageFilmstripAvailable: () => false }));
vi.mock('../notifications/actions', () => ({}));
vi.mock('./components/web/WhiteboardLimitDialog', () => ({ default: {} }));

const SET_CONFERENCE = 'SET_CONFERENCE';

/**
 * Creates a store which is in the room 'main', where a new whiteboard waits for its key.
 *
 * @returns {Object}
 */
function setUp() {
    const store = createStore(ReducerRegistry.combineReducers({
        'features/base/conference': (state = {}, action: AnyAction) => {
            switch (action.type) {
            case SET_CONFERENCE:
                return { conference: action.conference };
            case UPDATE_CONFERENCE_METADATA:
                return { ...state, metadata: action.metadata };
            }

            return state;
        },
        'features/base/config': () => ({ whiteboard: { collabServerBaseUrl: 'https://collab.example.com' } }),
        'features/base/connection': () => ({ locationURL: new URL('https://meet.example.com/main') })
    }), MiddlewareRegistry.applyMiddleware(thunk));

    StateListenerRegistry.subscribe(store);

    const receiveMetadata = (whiteboard: object) => store.dispatch({
        type: UPDATE_CONFERENCE_METADATA,
        metadata: { [WHITEBOARD_ID]: whiteboard }
    });
    const join = (name: string) => {
        // The server sends the metadata back to its sender too.
        const setMetadata = vi.fn((_: string, value: object) => receiveMetadata(value));

        store.dispatch({
            type: SET_CONFERENCE,
            conference: {
                getMetadataHandler: () => ({ setMetadata }),
                getName: () => name
            }
        });

        return setMetadata;
    };
    const start = async () => {
        const key = Promise.withResolvers<{ roomKey: string; }>();

        generateKey.mockReset().mockReturnValueOnce(key.promise);
        store.dispatch(setWhiteboardOpen(true, true));
        await vi.waitFor(() => expect(generateKey).toHaveBeenCalledOnce());

        return async (roomKey: string) => {
            key.resolve({ roomKey });
            await new Promise(resolve => setTimeout(resolve, 0));
        };
    };

    return {
        getState: store.getState as () => IReduxState,
        join,
        receiveMetadata,
        setMetadata: join('main'),
        start,
        store
    };
}

describe('starting a new whiteboard', () => {
    it('shares the new whiteboard and opens it', async () => {
        const { getState, setMetadata, start } = setUp();

        await (await start())('local');

        expect(setMetadata).toHaveBeenCalledOnce();
        expect(getCollabDetails(getState())).toEqual({ roomId: 'main', roomKey: 'local' });
        expect(isWhiteboardOpen(getState())).toBe(true);
    });

    it('keeps the whiteboard another participant started meanwhile', async () => {
        const { getState, receiveMetadata, setMetadata, start } = setUp();
        const finish = await start();
        const collabDetails = { roomId: 'main', roomKey: 'remote' };

        receiveMetadata({ collabDetails });
        await finish('local');

        expect(setMetadata).not.toHaveBeenCalled();
        expect(getCollabDetails(getState())).toEqual(collabDetails);
        expect(isWhiteboardOpen(getState())).toBe(true);
    });

    it('creates one whiteboard when the button is clicked again while it loads', async () => {
        const { getState, setMetadata, start } = setUp();
        const finishFirst = await start();
        const finishSecond = await start();

        await finishFirst('first');
        await finishSecond('second');

        expect(setMetadata).toHaveBeenCalledOnce();
        expect(getCollabDetails(getState())?.roomKey).toBe('first');
    });

    it('does not start the whiteboard in the room joined meanwhile', async () => {
        const { getState, join, setMetadata, start } = setUp();
        const finish = await start();
        const setBreakoutMetadata = join('breakout');

        await finish('main');

        expect(setMetadata).not.toHaveBeenCalled();
        expect(setBreakoutMetadata).not.toHaveBeenCalled();
        expect(getCollabDetails(getState())).toBeUndefined();
        expect(isWhiteboardOpen(getState())).toBe(false);

        // The new room can still start its own.
        await (await start())('breakout');

        expect(setBreakoutMetadata).toHaveBeenCalledOnce();
        expect(getCollabDetails(getState())).toEqual({ roomId: 'breakout', roomKey: 'breakout' });
    });
});
