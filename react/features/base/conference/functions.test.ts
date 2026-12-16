import { describe, expect, it, vi } from 'vitest';

import { sendLocalParticipant } from './functions';

vi.mock('../../app/functions', () => ({}));
vi.mock('../../mobile/external-api/actions', () => ({}));
vi.mock('../../notifications/actions', () => ({}));
vi.mock('../../notifications/constants', () => ({}));
vi.mock('../../transcribing/functions', () => ({}));
vi.mock('../connection/actions', () => ({}));
vi.mock('../connection/actions.any', () => ({}));
vi.mock('../lib-jitsi-meet', () => ({ JitsiTrackErrors: {} }));
vi.mock('../media/actions', () => ({}));
vi.mock('../media/constants', () => ({}));
vi.mock('../participants/actions', () => ({}));
vi.mock('../participants/functions', () => ({
    getLocalParticipant: (state: any) => state['features/base/participants'].local
}));
vi.mock('../util/uri', () => ({}));
vi.mock('./actions', () => ({}));
vi.mock('./logger', () => ({ default: {} }));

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
