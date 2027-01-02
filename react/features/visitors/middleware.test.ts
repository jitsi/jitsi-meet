import { Reducer } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { CONFERENCE_WILL_LEAVE, SET_ROOM } from '../base/conference/actionTypes';
import { CONNECTION_FAILED } from '../base/connection/actionTypes';
import { PARTICIPANT_UPDATED } from '../base/participants/actionTypes';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import { NOTIFICATION_TIMEOUT_TYPE, VISITORS_NOT_LIVE_NOTIFICATION_ID } from '../notifications/constants';

interface IParticipantUpdate {
    id: string;
    name?: string;
    role?: string;
}

interface IParticipantUpdatedAction {
    participant: IParticipantUpdate;
    type: string;
}

interface ITestState {
    'features/base/conference': {
        metadata: { visitors: { live: boolean; }; };
        room: string;
    };
    'features/base/config': {
        hosts: { muc: string; };
        visitors: { queueService: string; };
    };
    'features/base/connection': { locationURL: URL; };
    'features/base/jwt': { jwt: string; };
    'features/base/participants': {
        local: { id: string; local: boolean; name?: string; role: string; };
    };
    'features/visitors': { count?: number; inQueue: boolean; };
}

type NextFn = (action: IParticipantUpdatedAction) => IParticipantUpdatedAction;
type MiddlewareFn = (store: { dispatch: Function; getState: () => ITestState; }) => (next: NextFn) => NextFn;

const mocks = vi.hoisted(() => {
    return {
        hideNotification: vi.fn((uid: string) => ({ type: 'HIDE_NOTIFICATION', uid })),
        joinConference: vi.fn(() => ({ type: 'JOIN_CONFERENCE' })),
        registeredMiddleware: undefined as MiddlewareFn | undefined,
        setInVisitorsQueue: vi.fn((value: boolean) => ({ type: 'SET_IN_VISITORS_QUEUE', value })),
        showNotification: vi.fn((props: unknown, timeout: unknown) => ({ props, timeout, type: 'SHOW_NOTIFICATION' })),
        wsConnect: vi.fn(),
        wsConnectCount: 0,
        wsDisconnect: vi.fn(),
        wsIsActive: vi.fn(() => false)
    };
});

vi.mock('i18next', () => ({ default: { t: vi.fn() } }));
vi.mock('react-redux', () => ({ batch: (fn: Function) => fn() }));
vi.mock('../base/config/functions.any', () => ({ getPageUnloadEventName: () => 'beforeunload' }));
vi.mock('../base/connection/actions', () => ({ connect: vi.fn(), setPreferVisitor: vi.fn() }));
vi.mock('../base/connection/actions.any', () => ({ disconnect: vi.fn() }));
vi.mock('../base/dialog/actions', () => ({ openDialog: vi.fn() }));
vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiConferenceEvents: {},
    JitsiConnectionErrors: { NOT_LIVE_ERROR: 'connection.notLiveError' }
}));
vi.mock('../base/participants/actions', () => ({ raiseHand: vi.fn() }));
vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: (state: ITestState) => state['features/base/participants'].local,
    getParticipantById: vi.fn(),
    isLocalParticipantModerator: (stateful: ITestState | (() => ITestState)) => {
        const state = typeof stateful === 'function' ? stateful() : stateful;

        return state['features/base/participants'].local?.role === 'moderator';
    }
}));
vi.mock('../base/redux/MiddlewareRegistry', () => ({
    default: {
        register: (middleware: MiddlewareFn) => {
            mocks.registeredMiddleware = middleware;
        }
    }
}));
vi.mock('../base/ui/constants.any', () => ({ BUTTON_TYPES: { PRIMARY: 'primary' } }));
vi.mock('../notifications/actions', () => ({
    hideNotification: mocks.hideNotification,
    showNotification: mocks.showNotification
}));
vi.mock('../participants-pane/actions', () => ({ open: vi.fn() }));
vi.mock('../prejoin/actions', () => ({ joinConference: mocks.joinConference }));
vi.mock('./VisitorsListWebsocketClient', () => ({
    VisitorsListWebsocketClient: { getInstance: () => ({ connectVisitorsList: vi.fn(), disconnect: vi.fn() }) }
}));
vi.mock('./actions', () => ({
    approveRequest: vi.fn(),
    clearPromotionRequest: vi.fn(),
    denyRequest: vi.fn(),
    goLive: vi.fn(),
    promotionRequestReceived: vi.fn(),
    setInVisitorsQueue: mocks.setInVisitorsQueue,
    setVisitorDemoteActor: vi.fn(),
    setVisitorsSupported: vi.fn(),
    updateVisitorsInQueueCount: vi.fn(),
    updateVisitorsList: vi.fn()
}));
vi.mock('./components', () => ({ JoinMeetingDialog: () => null }));
vi.mock('./functions', () => ({
    getPromotionRequests: () => [],
    getVisitorsInQueueCount: (stateful: ITestState | (() => ITestState)) => {
        const state = typeof stateful === 'function' ? stateful() : stateful;

        return state['features/visitors'].count ?? 0;
    },
    isVisitorsListEnabled: () => false
}));
vi.mock('./logger', () => ({ default: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));
vi.mock('./websocket-client', () => ({
    WebsocketClient: {
        getInstance: () => ({
            connect: mocks.wsConnect,
            get connectCount() {
                return mocks.wsConnectCount;
            },
            disconnect: mocks.wsDisconnect,
            isActive: mocks.wsIsActive
        })
    }
}));

import './middleware';
import './reducer';

/**
 * Creates a minimal typed store harness for testing {@code PARTICIPANT_UPDATED} in the visitors middleware.
 *
 * @param {Object} [options] - Initial state overrides.
 * @returns {Object} The store harness with an {@code invoke} helper.
 */
function createTestStore(options: {
    count?: number;
    inQueue?: boolean;
    live?: boolean;
    role?: string;
} = {}) {
    const { count = 0, inQueue = false, live = false, role = 'participant' } = options;

    let state: ITestState = {
        'features/base/conference': {
            metadata: { visitors: { live } },
            room: 'test-room'
        },
        'features/base/config': {
            hosts: { muc: 'conference.example.com' },
            visitors: { queueService: 'queue.example.com' }
        },
        'features/base/connection': { locationURL: new URL('https://meet.example.com/test-room') },
        'features/base/jwt': { jwt: 'test-jwt' },
        'features/base/participants': {
            local: { id: 'local-1', local: true, role }
        },
        'features/visitors': { count, inQueue }
    };

    const dispatch = vi.fn((action: unknown) => action);
    const getState = vi.fn(() => state);
    const next = vi.fn((action: IParticipantUpdatedAction) => {
        if (action.type === PARTICIPANT_UPDATED
                && action.participant.id === state['features/base/participants'].local.id) {
            state = {
                ...state,
                'features/base/participants': {
                    local: {
                        ...state['features/base/participants'].local,
                        ...action.participant
                    }
                }
            };
        }

        return action;
    });

    const invoke = (participant: IParticipantUpdate) =>
        mocks.registeredMiddleware!({ dispatch, getState })(next)({
            participant,
            type: PARTICIPANT_UPDATED
        });

    return { dispatch, getState, invoke, next };
}

describe('visitors middleware PARTICIPANT_UPDATED', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.wsIsActive.mockReturnValue(false);
    });

    it('subscribes to visitor queue and shows go-live notification when local participant becomes moderator', () => {
        const { invoke, next } = createTestStore({ count: 3, live: false, role: 'participant' });

        invoke({ id: 'local-1', role: 'moderator' });

        expect(next).toHaveBeenCalledTimes(1);
        expect(mocks.wsConnect).toHaveBeenCalledTimes(1);
        expect(mocks.wsConnect).toHaveBeenCalledWith(
            'wss://queue.example.com/visitor/websocket',
            '/secured/conference/state/topic.test-room@conference.example.com',
            expect.any(Function),
            'test-jwt'
        );
        expect(mocks.showNotification).toHaveBeenCalledWith(
            expect.objectContaining({
                descriptionArguments: { waitingVisitors: 3 },
                uid: VISITORS_NOT_LIVE_NOTIFICATION_ID
            }),
            NOTIFICATION_TIMEOUT_TYPE.STICKY
        );
    });

    it('does nothing when local participant remains a non-moderator', () => {
        const { invoke, next } = createTestStore({ live: false, role: 'participant' });

        invoke({ id: 'local-1', name: 'Alice' });

        expect(next).toHaveBeenCalledTimes(1);
        expect(mocks.wsConnect).not.toHaveBeenCalled();
        expect(mocks.showNotification).not.toHaveBeenCalled();
    });

    it('hides go-live notification and disconnects queue when local participant becomes moderator in a live meeting', () => {
        const { invoke, next } = createTestStore({ live: true, role: 'participant' });

        invoke({ id: 'local-1', role: 'moderator' });

        expect(next).toHaveBeenCalledTimes(1);
        expect(mocks.wsConnect).not.toHaveBeenCalled();
        expect(mocks.hideNotification).toHaveBeenCalledWith(VISITORS_NOT_LIVE_NOTIFICATION_ID);
        expect(mocks.wsDisconnect).toHaveBeenCalledTimes(1);
    });

    it('does not repeat queue or notification handling when moderator role does not change and socket is open', () => {
        mocks.wsIsActive.mockReturnValue(true);

        const { invoke, next } = createTestStore({ count: 2, live: false, role: 'moderator' });

        invoke({ id: 'remote-2', name: 'Bob' });
        invoke({ id: 'local-1', name: 'Mod Alice' });

        expect(next).toHaveBeenCalledTimes(2);
        expect(mocks.wsConnect).not.toHaveBeenCalled();
        expect(mocks.showNotification).not.toHaveBeenCalled();
        expect(mocks.hideNotification).not.toHaveBeenCalled();
        expect(mocks.wsDisconnect).not.toHaveBeenCalled();
    });

    it('re-subscribes to visitor queue when a moderator\'s queue websocket is closed', () => {
        mocks.wsIsActive.mockReturnValue(false);

        const { invoke, next } = createTestStore({ count: 4, live: false, role: 'moderator' });

        invoke({ id: 'remote-2', name: 'Bob' });

        expect(next).toHaveBeenCalledTimes(1);
        expect(mocks.wsConnect).toHaveBeenCalledTimes(1);
        expect(mocks.showNotification).toHaveBeenCalledWith(
            expect.objectContaining({
                descriptionArguments: { waitingVisitors: 4 },
                uid: VISITORS_NOT_LIVE_NOTIFICATION_ID
            }),
            NOTIFICATION_TIMEOUT_TYPE.STICKY
        );
    });

    it('cleans up go-live notification and queue websocket when a moderator loses the role', () => {
        const { invoke, next } = createTestStore({ inQueue: false, live: false, role: 'moderator' });

        invoke({ id: 'local-1', role: 'participant' });

        expect(next).toHaveBeenCalledTimes(1);
        expect(mocks.hideNotification).toHaveBeenCalledWith(VISITORS_NOT_LIVE_NOTIFICATION_ID);
        expect(mocks.wsDisconnect).toHaveBeenCalledTimes(1);
    });

    it('does not disconnect queue websocket on moderator demotion if user is in the visitor queue', () => {
        const { invoke, next } = createTestStore({ inQueue: true, live: false, role: 'moderator' });

        invoke({ id: 'local-1', role: 'participant' });

        expect(next).toHaveBeenCalledTimes(1);
        expect(mocks.hideNotification).toHaveBeenCalledWith(VISITORS_NOT_LIVE_NOTIFICATION_ID);
        expect(mocks.wsDisconnect).not.toHaveBeenCalled();
    });
});

type IVisitorsState = IReduxState['features/visitors'];
type QueueState = ITestState & { 'features/visitors': IVisitorsState; };
type QueueMiddlewareFn = (store: { dispatch: (action: unknown) => unknown; getState: () => ITestState; }) => (next: (action: unknown) => unknown) => (action: unknown) => unknown;
type QueueStore = { dispatch: (action: unknown) => unknown; getState: () => ITestState; };

describe('visitors middleware queue lifecycle', () => {
    let beforeUnloadHandlers: Map<string, () => void>;
    let currentStore: QueueStore | undefined;
    let lastBeforeUnloadHandler: (() => void) | undefined;
    let randomSpy: ReturnType<typeof vi.spyOn>;
    let windowStub: { addEventListener: ReturnType<typeof vi.fn>; removeEventListener: ReturnType<typeof vi.fn>; };

    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers();
        mocks.wsConnectCount = 0;
        mocks.wsDisconnect.mockImplementation(() => {
            mocks.wsIsActive.mockReturnValue(false);

            return Promise.resolve();
        });
        mocks.wsIsActive.mockReturnValue(false);
        beforeUnloadHandlers = new Map();
        lastBeforeUnloadHandler = undefined;
        windowStub = {
            addEventListener: vi.fn((event: string, handler: () => void) => {
                beforeUnloadHandlers.set(event, handler);
                lastBeforeUnloadHandler = handler;
            }),
            removeEventListener: vi.fn((event: string, handler: () => void) => {
                if (beforeUnloadHandlers.get(event) === handler) {
                    beforeUnloadHandlers.delete(event);
                }
            })
        };
        vi.stubGlobal('window', windowStub);
        randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    });

    afterEach(() => {
        if (currentStore) {
            currentStore.dispatch({ type: CONFERENCE_WILL_LEAVE });
        }
        currentStore = undefined;
        randomSpy.mockRestore();
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    function createQueueStore() {
        const reducer: Reducer<IVisitorsState> = ReducerRegistry._elements['features/visitors'];
        let state: QueueState = {
            'features/base/conference': { metadata: { visitors: { live: false } }, room: 'test-room' },
            'features/base/config': {
                hosts: { muc: 'conference.example.com' },
                visitors: { queueService: 'queue.example.com' }
            },
            'features/base/connection': { locationURL: new URL('https://meet.example.com/test-room') },
            'features/base/jwt': { jwt: 'test-jwt' },
            'features/base/participants': { local: { id: 'local-1', local: true, role: 'participant' } },
            'features/visitors': reducer(undefined, { type: '@@INIT' })
        };
        const getState = () => state;
        const next = (action: unknown) => {
            const visitors = reducer(state['features/visitors'], action as { type: string; });

            if (visitors !== state['features/visitors']) {
                state = { ...state, 'features/visitors': visitors };
            }

            return action;
        };
        const middleware = mocks.registeredMiddleware as unknown as QueueMiddlewareFn;
        const dispatch = (action: unknown) => middleware({ dispatch, getState })(next)(action);
        const store = { dispatch, getState };

        currentStore = store;

        return store;
    }

    function startQueueAttempt(store: QueueStore) {
        store.dispatch({ error: { name: 'connection.notLiveError' }, type: CONNECTION_FAILED });
        mocks.wsIsActive.mockReturnValue(true);
        const call = mocks.wsConnect.mock.calls[mocks.wsConnect.mock.calls.length - 1];
        const onMessage = call[2] as (msg: { randomDelayMs?: number; status?: string; }) => void;
        const onOpen = call[4] as (() => void) | undefined;

        return { onMessage, onOpen };
    }

    function deferNextDisconnect() {
        let resolveDisconnect: () => void = () => undefined;

        mocks.wsDisconnect.mockImplementationOnce(() => {
            mocks.wsIsActive.mockReturnValue(false);

            return new Promise<void>(resolve => {
                resolveDisconnect = resolve;
            });
        });

        return () => resolveDisconnect();
    }

    function leaveQueue(store: QueueStore) {
        store.dispatch(mocks.setInVisitorsQueue(false));
    }

    it('does not join when the conference is left while the delayed join is pending', async () => {
        const store = createQueueStore();
        const { onMessage, onOpen } = startQueueAttempt(store);

        onOpen?.();
        onMessage({ randomDelayMs: 1000, status: 'live' });
        await vi.advanceTimersByTimeAsync(0);
        expect(store.getState()['features/visitors'].inQueue).toBe(true);

        store.dispatch({ type: CONFERENCE_WILL_LEAVE });
        expect(store.getState()['features/visitors'].inQueue).toBe(false);

        await vi.advanceTimersByTimeAsync(500);
        expect(mocks.joinConference).not.toHaveBeenCalled();
        expect(beforeUnloadHandlers.size).toBe(0);
    });

    it('does not join when the queue is left while the delayed join is pending', async () => {
        const store = createQueueStore();
        const { onMessage, onOpen } = startQueueAttempt(store);

        onOpen?.();
        onMessage({ randomDelayMs: 1000, status: 'live' });
        await vi.advanceTimersByTimeAsync(0);

        leaveQueue(store);
        expect(store.getState()['features/visitors'].inQueue).toBe(false);

        await vi.advanceTimersByTimeAsync(500);
        expect(mocks.joinConference).not.toHaveBeenCalled();
        expect(mocks.wsDisconnect).toHaveBeenCalledTimes(1);
        expect(beforeUnloadHandlers.size).toBe(0);
    });

    it('does not schedule a join when the conference is left before the websocket disconnect resolves', async () => {
        const resolveDisconnect = deferNextDisconnect();
        const store = createQueueStore();
        const { onMessage, onOpen } = startQueueAttempt(store);

        onOpen?.();
        onMessage({ randomDelayMs: 1000, status: 'live' });
        store.dispatch({ type: CONFERENCE_WILL_LEAVE });
        resolveDisconnect();
        await vi.advanceTimersByTimeAsync(500);

        expect(mocks.joinConference).not.toHaveBeenCalled();
        expect(mocks.wsDisconnect).toHaveBeenCalled();
        expect(store.getState()['features/visitors'].inQueue).toBe(false);
    });

    it('does not schedule a join when the queue is left before the websocket disconnect resolves', async () => {
        const resolveDisconnect = deferNextDisconnect();
        const store = createQueueStore();
        const { onMessage, onOpen } = startQueueAttempt(store);

        onOpen?.();
        onMessage({ randomDelayMs: 1000, status: 'live' });
        leaveQueue(store);
        resolveDisconnect();
        await vi.advanceTimersByTimeAsync(500);

        expect(mocks.joinConference).not.toHaveBeenCalled();
        expect(mocks.wsDisconnect).toHaveBeenCalledTimes(1);
        expect(store.getState()['features/visitors'].inQueue).toBe(false);
    });

    it('cancels a pending timer from the previous queue attempt when a new attempt starts', async () => {
        const store = createQueueStore();
        const firstAttempt = startQueueAttempt(store);

        firstAttempt.onOpen?.();
        firstAttempt.onMessage({ randomDelayMs: 1000, status: 'live' });
        await vi.advanceTimersByTimeAsync(0);

        store.dispatch({ type: CONFERENCE_WILL_LEAVE });

        const secondAttempt = startQueueAttempt(store);

        secondAttempt.onOpen?.();
        secondAttempt.onMessage({ randomDelayMs: 2000, status: 'live' });
        await vi.advanceTimersByTimeAsync(0);

        await vi.advanceTimersByTimeAsync(500);
        expect(mocks.joinConference).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(500);
        expect(mocks.joinConference).toHaveBeenCalledTimes(1);
    });

    it('ignores a stale disconnect continuation from the previous queue attempt', async () => {
        const resolveFirstDisconnect = deferNextDisconnect();
        const store = createQueueStore();
        const firstAttempt = startQueueAttempt(store);

        firstAttempt.onOpen?.();
        firstAttempt.onMessage({ randomDelayMs: 1000, status: 'live' });
        store.dispatch({ type: CONFERENCE_WILL_LEAVE });

        const secondAttempt = startQueueAttempt(store);

        secondAttempt.onOpen?.();
        secondAttempt.onMessage({ randomDelayMs: 1000, status: 'live' });
        resolveFirstDisconnect();
        await vi.advanceTimersByTimeAsync(0);

        await vi.advanceTimersByTimeAsync(500);
        expect(mocks.joinConference).toHaveBeenCalledTimes(1);
    });

    it('schedules only one join when repeated live messages arrive while disconnect is pending', async () => {
        const resolveDisconnect = deferNextDisconnect();
        const store = createQueueStore();
        const { onMessage, onOpen } = startQueueAttempt(store);

        onOpen?.();
        onMessage({ randomDelayMs: 1000, status: 'live' });
        onMessage({ randomDelayMs: 2000, status: 'live' });
        onMessage({ randomDelayMs: 3000, status: 'live' });
        expect(mocks.wsDisconnect).toHaveBeenCalledTimes(1);

        resolveDisconnect();
        await vi.advanceTimersByTimeAsync(0);
        await vi.advanceTimersByTimeAsync(499);
        expect(mocks.joinConference).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(1);
        expect(mocks.joinConference).toHaveBeenCalledTimes(1);
        expect(mocks.wsDisconnect).toHaveBeenCalledTimes(1);
    });

    it('joins once after the configured delay without disconnecting the websocket again', async () => {
        const store = createQueueStore();
        const { onMessage, onOpen } = startQueueAttempt(store);

        onOpen?.();
        expect(store.getState()['features/visitors'].inQueue).toBe(true);

        onMessage({ randomDelayMs: 1000, status: 'live' });
        expect(mocks.wsDisconnect).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(0);
        await vi.advanceTimersByTimeAsync(499);
        expect(mocks.joinConference).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(1);
        expect(mocks.joinConference).toHaveBeenCalledTimes(1);
        expect(mocks.wsDisconnect).toHaveBeenCalledTimes(1);
        expect(store.getState()['features/visitors'].inQueue).toBe(false);
        expect(beforeUnloadHandlers.size).toBe(0);
    });

    it('uses the 30 second randomized delay window when the websocket connect count is over three', async () => {
        mocks.wsConnectCount = 4;

        const store = createQueueStore();
        const { onMessage, onOpen } = startQueueAttempt(store);

        onOpen?.();
        onMessage({ randomDelayMs: 1000, status: 'live' });
        await vi.advanceTimersByTimeAsync(0);
        await vi.advanceTimersByTimeAsync(14999);
        expect(mocks.joinConference).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(1);
        expect(mocks.joinConference).toHaveBeenCalledTimes(1);
    });

    it('handles repeated cleanup safely and allows a later queue attempt to join', async () => {
        const store = createQueueStore();
        const firstAttempt = startQueueAttempt(store);

        firstAttempt.onOpen?.();
        firstAttempt.onMessage({ randomDelayMs: 1000, status: 'live' });
        await vi.advanceTimersByTimeAsync(0);

        leaveQueue(store);
        leaveQueue(store);
        store.dispatch({ type: CONFERENCE_WILL_LEAVE });
        store.dispatch({ type: CONFERENCE_WILL_LEAVE });
        await vi.advanceTimersByTimeAsync(500);
        expect(mocks.joinConference).not.toHaveBeenCalled();

        const secondAttempt = startQueueAttempt(store);

        secondAttempt.onOpen?.();
        secondAttempt.onMessage({ randomDelayMs: 1000, status: 'live' });
        await vi.advanceTimersByTimeAsync(0);
        await vi.advanceTimersByTimeAsync(500);
        expect(mocks.joinConference).toHaveBeenCalledTimes(1);
    });

    it('cancels a pending delayed join on page unload', async () => {
        const store = createQueueStore();
        const { onMessage, onOpen } = startQueueAttempt(store);

        onOpen?.();
        onMessage({ randomDelayMs: 1000, status: 'live' });
        await vi.advanceTimersByTimeAsync(0);

        expect(lastBeforeUnloadHandler).toBeTypeOf('function');
        lastBeforeUnloadHandler?.();
        await vi.advanceTimersByTimeAsync(500);

        expect(mocks.joinConference).not.toHaveBeenCalled();
        expect(mocks.wsDisconnect).toHaveBeenCalled();
        expect(beforeUnloadHandlers.size).toBe(0);
    });

    it('prevents a pending disconnect continuation from scheduling a join on page unload', async () => {
        const resolveDisconnect = deferNextDisconnect();
        const store = createQueueStore();
        const { onMessage, onOpen } = startQueueAttempt(store);

        onOpen?.();
        onMessage({ randomDelayMs: 1000, status: 'live' });

        expect(lastBeforeUnloadHandler).toBeTypeOf('function');
        lastBeforeUnloadHandler?.();
        resolveDisconnect();
        await vi.advanceTimersByTimeAsync(500);

        expect(mocks.joinConference).not.toHaveBeenCalled();
        expect(beforeUnloadHandlers.size).toBe(0);
    });

    it('disconnects the active queue websocket when the queue is left before the conference is live', async () => {
        const store = createQueueStore();
        const { onMessage, onOpen } = startQueueAttempt(store);

        onOpen?.();
        expect(store.getState()['features/visitors'].inQueue).toBe(true);
        expect(mocks.wsIsActive()).toBe(true);

        leaveQueue(store);
        expect(mocks.wsDisconnect).toHaveBeenCalledTimes(1);
        expect(store.getState()['features/visitors'].inQueue).toBe(false);
        expect(beforeUnloadHandlers.size).toBe(0);

        mocks.setInVisitorsQueue.mockClear();
        onOpen?.();
        onMessage({ randomDelayMs: 1000, status: 'live' });
        await vi.advanceTimersByTimeAsync(500);

        expect(mocks.setInVisitorsQueue).not.toHaveBeenCalled();
        expect(mocks.joinConference).not.toHaveBeenCalled();
        expect(mocks.wsDisconnect).toHaveBeenCalledTimes(1);
    });

    it.each([
        [ 'cleared', undefined ],
        [ 'changed', 'other-room' ]
    ])('cancels the queue attempt and disconnects when the room is %s', async (_description, room) => {
        const store = createQueueStore();
        const { onMessage, onOpen } = startQueueAttempt(store);

        onOpen?.();
        expect(store.getState()['features/visitors'].inQueue).toBe(true);

        store.dispatch({ room, type: SET_ROOM });
        expect(mocks.wsDisconnect).toHaveBeenCalledTimes(1);
        expect(beforeUnloadHandlers.size).toBe(0);

        mocks.setInVisitorsQueue.mockClear();
        onOpen?.();
        onMessage({ randomDelayMs: 1000, status: 'live' });
        await vi.advanceTimersByTimeAsync(500);

        expect(mocks.setInVisitorsQueue).not.toHaveBeenCalled();
        expect(mocks.joinConference).not.toHaveBeenCalled();
        expect(mocks.wsDisconnect).toHaveBeenCalledTimes(1);
    });

    it('cancels a pending delayed join when the room changes', async () => {
        const store = createQueueStore();
        const { onMessage, onOpen } = startQueueAttempt(store);

        onOpen?.();
        onMessage({ randomDelayMs: 1000, status: 'live' });
        await vi.advanceTimersByTimeAsync(0);
        expect(mocks.wsDisconnect).toHaveBeenCalledTimes(1);

        store.dispatch({ room: undefined, type: SET_ROOM });
        await vi.advanceTimersByTimeAsync(500);

        expect(mocks.joinConference).not.toHaveBeenCalled();
        expect(mocks.wsDisconnect).toHaveBeenCalledTimes(1);
        expect(beforeUnloadHandlers.size).toBe(0);
    });

    it('cancels the current attempt on a same-room SET_ROOM and lets the next attempt join', async () => {
        const store = createQueueStore();
        const firstAttempt = startQueueAttempt(store);

        firstAttempt.onOpen?.();
        expect(store.getState()['features/visitors'].inQueue).toBe(true);
        expect(mocks.wsIsActive()).toBe(true);

        store.dispatch({ room: 'test-room', type: SET_ROOM });
        expect(mocks.wsDisconnect).toHaveBeenCalledTimes(1);
        expect(beforeUnloadHandlers.size).toBe(0);

        mocks.setInVisitorsQueue.mockClear();
        firstAttempt.onOpen?.();
        firstAttempt.onMessage({ randomDelayMs: 1000, status: 'live' });
        await vi.advanceTimersByTimeAsync(500);
        expect(mocks.setInVisitorsQueue).not.toHaveBeenCalled();
        expect(mocks.joinConference).not.toHaveBeenCalled();

        const secondAttempt = startQueueAttempt(store);

        secondAttempt.onOpen?.();
        secondAttempt.onMessage({ randomDelayMs: 1000, status: 'live' });
        await vi.advanceTimersByTimeAsync(0);
        await vi.advanceTimersByTimeAsync(500);
        expect(mocks.joinConference).toHaveBeenCalledTimes(1);
        expect(mocks.wsDisconnect).toHaveBeenCalledTimes(2);
        expect(store.getState()['features/visitors'].inQueue).toBe(false);
    });

    it('does not disconnect when the room is set without an active queue attempt', () => {
        const store = createQueueStore();

        store.dispatch({ room: 'test-room', type: SET_ROOM });

        expect(mocks.wsDisconnect).not.toHaveBeenCalled();
    });

    it('cancels a pending timer when a new queue attempt starts without leaving the queue', async () => {
        const store = createQueueStore();
        const firstAttempt = startQueueAttempt(store);

        firstAttempt.onOpen?.();
        firstAttempt.onMessage({ randomDelayMs: 1000, status: 'live' });
        await vi.advanceTimersByTimeAsync(0);

        const secondAttempt = startQueueAttempt(store);

        secondAttempt.onOpen?.();
        secondAttempt.onMessage({ randomDelayMs: 2000, status: 'live' });
        await vi.advanceTimersByTimeAsync(0);
        await vi.advanceTimersByTimeAsync(500);
        expect(mocks.joinConference).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(500);
        expect(mocks.joinConference).toHaveBeenCalledTimes(1);
        expect(mocks.wsDisconnect).toHaveBeenCalledTimes(2);
    });

    it('ignores a pending disconnect continuation when a new queue attempt starts without leaving', async () => {
        const resolveFirstDisconnect = deferNextDisconnect();
        const store = createQueueStore();
        const firstAttempt = startQueueAttempt(store);

        firstAttempt.onOpen?.();
        firstAttempt.onMessage({ randomDelayMs: 1000, status: 'live' });

        const secondAttempt = startQueueAttempt(store);

        secondAttempt.onOpen?.();
        secondAttempt.onMessage({ randomDelayMs: 1000, status: 'live' });
        resolveFirstDisconnect();
        await vi.advanceTimersByTimeAsync(0);
        await vi.advanceTimersByTimeAsync(500);

        expect(mocks.joinConference).toHaveBeenCalledTimes(1);
        expect(mocks.wsDisconnect).toHaveBeenCalledTimes(2);
    });

    it('ignores stale queue callbacks when a new queue attempt starts without leaving', async () => {
        const store = createQueueStore();
        const firstAttempt = startQueueAttempt(store);

        firstAttempt.onOpen?.();
        mocks.setInVisitorsQueue.mockClear();

        const secondAttempt = startQueueAttempt(store);

        firstAttempt.onOpen?.();
        firstAttempt.onMessage({ randomDelayMs: 1000, status: 'live' });
        await vi.advanceTimersByTimeAsync(500);
        expect(mocks.setInVisitorsQueue).not.toHaveBeenCalled();
        expect(mocks.joinConference).not.toHaveBeenCalled();

        secondAttempt.onOpen?.();
        expect(mocks.setInVisitorsQueue).toHaveBeenCalledWith(true);

        secondAttempt.onMessage({ randomDelayMs: 1000, status: 'live' });
        await vi.advanceTimersByTimeAsync(0);
        await vi.advanceTimersByTimeAsync(500);
        expect(mocks.joinConference).toHaveBeenCalledTimes(1);
    });

    it('ignores a previous page unload handler after a new queue attempt starts without leaving', async () => {
        const store = createQueueStore();
        const firstAttempt = startQueueAttempt(store);

        firstAttempt.onOpen?.();
        const firstUnloadHandler = lastBeforeUnloadHandler;

        const secondAttempt = startQueueAttempt(store);

        expect(lastBeforeUnloadHandler).not.toBe(firstUnloadHandler);
        expect(beforeUnloadHandlers.size).toBe(1);

        secondAttempt.onOpen?.();
        secondAttempt.onMessage({ randomDelayMs: 1000, status: 'live' });
        await vi.advanceTimersByTimeAsync(0);

        firstUnloadHandler?.();
        await vi.advanceTimersByTimeAsync(500);

        expect(mocks.joinConference).toHaveBeenCalledTimes(1);
        expect(mocks.wsDisconnect).toHaveBeenCalledTimes(1);
        expect(beforeUnloadHandlers.size).toBe(0);
    });
});
