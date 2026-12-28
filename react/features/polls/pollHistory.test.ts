// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { listeners, reducers } = vi.hoisted(() => ({
    listeners: [] as Function[],
    reducers: {} as Record<string, Function>
}));

vi.mock('../analytics/AnalyticsEvents', () => ({ createPollEvent: vi.fn() }));
vi.mock('../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../base/redux/StateListenerRegistry', () => ({
    default: { register: (_selector: Function, listener: Function) => listeners.push(listener) }
}));
vi.mock('../base/redux/MiddlewareRegistry', () => ({ default: { register: vi.fn() } }));
vi.mock('../base/redux/ReducerRegistry', () => ({
    default: {
        register: (name: string, reducer: Function) => {
            reducers[name] = reducer;
        }
    }
}));
vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiConferenceEvents: {
        POLL_ANSWER_RECEIVED: 'conference.pollAnswerReceived',
        POLL_CLOSED: 'conference.pollClosed',
        POLL_RECEIVED: 'conference.pollReceived'
    }
}));
vi.mock('../base/conference/functions', () => ({
    getCurrentConference: (state: any) => state['features/base/conference'].conference
}));
vi.mock('../base/participants/functions', () => ({
    getParticipantById: vi.fn(),
    getParticipantDisplayName: vi.fn()
}));
vi.mock('../base/sounds/actions', () => ({ playSound: vi.fn() }));
vi.mock('../chat/constants', () => ({ ChatTabs: {} }));
vi.mock('../conference/functions.any', () => ({ arePollsDisabled: () => false }));
vi.mock('../notifications/actions', () => ({ showNotification: () => ({ type: 'SHOW_NOTIFICATION' }) }));
vi.mock('../notifications/constants', () => ({
    NOTIFICATION_TIMEOUT_TYPE: {},
    NOTIFICATION_TYPE: {}
}));

import './middleware';
import './reducer';

const LOCAL_ID = 'aabbccdd';
const REMOTE_ID = '11223344';

describe('polls sent by the server when a room is joined', () => {
    let polls: any;
    let receivePoll: Function;

    beforeEach(() => {
        const reduce = reducers['features/polls'];
        const conference = {
            myUserId: () => LOCAL_ID,
            on: (event: string, handler: Function) => {
                if (event === 'conference.pollReceived') {
                    receivePoll = handler;
                }
            }
        };

        polls = reduce(undefined, { type: '@@INIT' });
        listeners[0](conference, {
            dispatch: (action: any) => {
                polls = reduce(polls, action);
            },
            getState: () => ({
                'features/base/conference': { conference },
                'features/polls': polls
            })
        }, undefined);
    });

    const receive = (yesVoters: any, noVoters: any, history = true) => {
        receivePoll({
            answers: [ { name: 'Yes', voters: yesVoters }, { name: 'No', voters: noVoters } ],
            history,
            pollId: 'poll-1',
            question: 'Tea?',
            senderId: REMOTE_ID
        });

        return polls.polls['poll-1'];
    };

    it('shows the results and keeps the vote of the local participant', () => {
        const poll = receive([ { id: REMOTE_ID, name: 'Bob' } ], [ { id: LOCAL_ID, name: 'Alice' } ]);

        expect(poll.lastVote).toEqual([ false, true ]);
        expect(poll.showResults).toBe(true);
    });

    it('asks for a vote when only others have voted', () => {
        const poll = receive([ { id: REMOTE_ID, name: 'Bob' } ], undefined);

        expect(poll.lastVote).toBeNull();
        expect(poll.showResults).toBe(false);
    });

    it('asks for a vote in a poll that was just created', () => {
        const poll = receive([ { id: LOCAL_ID, name: 'Alice' } ], undefined, false);

        expect(poll.lastVote).toBeNull();
        expect(poll.showResults).toBe(false);
    });
});
