import { describe, expect, it, vi } from 'vitest';

import { processDestroyConferenceEvent, sendLocalParticipant } from './functions';

vi.mock('../../app/functions', () => ({}));
vi.mock('../../mobile/external-api/actions', () => ({}));
vi.mock('../../notifications/actions', () => ({}));
vi.mock('../../notifications/constants', () => ({}));
vi.mock('../../transcribing/functions', () => ({}));
vi.mock('../connection/actions', () => ({ connect: vi.fn(() => ({ type: 'CONNECT' })) }));
vi.mock('../connection/actions.any', () => ({ disconnect: vi.fn(() => ({ type: 'DISCONNECT' })) }));
vi.mock('../lib-jitsi-meet', () => ({ JitsiTrackErrors: {} }));
vi.mock('../media/actions', () => ({}));
vi.mock('../media/constants', () => ({}));
vi.mock('../participants/actions', () => ({}));
vi.mock('../participants/functions', () => ({
    getLocalParticipant: (state: any) => state['features/base/participants'].local
}));
vi.mock('../util/uri', () => ({}));
vi.mock('./actions', () => ({ conferenceWillInit: vi.fn(() => ({ type: 'CONFERENCE_WILL_INIT' })) }));
vi.mock('./logger', () => ({ default: { info: vi.fn() } }));

const createState = (localRecording: boolean, notifyAllParticipants: boolean) => {
    return {
        'features/base/config': {
            localRecording: { notifyAllParticipants }
        },
        'features/base/participants': {
            local: {
                id: 'local',
                localRecording,
                name: 'Me'
            }
        }
    };
};

const createConference = () => {
    return {
        sendCommand: vi.fn(),
        setDisplayName: vi.fn(),
        setLocalParticipantProperty: vi.fn()
    };
};

describe('sendLocalParticipant', () => {
    it('tells the new room about a local recording that is still running', () => {
        const conference = createConference();

        sendLocalParticipant(createState(true, true) as any, conference as any);

        expect(conference.setLocalParticipantProperty).toHaveBeenCalledWith('localRecording', true);
    });

    it('sends nothing about local recording when the participant is not recording', () => {
        const conference = createConference();

        sendLocalParticipant(createState(false, true) as any, conference as any);

        expect(conference.setLocalParticipantProperty).not.toHaveBeenCalledWith('localRecording', expect.anything());
    });

    it('sends nothing about local recording when notifying everyone is off', () => {
        const conference = createConference();

        sendLocalParticipant(createState(true, false) as any, conference as any);

        expect(conference.setLocalParticipantProperty).not.toHaveBeenCalledWith('localRecording', expect.anything());
    });
});

describe('processDestroyConferenceEvent', () => {
    const ROOM_JID = 'room1@conference.example.com';

    const createDestroyState = () => {
        return {
            'features/base/conference': {
                conference: { room: { roomjid: ROOM_JID } }
            }
        };
    };

    // lib-jitsi-meet passes the reason first and then the jid of the alternate venue.
    it('reconnects when the room is destroyed with its own jid as the alternate venue', async () => {
        const dispatch = vi.fn((action: any) => (action?.type === 'DISCONNECT' ? Promise.resolve() : action));

        const handled = processDestroyConferenceEvent(
            createDestroyState() as any, dispatch as any, [ 'The meeting has been terminated silently', ROOM_JID ]);

        expect(handled).toBe(true);
        await new Promise<void>(resolve => {
            setTimeout(() => resolve(), 0);
        });
        expect(dispatch).toHaveBeenCalledWith({ type: 'DISCONNECT' });
        expect(dispatch).toHaveBeenCalledWith({ type: 'CONFERENCE_WILL_INIT' });
        expect(dispatch).toHaveBeenCalledWith({ type: 'CONNECT' });
    });

    it('does not reconnect when the alternate venue is another room', () => {
        const dispatch = vi.fn();

        const handled = processDestroyConferenceEvent(
            createDestroyState() as any, dispatch as any, [ 'Breakout room removed.', 'main@conference.example.com' ]);

        expect(handled).toBe(false);
        expect(dispatch).not.toHaveBeenCalled();
    });

    it('does not reconnect when the room is destroyed without an alternate venue', () => {
        const dispatch = vi.fn();

        const handled = processDestroyConferenceEvent(
            createDestroyState() as any, dispatch as any, [ 'The meeting has been terminated' ]);

        expect(handled).toBe(false);
        expect(dispatch).not.toHaveBeenCalled();
    });

    it('does not take a reason that equals the room jid as the alternate venue', () => {
        const dispatch = vi.fn();

        const handled = processDestroyConferenceEvent(createDestroyState() as any, dispatch as any, [ ROOM_JID ]);

        expect(handled).toBe(false);
    });

    it('does not reconnect when there is no current conference and only a reason is given', () => {
        const dispatch = vi.fn();

        const handled = processDestroyConferenceEvent(
            { 'features/base/conference': {} } as any, dispatch as any, [ 'The lobby room was destroyed' ]);

        expect(handled).toBe(false);
        expect(dispatch).not.toHaveBeenCalled();
    });
});
