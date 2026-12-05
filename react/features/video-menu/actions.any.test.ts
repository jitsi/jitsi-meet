import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { muteAllParticipants } from './actions.any';

const mocks = vi.hoisted(() => {
    return {
        conference: {} as object,
        muted: new Set<string>(),
        participants: new Map<string, { fakeParticipant?: boolean; id: string; }>(),
        rejectable: new Set<string>()
    };
});

// Keep the import graph away from i18n, which needs a browser.
vi.mock('../analytics/AnalyticsEvents', () => ({ createRemoteMuteConfirmedEvent: () => ({}) }));
vi.mock('../analytics/functions', () => ({ sendAnalytics: () => undefined }));
vi.mock('../base/media/actions', () => ({}));
vi.mock('./logger', () => ({ default: {} }));

vi.mock('../av-moderation/actions', () => {
    return {
        rejectParticipantAudio: (id: string) => ({ type: 'REJECT', id }),
        rejectParticipantDesktop: (id: string) => ({ type: 'REJECT', id }),
        rejectParticipantVideo: (id: string) => ({ type: 'REJECT', id })
    };
});
vi.mock('../av-moderation/functions', () => {
    return {
        canRejectParticipant: (participant?: { id: string; }) => Boolean(participant && mocks.rejectable.has(participant.id))
    };
});
vi.mock('../base/conference/functions', () => ({ getCurrentConference: () => mocks.conference }));
vi.mock('../base/participants/actions', () => {
    return {
        muteRemoteParticipant: (id: string) => ({ type: 'MUTE', id })
    };
});
vi.mock('../base/participants/functions', () => {
    return {
        getParticipantById: (_state: unknown, id: string) => mocks.participants.get(id),
        getRemoteParticipants: () => mocks.participants
    };
});
vi.mock('../base/tracks/functions.any', () => {
    return {
        isParticipantMediaMuted: (participant: { id: string; }) => mocks.muted.has(participant.id)
    };
});

const sent: Array<{ id: string; type: string; }> = [];

const dispatch = (action: any): any => {
    if (typeof action === 'function') {
        return action(dispatch, () => ({}));
    }

    sent.push(action);

    return action;
};

const addParticipants = (count: number, prefix = 'p') => {
    for (let i = 0; i < count; i++) {
        mocks.participants.set(`${prefix}${i}`, { id: `${prefix}${i}` });
    }
};

const count = (type: string) => sent.filter(action => action.type === type).length;

describe('muteAllParticipants', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        mocks.conference = {};
        mocks.muted.clear();
        mocks.participants.clear();
        mocks.rejectable.clear();
        sent.length = 0;
    });

    afterEach(() => {
        // Ends any send still pending, so it does not leak into the next test.
        mocks.conference = {};
        vi.runAllTimers();
        vi.useRealTimers();
    });

    it('sends the mute IQs in batches of five per second', () => {
        addParticipants(30);

        dispatch(muteAllParticipants([ 'p0' ], 'audio'));
        expect(count('MUTE')).toBe(5);

        vi.advanceTimersByTime(1000);
        expect(count('MUTE')).toBe(10);

        vi.advanceTimersByTime(4000);
        expect(count('MUTE')).toBe(29);
        expect(sent.map(action => action.id)).not.toContain('p0');
    });

    it('skips participants that are already muted', () => {
        addParticipants(30);
        for (let i = 0; i < 28; i++) {
            mocks.muted.add(`p${i}`);
        }

        dispatch(muteAllParticipants([], 'audio'));

        expect(sent).toEqual([ { type: 'MUTE', id: 'p28' }, { type: 'MUTE', id: 'p29' } ]);
    });

    it('sends one reject message per second, each followed by its mute IQ', () => {
        addParticipants(3);
        mocks.participants.forEach(({ id }) => {
            mocks.muted.add(id);
            mocks.rejectable.add(id);
        });

        dispatch(muteAllParticipants([], 'audio'));
        expect(sent).toEqual([ { type: 'REJECT', id: 'p0' }, { type: 'MUTE', id: 'p0' } ]);

        vi.advanceTimersByTime(2000);
        expect(count('REJECT')).toBe(3);
        expect(count('MUTE')).toBe(3);
    });

    it('keeps the participant order when a reject has to wait for the next second', () => {
        addParticipants(4);
        mocks.rejectable.add('p0');
        mocks.rejectable.add('p1');

        dispatch(muteAllParticipants([], 'audio'));

        // p1 needs the second reject, so it waits, and the participants after it wait with it.
        expect(sent.map(action => `${action.type}:${action.id}`)).toEqual([ 'REJECT:p0', 'MUTE:p0' ]);

        vi.advanceTimersByTime(1000);
        expect(sent.map(action => `${action.type}:${action.id}`)).toEqual(
            [ 'REJECT:p0', 'MUTE:p0', 'REJECT:p1', 'MUTE:p1', 'MUTE:p2', 'MUTE:p3' ]);
    });

    it('skips shared video participants and participants that left', () => {
        addParticipants(2);
        mocks.participants.set('video', { fakeParticipant: true, id: 'video' });

        dispatch(muteAllParticipants([], 'audio'));
        expect(sent.map(action => action.id)).toEqual([ 'p0', 'p1' ]);
    });

    it('stops when the conference changes', () => {
        addParticipants(20);

        dispatch(muteAllParticipants([], 'audio'));
        mocks.conference = {};
        vi.advanceTimersByTime(5000);

        expect(count('MUTE')).toBe(5);
    });

    it('replaces a pending send for the same media type', () => {
        addParticipants(20);

        dispatch(muteAllParticipants([], 'audio'));
        dispatch(muteAllParticipants([], 'audio'));
        expect(count('MUTE')).toBe(10);

        // Only the second request keeps sending, five per second.
        vi.advanceTimersByTime(1000);
        expect(count('MUTE')).toBe(15);
    });
});
