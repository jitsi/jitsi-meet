import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CONFERENCE_JOIN_IN_PROGRESS } from '../base/conference/actionTypes';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';

import { SIP_GW_INVITE_ROOMS } from './actionTypes';
import logger from './logger';
import './middleware';

vi.mock('../base/redux/MiddlewareRegistry', () => ({ default: { register: vi.fn() } }));
vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiConferenceEvents: { VIDEO_SIP_GW_SESSION_STATE_CHANGED: 'session-state-changed' },
    JitsiSIPVideoGWStatus: {
        ERROR_NO_CONNECTION: 'error_no_connection',
        ERROR_SESSION_EXISTS: 'error_session_already_exists',
        STATE_FAILED: 'failed',
        STATE_OFF: 'off',
        STATE_ON: 'on',
        STATE_PENDING: 'pending',
        STATUS_BUSY: 'busy'
    }
}));
vi.mock('../notifications/actions', () => {
    const create = (type: string) => (props: object) => {
        return {
            ...props,
            type
        };
    };

    return {
        showErrorNotification: create('ERROR'),
        showNotification: create('INFO'),
        showWarningNotification: create('WARNING')
    };
});
vi.mock('./logger', () => ({ default: { error: vi.fn() } }));

const middleware = vi.mocked(MiddlewareRegistry.register).mock.lastCall?.[0] as Function;

const run = (action: object) => {
    const dispatch = vi.fn();
    const next = vi.fn(a => a);

    expect(middleware({ dispatch })(next)(action)).toBe(action);
    expect(next).toHaveBeenCalledExactlyOnceWith(action);

    return dispatch;
};

describe('videosipgw/middleware', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('SIP_GW_INVITE_ROOMS', () => {
        const roomA = {
            id: 'a@sip.example.com',
            name: 'Room A'
        };
        const roomB = {
            id: 'b@sip.example.com',
            name: 'Room B'
        };
        const invite = (createVideoSIPGWSession: Function, rooms: object[]) => run({
            conference: { createVideoSIPGWSession },
            rooms,
            type: SIP_GW_INVITE_ROOMS
        });

        it('starts a session for every room', () => {
            const start = vi.fn();
            const create = vi.fn(() => {
                return { start };
            });

            expect(invite(create, [ roomA, roomB ])).not.toHaveBeenCalled();
            expect(create.mock.calls).toStrictEqual([
                [ roomA.id, roomA.name ],
                [ roomB.id, roomB.name ]
            ]);
            expect(start).toHaveBeenCalledTimes(2);
            expect(logger.error).not.toHaveBeenCalled();
        });

        it.each([
            [ 'address', { name: 'Room' } ],
            [ 'name', { id: 'sip@example.com' } ]
        ])('skips a room without %s and invites the next one', (_, invalid) => {
            const start = vi.fn();
            const create = vi.fn(() => {
                return { start };
            });

            invite(create, [ invalid, roomB ]);

            expect(create).toHaveBeenCalledExactlyOnceWith(roomB.id, roomB.name);
            expect(start).toHaveBeenCalledTimes(1);
            expect(logger.error).toHaveBeenCalledTimes(1);
        });

        it.each([
            [ 'error_no_connection', {
                descriptionKey: 'videoSIPGW.errorInvite',
                titleKey: 'videoSIPGW.errorInviteTitle',
                type: 'ERROR'
            } ],
            [ 'error_session_already_exists', {
                titleArguments: { displayName: 'Room A' },
                titleKey: 'videoSIPGW.errorAlreadyInvited',
                type: 'WARNING'
            } ]
        ])('notifies about %s and stops inviting', (message, notification) => {
            const create = vi.fn(() => new Error(message));

            expect(invite(create, [ roomA, roomB ])).toHaveBeenCalledExactlyOnceWith(notification);
            expect(create).toHaveBeenCalledTimes(1);
            expect(logger.error).not.toHaveBeenCalled();
        });

        it('only logs an unknown error', () => {
            const error = new Error('unknown');

            expect(invite(() => error, [ roomA ])).not.toHaveBeenCalled();
            expect(logger.error).toHaveBeenCalledExactlyOnceWith(expect.any(String), error);
        });
    });

    describe('session state changes', () => {
        const change = (event: object) => {
            const on = vi.fn();
            const dispatch = run({
                conference: { on },
                type: CONFERENCE_JOIN_IN_PROGRESS
            });

            expect(on).toHaveBeenCalledExactlyOnceWith('session-state-changed', expect.any(Function));
            on.mock.calls[0][1]({
                displayName: 'Room A',
                ...event
            });

            return dispatch;
        };

        it.each([
            [ 'a pending session', { newState: 'pending' }, {
                titleArguments: { displayName: 'Room A' },
                titleKey: 'videoSIPGW.pending',
                type: 'INFO'
            } ],
            [ 'a failed session', { newState: 'failed' }, {
                descriptionKey: 'videoSIPGW.errorInviteFailed',
                titleArguments: { displayName: 'Room A' },
                titleKey: 'videoSIPGW.errorInviteFailedTitle',
                type: 'ERROR'
            } ],
            [ 'a busy gateway', {
                failureReason: 'busy',
                newState: 'off'
            }, {
                descriptionKey: 'videoSIPGW.busy',
                titleKey: 'videoSIPGW.busyTitle',
                type: 'ERROR'
            } ]
        ])('notifies about %s', (_, event, notification) => {
            expect(change(event)).toHaveBeenCalledExactlyOnceWith(notification);
            expect(logger.error).not.toHaveBeenCalled();
        });

        it('only logs an unknown failure reason', () => {
            expect(change({
                failureReason: 'unknown',
                newState: 'off'
            })).not.toHaveBeenCalled();
            expect(logger.error).toHaveBeenCalledTimes(1);
        });

        it.each([ 'off', 'on' ])('is silent when a session turns %s normally', newState => {
            expect(change({ newState })).not.toHaveBeenCalled();
            expect(logger.error).not.toHaveBeenCalled();
        });
    });
});
