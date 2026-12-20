// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

const { registeredListeners } = vi.hoisted(() => ({
    registeredListeners: [] as Array<{ listener: Function; selector: Function; }>
}));

vi.mock('../base/i18n/i18next', () => ({
    default: { t: (k: string) => k }
}));
vi.mock('../base/i18n/languageDetector.web', () => ({ default: {} }));
vi.mock('../../../modules/UI/videolayout/LargeVideoManager', () => ({}));
vi.mock('../../../modules/UI/videolayout/VideoContainer', () => ({}));

vi.mock('../base/redux/StateListenerRegistry', () => ({
    default: {
        register: (selector: Function, listener: Function) => {
            registeredListeners.push({
                selector,
                listener
            });
        }
    }
}));

vi.mock('../base/lib-jitsi-meet/functions.any', () => ({}));
vi.mock('../base/lib-jitsi-meet/_.web', () => ({ default: { events: { track: {} } } }));
vi.mock('../base/environment/environment', () => ({}));

vi.mock('../base/lib-jitsi-meet', () => ({
    default: {
        errors: {
            conference: {},
            connection: {}
        },
        util: {
            browser: {}
        }
    },
    JitsiConferenceEvents: {
        POLL_RECEIVED: 'conference.pollReceived',
        POLL_ANSWER_RECEIVED: 'conference.pollAnswerReceived',
        POLL_CLOSED: 'conference.pollClosed'
    },
    JitsiRecordingConstants: {
        status: {
            OFF: 'off',
            PENDING: 'pending',
            ON: 'on'
        }
    },
    JitsiTrackErrors: {}
}));

vi.mock('../base/conference/functions', () => ({
    getCurrentConference: (state: any) => state['features/base/conference'].conference
}));

vi.mock('./actions', () => ({
    clearPolls: () => ({ type: 'CLEAR_POLLS' }),
    receivePoll: vi.fn(),
    receiveAnswer: vi.fn(),
    receivePollClosed: vi.fn()
}));

import './middleware';

describe('polls middleware', () => {
    it('registers listeners on direct conference replacement (A -> B) without duplicating on A -> B -> A', () => {
        const { listener } = registeredListeners[registeredListeners.length - 1];
        const dispatch = vi.fn();
        const getState = vi.fn();

        const confA = { on: vi.fn() };
        const confB = { on: vi.fn() };

        listener(confA, {
            dispatch,
            getState
        }, undefined);
        expect(confA.on).toHaveBeenCalledTimes(3);

        listener(confB, {
            dispatch,
            getState
        }, confA);
        expect(confB.on).toHaveBeenCalledTimes(3);

        listener(confA, {
            dispatch,
            getState
        }, confB);
        expect(confA.on).toHaveBeenCalledTimes(3);
    });

    it('ignores stale events from a previous conference', () => {
        const { listener } = registeredListeners[registeredListeners.length - 1];
        const dispatch = vi.fn();
        const confA = { on: vi.fn() };
        const confB = { on: vi.fn() };
        let currentConference: any = confA;
        const getState = () => ({
            'features/base/conference': {
                conference: currentConference
            }
        });

        listener(confA, {
            dispatch,
            getState
        }, undefined);

        const pollClosedHandler = confA.on.mock.calls.find(([ evt ]) => evt === 'conference.pollClosed')?.[1];

        dispatch.mockClear();
        pollClosedHandler({ pollId: 'poll-1' });
        expect(dispatch).toHaveBeenCalledTimes(1);

        currentConference = confB;
        pollClosedHandler({ pollId: 'poll-1' });
        expect(dispatch).toHaveBeenCalledTimes(1);
    });
});
