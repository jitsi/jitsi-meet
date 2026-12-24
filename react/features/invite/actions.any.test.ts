import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SET_CALLEE_INFO_VISIBLE } from './actionTypes';
import { invite } from './actions.any';
import { INVITE_TYPES } from './constants';

const mocks = vi.hoisted(() => ({
    getInviteURL: vi.fn(() => 'https://meet.example.com/room'),
    invitePeopleAndChatRooms: vi.fn(),
    inviteSipEndpoints: vi.fn(),
    loggerError: vi.fn()
}));

vi.mock('../base/connection/functions', () => ({
    getInviteURL: mocks.getInviteURL
}));

vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: vi.fn(() => ({ name: 'Me' })),
    getParticipantCount: vi.fn(() => 2)
}));

vi.mock('../videosipgw/actions', () => ({
    inviteVideoRooms: vi.fn()
}));

vi.mock('./_utils', () => ({
    getDialInConferenceID: vi.fn(),
    getDialInNumbers: vi.fn()
}));

vi.mock('./functions', () => ({
    invitePeopleAndChatRooms: mocks.invitePeopleAndChatRooms,
    inviteSipEndpoints: mocks.inviteSipEndpoints,
    isDialInEnabled: vi.fn()
}));

vi.mock('./logger', () => ({
    default: { error: mocks.loggerError }
}));

const user = {
    id: 'u1',
    type: INVITE_TYPES.USER
};
const sip = {
    address: 'a@sip.example.com',
    type: INVITE_TYPES.SIP
};
const phone = {
    number: '+15550100',
    type: INVITE_TYPES.PHONE
};

const conference = {
    dial: vi.fn(),
    options: { name: 'room' }
};

const run = (invitees: any[], calleeInfoVisible = false) => {
    const dispatch = vi.fn();
    const getState = () => ({
        'features/base/conference': {
            conference,
            password: 'pass'
        },
        'features/base/config': {
            inviteServiceUrl: 'https://invite.example.com',
            sipInviteUrl: 'https://sip.example.com'
        },
        'features/base/connection': { locationURL: new URL('https://meet.example.com/room') },
        'features/base/jwt': { jwt: 'jwt' },
        'features/invite': { calleeInfoVisible }
    });

    return {
        dispatch,
        result: invite(invitees)(dispatch, getState as any)
    };
};

describe('invite action', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        conference.dial.mockResolvedValue(undefined);
    });

    it('removes every invitee that was sent', async () => {
        mocks.invitePeopleAndChatRooms.mockResolvedValue({ ok: true });
        mocks.inviteSipEndpoints.mockResolvedValue({ ok: true });

        const { result } = run([ user, sip, phone ]);

        await expect(result).resolves.toEqual([]);
    });

    it('keeps the SIP invitees when the SIP service rejects', async () => {
        mocks.invitePeopleAndChatRooms.mockResolvedValue({ ok: true });
        mocks.inviteSipEndpoints.mockRejectedValue(new Error('status 403'));

        const { dispatch, result } = run([ user, sip ]);

        await expect(result).resolves.toEqual([ sip ]);
        expect(mocks.loggerError).toHaveBeenCalled();
        expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: SET_CALLEE_INFO_VISIBLE }));
    });

    it('keeps the users when the invite service rejects', async () => {
        mocks.invitePeopleAndChatRooms.mockRejectedValue(new Error('status 500'));
        mocks.inviteSipEndpoints.mockResolvedValue({ ok: true });

        const { dispatch, result } = run([ user, sip ]);

        await expect(result).resolves.toEqual([ user ]);
        expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: SET_CALLEE_INFO_VISIBLE }));
    });

    it('hides visible callee info when the invite service rejects', async () => {
        mocks.invitePeopleAndChatRooms.mockRejectedValue(new Error('status 500'));

        const { dispatch, result } = run([ user ], true);

        await expect(result).resolves.toEqual([ user ]);
        expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
            type: SET_CALLEE_INFO_VISIBLE,
            calleeInfoVisible: false
        }));
    });
});
