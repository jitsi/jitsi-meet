import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PARTICIPANT_UPDATED } from '../base/participants/actionTypes';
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
    'features/base/jwt': { jwt: string; };
    'features/base/participants': {
        local: { id: string; local: boolean; name?: string; role: string; };
    };
    'features/visitors': { count: number; inQueue: boolean; };
}

type NextFn = (action: IParticipantUpdatedAction) => IParticipantUpdatedAction;
type MiddlewareFn = (store: { dispatch: Function; getState: () => ITestState; }) => (next: NextFn) => NextFn;

const mocks = vi.hoisted(() => {
    return {
        hideNotification: vi.fn((uid: string) => ({ type: 'HIDE_NOTIFICATION', uid })),
        registeredMiddleware: undefined as MiddlewareFn | undefined,
        showNotification: vi.fn((props: unknown, timeout: unknown) => ({ props, timeout, type: 'SHOW_NOTIFICATION' })),
        wsConnect: vi.fn(),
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
    JitsiConnectionErrors: {}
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
vi.mock('../prejoin/actions', () => ({ joinConference: vi.fn() }));
vi.mock('./VisitorsListWebsocketClient', () => ({
    VisitorsListWebsocketClient: { getInstance: () => ({ connectVisitorsList: vi.fn(), disconnect: vi.fn() }) }
}));
vi.mock('./actions', () => ({
    approveRequest: vi.fn(),
    clearPromotionRequest: vi.fn(),
    denyRequest: vi.fn(),
    goLive: vi.fn(),
    promotionRequestReceived: vi.fn(),
    setInVisitorsQueue: vi.fn(),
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
            disconnect: mocks.wsDisconnect,
            isActive: mocks.wsIsActive
        })
    }
}));

import './middleware';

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
