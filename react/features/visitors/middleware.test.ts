import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
    return {
        hideNotification: vi.fn((uid: string) => ({ type: 'HIDE_NOTIFICATION', uid })),
        registeredMiddleware: undefined as any,
        showNotification: vi.fn((props: any, timeout: any) => ({ props, timeout, type: 'SHOW_NOTIFICATION' })),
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
    getLocalParticipant: (state: any) => state['features/base/participants'].local,
    getParticipantById: vi.fn(),
    isLocalParticipantModerator: (stateful: any) => {
        const state = typeof stateful === 'function' ? stateful() : stateful;

        return state['features/base/participants'].local?.role === 'moderator';
    }
}));
vi.mock('../base/redux/MiddlewareRegistry', () => ({
    default: {
        register: (middleware: any) => {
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
    getVisitorsInQueueCount: (stateful: any) => {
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

import { PARTICIPANT_UPDATED } from '../base/participants/actionTypes';
import { NOTIFICATION_TIMEOUT_TYPE, VISITORS_NOT_LIVE_NOTIFICATION_ID } from '../notifications/constants';

import './middleware';

describe('visitors middleware PARTICIPANT_UPDATED', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.wsIsActive.mockReturnValue(false);
    });

    it('subscribes to visitor queue and shows go-live notification when local participant becomes moderator', () => {
        let state: any = {
            'features/base/conference': {
                metadata: { visitors: { live: false } },
                room: 'test-room'
            },
            'features/base/config': {
                hosts: { muc: 'conference.example.com' },
                visitors: { queueService: 'queue.example.com' }
            },
            'features/base/jwt': { jwt: 'test-jwt' },
            'features/base/participants': {
                local: { id: 'local-1', local: true, role: 'participant' }
            },
            'features/visitors': { count: 3 }
        };
        const dispatch = vi.fn(action => action);
        const getState = vi.fn(() => state);
        const next = vi.fn((action: any) => {
            if (action.type === PARTICIPANT_UPDATED && action.participant.local) {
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

        mocks.registeredMiddleware({ dispatch, getState })(next)({
            participant: { id: 'local-1', local: true, role: 'moderator' },
            type: PARTICIPANT_UPDATED
        });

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
        let state: any = {
            'features/base/conference': {
                metadata: { visitors: { live: false } },
                room: 'test-room'
            },
            'features/base/config': {
                hosts: { muc: 'conference.example.com' },
                visitors: { queueService: 'queue.example.com' }
            },
            'features/base/jwt': { jwt: 'test-jwt' },
            'features/base/participants': {
                local: { id: 'local-1', local: true, role: 'participant' }
            },
            'features/visitors': { count: 0 }
        };
        const dispatch = vi.fn(action => action);
        const getState = vi.fn(() => state);
        const next = vi.fn((action: any) => {
            if (action.type === PARTICIPANT_UPDATED && action.participant.local) {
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

        mocks.registeredMiddleware({ dispatch, getState })(next)({
            participant: { id: 'local-1', local: true, name: 'Alice' },
            type: PARTICIPANT_UPDATED
        });

        expect(next).toHaveBeenCalledTimes(1);
        expect(mocks.wsConnect).not.toHaveBeenCalled();
        expect(mocks.showNotification).not.toHaveBeenCalled();
    });

    it('hides go-live notification and disconnects queue when local participant becomes moderator in a live meeting', () => {
        let state: any = {
            'features/base/conference': {
                metadata: { visitors: { live: true } },
                room: 'test-room'
            },
            'features/base/config': {
                hosts: { muc: 'conference.example.com' },
                visitors: { queueService: 'queue.example.com' }
            },
            'features/base/jwt': { jwt: 'test-jwt' },
            'features/base/participants': {
                local: { id: 'local-1', local: true, role: 'participant' }
            },
            'features/visitors': { count: 0 }
        };
        const dispatch = vi.fn(action => action);
        const getState = vi.fn(() => state);
        const next = vi.fn((action: any) => {
            if (action.type === PARTICIPANT_UPDATED && action.participant.local) {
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

        mocks.registeredMiddleware({ dispatch, getState })(next)({
            participant: { id: 'local-1', local: true, role: 'moderator' },
            type: PARTICIPANT_UPDATED
        });

        expect(next).toHaveBeenCalledTimes(1);
        expect(mocks.wsConnect).not.toHaveBeenCalled();
        expect(mocks.hideNotification).toHaveBeenCalledWith(VISITORS_NOT_LIVE_NOTIFICATION_ID);
        expect(mocks.wsDisconnect).toHaveBeenCalledTimes(1);
    });
});
