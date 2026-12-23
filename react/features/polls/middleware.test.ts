// @vitest-environment jsdom
import { AnyAction, Middleware } from 'redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import { ChatTabs, INCOMING_MSG_SOUND_ID } from '../chat/constants';
import { NOTIFICATION_TIMEOUT_TYPE, NOTIFICATION_TYPE } from '../notifications/constants';

import { CLEAR_POLLS, RECEIVE_ANSWER, RECEIVE_POLL, RECEIVE_POLL_CLOSED } from './actionTypes';
import { IPoll } from './types';

const {
    getParticipantByIdMock,
    getParticipantDisplayNameMock,
    playSoundMock,
    registeredListeners,
    showNotificationMock
} = vi.hoisted(() => ({
    getParticipantByIdMock: vi.fn(),
    getParticipantDisplayNameMock: vi.fn(),
    playSoundMock: vi.fn((soundId: string) => ({
        soundId,
        type: 'MOCK_PLAY_SOUND'
    })),
    registeredListeners: [] as Array<{
        listener: (conference: any, store: { dispatch: any; getState: any; }, previousConference: any) => void;
        selector: (state: any) => any;
    }>,
    showNotificationMock: vi.fn((props: Object, timeout: string) => ({
        props,
        timeout,
        type: 'MOCK_SHOW_NOTIFICATION'
    }))
}));

vi.mock('../base/i18n/i18next', () => ({
    default: { t: (k: string) => k }
}));
vi.mock('../base/i18n/languageDetector.web', () => ({ default: {} }));
vi.mock('../../../modules/UI/videolayout/LargeVideoManager', () => ({}));
vi.mock('../../../modules/UI/videolayout/VideoContainer', () => ({}));

vi.mock('../base/redux/StateListenerRegistry', () => ({
    default: {
        register: (
                selector: (state: any) => any,
                listener: (conference: any, store: { dispatch: any; getState: any; }, previousConference: any) => void
        ) => {
            registeredListeners.push({
                listener,
                selector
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
        POLL_ANSWER_RECEIVED: 'conference.pollAnswerReceived',
        POLL_CLOSED: 'conference.pollClosed',
        POLL_RECEIVED: 'conference.pollReceived'
    },
    JitsiRecordingConstants: {
        status: {
            OFF: 'off',
            ON: 'on',
            PENDING: 'pending'
        }
    },
    JitsiTrackErrors: {}
}));

vi.mock('../base/conference/functions', () => ({
    getCurrentConference: (state: any) => state['features/base/conference']?.conference
}));

vi.mock('../base/participants/functions', () => ({
    getParticipantById: getParticipantByIdMock,
    getParticipantDisplayName: getParticipantDisplayNameMock
}));

vi.mock('../base/sounds/actions', () => ({
    playSound: playSoundMock
}));

vi.mock('../notifications/actions', () => ({
    showErrorNotification: vi.fn(),
    showNotification: showNotificationMock
}));

import './middleware';

interface IMockConference {
    getPolls: () => { isSupported: () => boolean; };
    on: ReturnType<typeof vi.fn>;
}

interface IStateOverrides {
    conference?: unknown;
    disablePolls?: boolean;
    focusedTab?: ChatTabs;
    isChatOpen?: boolean;
    isPollFormOpen?: boolean;
}

/**
 * Creates a fresh mock conference object with polls support enabled by default.
 *
 * @param {boolean} pollsSupported - Whether polls are supported on the conference.
 * @returns {IMockConference}
 */
function createMockConference(pollsSupported = true): IMockConference {
    return {
        getPolls: () => ({
            isSupported: () => pollsSupported
        }),
        on: vi.fn()
    };
}

/**
 * Creates a minimal Redux state object for polls middleware tests.
 *
 * @param {IStateOverrides} overrides - Optional state overrides.
 * @returns {Object}
 */
function createState(overrides: IStateOverrides = {}) {
    const {
        conference = createMockConference(),
        disablePolls = false,
        focusedTab = ChatTabs.CHAT,
        isChatOpen = false,
        isPollFormOpen = false
    } = overrides;

    return {
        'features/base/conference': {
            conference
        },
        'features/base/config': {
            disablePolls
        },
        'features/chat': {
            focusedTab,
            isOpen: isChatOpen
        },
        'features/polls': {
            isPollFormOpen
        }
    };
}

/**
 * Returns the registered conference event handler for the specified event name.
 *
 * @param {IMockConference} conference - The mock conference instance.
 * @param {string} eventName - The JitsiConferenceEvents event name.
 * @returns {Function}
 */
function getConferenceHandler(conference: IMockConference, eventName: string): (...args: any[]) => void {
    const call = conference.on.mock.calls.find(([ evt ]) => evt === eventName);

    if (!call) {
        throw new Error(`Expected handler to be registered for ${eventName}`);
    }

    return call[1];
}

/**
 * Returns the conference state listener registered by the polls middleware.
 *
 * @returns {Object}
 */
function getConferenceStateListener() {
    const entry = registeredListeners[registeredListeners.length - 1];

    if (!entry) {
        throw new Error('Expected StateListenerRegistry.register to have been called');
    }

    return entry;
}

/**
 * Returns the Redux middleware registered by the polls middleware module.
 *
 * @returns {Middleware}
 */
function getPollsMiddleware(): Middleware {
    const elements = MiddlewareRegistry._elements;
    const middleware = elements[elements.length - 1];

    if (!middleware) {
        throw new Error('Expected MiddlewareRegistry.register to have been called');
    }

    return middleware;
}

/**
 * Registers conference event handlers on a fresh conference via the state listener.
 *
 * @param {IStateOverrides} stateOverrides - Optional state overrides.
 * @returns {Object}
 */
function setupConferenceHandlers(stateOverrides: IStateOverrides = {}) {
    const { listener } = getConferenceStateListener();
    const conference = (stateOverrides.conference as IMockConference | undefined) ?? createMockConference();
    const dispatch = vi.fn();
    let currentState = createState({
        ...stateOverrides,
        conference
    });
    const getState = vi.fn(() => currentState);

    listener(conference, {
        dispatch,
        getState
    }, undefined);
    dispatch.mockClear();

    return {
        conference,
        dispatch,
        getState,
        setState: (nextOverrides: IStateOverrides) => {
            currentState = createState({
                ...stateOverrides,
                ...nextOverrides
            });
        }
    };
}

describe('polls middleware', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('conference lifecycle handling', () => {
        it('registers listeners on direct conference replacement (A -> B) without duplicating on A -> B -> A', () => {
            const { listener } = getConferenceStateListener();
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
            const { listener } = getConferenceStateListener();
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
            pollClosedHandler?.({ pollId: 'poll-1' });
            expect(dispatch).toHaveBeenCalledTimes(1);

            currentConference = confB;
            pollClosedHandler?.({ pollId: 'poll-1' });
            expect(dispatch).toHaveBeenCalledTimes(1);
        });

        it('selects the current conference from Redux state', () => {
            const { selector } = getConferenceStateListener();
            const conference = createMockConference();
            const state = createState({ conference });

            expect(selector(state)).toBe(conference);
        });

        it('clears poll state when the current conference changes or when leaving', () => {
            const { listener } = getConferenceStateListener();
            const dispatch = vi.fn();
            const getState = vi.fn();
            const confA = createMockConference();
            const confB = createMockConference();

            listener(confA, {
                dispatch,
                getState
            }, undefined);
            expect(dispatch).toHaveBeenCalledWith({ type: CLEAR_POLLS });

            dispatch.mockClear();
            listener(confB, {
                dispatch,
                getState
            }, confA);
            expect(dispatch).toHaveBeenCalledWith({ type: CLEAR_POLLS });

            dispatch.mockClear();
            listener(undefined, {
                dispatch,
                getState
            }, confB);
            expect(dispatch).toHaveBeenCalledTimes(1);
            expect(dispatch).toHaveBeenCalledWith({ type: CLEAR_POLLS });
        });

        it('does not clear poll state when the conference remains unchanged', () => {
            const { listener } = getConferenceStateListener();
            const dispatch = vi.fn();
            const getState = vi.fn();
            const confA = createMockConference();

            listener(confA, {
                dispatch,
                getState
            }, confA);

            expect(dispatch).not.toHaveBeenCalled();
            expect(confA.on).not.toHaveBeenCalled();
        });

        it('ignores stale POLL_RECEIVED callbacks from a previous conference', () => {
            const { conference, dispatch, setState } = setupConferenceHandlers();
            const pollReceivedHandler = getConferenceHandler(conference, 'conference.pollReceived');

            setState({ conference: createMockConference() });

            pollReceivedHandler({
                answers: [ { name: 'Yes' } ],
                history: false,
                pollId: 'poll-stale',
                question: 'Stale?',
                senderId: 'user-1'
            });

            expect(dispatch).not.toHaveBeenCalled();
            expect(showNotificationMock).not.toHaveBeenCalled();
        });

        it('ignores stale POLL_ANSWER_RECEIVED callbacks from a previous conference', () => {
            const { conference, dispatch, setState } = setupConferenceHandlers();
            const pollAnswerHandler = getConferenceHandler(conference, 'conference.pollAnswerReceived');

            setState({ conference: createMockConference() });

            pollAnswerHandler({
                answers: [ true ],
                pollId: 'poll-stale',
                senderId: 'user-1',
                senderName: 'Alice'
            });

            expect(dispatch).not.toHaveBeenCalled();
        });
    });

    describe('POLL_RECEIVED handling', () => {
        it('dispatches receivePoll with initialized fields and shows notification for a new poll', () => {
            const { conference, dispatch } = setupConferenceHandlers();
            const pollReceivedHandler = getConferenceHandler(conference, 'conference.pollReceived');

            pollReceivedHandler({
                answers: [
                    { name: 'Yes' },
                    { name: 'No' }
                ],
                closed: false,
                history: false,
                pollId: 'poll-1',
                question: 'Should we proceed?',
                senderId: 'user-1',
                singleAnswer: true
            });

            expect(dispatch).toHaveBeenNthCalledWith(1, {
                notify: true,
                poll: {
                    answers: [
                        { name: 'Yes', voters: undefined },
                        { name: 'No', voters: undefined }
                    ],
                    changingVote: false,
                    closed: false,
                    editing: false,
                    lastVote: null,
                    pollId: 'poll-1',
                    question: 'Should we proceed?',
                    saved: false,
                    senderId: 'user-1',
                    showResults: false,
                    singleAnswer: true
                },
                type: RECEIVE_POLL,
                unread: true
            });

            expect(showNotificationMock).toHaveBeenCalledWith({
                appearance: NOTIFICATION_TYPE.NORMAL,
                descriptionKey: 'polls.notification.description',
                titleKey: 'polls.notification.title'
            }, NOTIFICATION_TIMEOUT_TYPE.MEDIUM);
            expect(dispatch).toHaveBeenNthCalledWith(2, {
                props: {
                    appearance: NOTIFICATION_TYPE.NORMAL,
                    descriptionKey: 'polls.notification.description',
                    titleKey: 'polls.notification.title'
                },
                timeout: NOTIFICATION_TIMEOUT_TYPE.MEDIUM,
                type: 'MOCK_SHOW_NOTIFICATION'
            });
        });

        it('sets notify to false and skips notification for historical polls', () => {
            const { conference, dispatch } = setupConferenceHandlers();
            const pollReceivedHandler = getConferenceHandler(conference, 'conference.pollReceived');

            pollReceivedHandler({
                answers: [ { name: 'Option A' } ],
                history: true,
                pollId: 'poll-history',
                question: 'Old poll?',
                senderId: 'user-2'
            });

            expect(dispatch).toHaveBeenCalledTimes(1);
            expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
                notify: false,
                type: RECEIVE_POLL
            }));
            expect(showNotificationMock).not.toHaveBeenCalled();
        });

        it('ignores incoming polls when polls are disabled in config', () => {
            const { conference, dispatch } = setupConferenceHandlers({ disablePolls: true });
            const pollReceivedHandler = getConferenceHandler(conference, 'conference.pollReceived');

            pollReceivedHandler({
                answers: [ { name: 'Yes' } ],
                pollId: 'poll-disabled',
                question: 'Ignored?',
                senderId: 'user-1'
            });

            expect(dispatch).not.toHaveBeenCalled();
            expect(showNotificationMock).not.toHaveBeenCalled();
        });

        it('ignores incoming polls when conference polls are not supported', () => {
            const conference = createMockConference(false);
            const { dispatch } = setupConferenceHandlers({ conference });
            const pollReceivedHandler = getConferenceHandler(conference, 'conference.pollReceived');

            pollReceivedHandler({
                answers: [ { name: 'Yes' } ],
                pollId: 'poll-unsupported',
                question: 'Ignored?',
                senderId: 'user-1'
            });

            expect(dispatch).not.toHaveBeenCalled();
            expect(showNotificationMock).not.toHaveBeenCalled();
        });

        it.each([
            { closedInput: true, expectedClosed: true, expectedSingleAnswer: true, singleAnswerInput: true },
            { closedInput: false, expectedClosed: false, expectedSingleAnswer: false, singleAnswerInput: false },
            { closedInput: 'true', expectedClosed: false, expectedSingleAnswer: false, singleAnswerInput: 1 },
            { closedInput: undefined, expectedClosed: false, expectedSingleAnswer: false, singleAnswerInput: null }
        ])('strictly converts closed ($closedInput) and singleAnswer ($singleAnswerInput) to booleans', ({
            closedInput,
            expectedClosed,
            expectedSingleAnswer,
            singleAnswerInput
        }) => {
            const { conference, dispatch } = setupConferenceHandlers();
            const pollReceivedHandler = getConferenceHandler(conference, 'conference.pollReceived');

            pollReceivedHandler({
                answers: [],
                closed: closedInput,
                pollId: 'poll-bool',
                question: 'Boolean check?',
                senderId: 'user-1',
                singleAnswer: singleAnswerInput
            });

            expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
                poll: expect.objectContaining({
                    closed: expectedClosed,
                    singleAnswer: expectedSingleAnswer
                }),
                type: RECEIVE_POLL
            }));
        });
    });

    describe('unread count of received polls', () => {
        /**
         * Feeds a new poll to the POLL_RECEIVED handler with the chat panel in the given state.
         *
         * @param {IStateOverrides} stateOverrides - The chat panel state.
         * @param {Object} data - Overrides for the received poll data.
         * @returns {Function} The dispatch mock.
         */
        function receiveNewPoll(stateOverrides: IStateOverrides, data: Record<string, unknown> = {}) {
            const { conference, dispatch } = setupConferenceHandlers(stateOverrides);

            getConferenceHandler(conference, 'conference.pollReceived')({
                answers: [ { name: 'Yes' }, { name: 'No' } ],
                pollId: 'poll-1',
                question: 'Lunch?',
                senderId: 'remote',
                ...data
            });

            return dispatch;
        }

        it('does not count a poll as unread when it arrives with the Polls pane on screen', () => {
            const dispatch = receiveNewPoll({ focusedTab: ChatTabs.POLLS, isChatOpen: true });

            expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
                notify: true,
                type: RECEIVE_POLL,
                unread: false
            }));
        });

        it('counts a poll as unread when the form hides the list on the Polls tab', () => {
            const dispatch = receiveNewPoll({ focusedTab: ChatTabs.POLLS, isChatOpen: true, isPollFormOpen: true });

            expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: RECEIVE_POLL, unread: true }));
        });

        it('counts a poll as unread when it arrives on another tab or with the panel closed', () => {
            expect(receiveNewPoll({ focusedTab: ChatTabs.CHAT, isChatOpen: true })).toHaveBeenCalledWith(
                expect.objectContaining({ type: RECEIVE_POLL, unread: true }));
            expect(receiveNewPoll({ focusedTab: ChatTabs.POLLS, isChatOpen: false })).toHaveBeenCalledWith(
                expect.objectContaining({ type: RECEIVE_POLL, unread: true }));
        });

        it('keeps counting history polls as unread when the Polls pane is not on screen', () => {
            const dispatch = receiveNewPoll({ focusedTab: ChatTabs.CHAT, isChatOpen: true }, { history: true });

            expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
                notify: false,
                type: RECEIVE_POLL,
                unread: true
            }));
        });
    });

    describe('incoming poll answer sanitization', () => {
        it('preserves valid answers with voter arrays and strips unexpected properties', () => {
            const { conference, dispatch } = setupConferenceHandlers();
            const pollReceivedHandler = getConferenceHandler(conference, 'conference.pollReceived');
            const voters = [ { id: 'v1', name: 'Voter 1' } ];

            pollReceivedHandler({
                answers: [
                    { extra: 'ignored', name: 'Yes', voters },
                    { id: 42, name: 'No', voters: [] }
                ],
                history: true,
                pollId: 'poll-sanitize',
                question: 'Sanitize?',
                senderId: 'user-1'
            });

            const action = dispatch.mock.calls[0][0];

            expect(action.poll.answers).toEqual([
                { name: 'Yes', voters },
                { name: 'No', voters: [] }
            ]);
            expect(action.poll.answers[0]).not.toHaveProperty('extra');
            expect(action.poll.answers[1]).not.toHaveProperty('id');
        });

        it.each([
            null,
            undefined,
            'not-an-array',
            { 0: { name: 'A' } },
            123
        ])('normalizes non-array answers (%s) to an empty array', rawAnswers => {
            const { conference, dispatch } = setupConferenceHandlers();
            const pollReceivedHandler = getConferenceHandler(conference, 'conference.pollReceived');

            pollReceivedHandler({
                answers: rawAnswers,
                history: true,
                pollId: 'poll-non-array',
                question: 'Non-array?',
                senderId: 'user-1'
            });

            expect(dispatch.mock.calls[0][0].poll.answers).toEqual([]);
        });

        it('coerces numeric names to strings, defaults missing/null names to empty strings, and replaces invalid voters with undefined', () => {
            const { conference, dispatch } = setupConferenceHandlers();
            const pollReceivedHandler = getConferenceHandler(conference, 'conference.pollReceived');

            pollReceivedHandler({
                answers: [
                    { name: 0, voters: 'invalid' },
                    { name: 42, voters: { v1: 'Alice' } },
                    { name: null, voters: 123 },
                    { voters: null }
                ],
                history: true,
                pollId: 'poll-coerce',
                question: 'Coerce?',
                senderId: 'user-1'
            });

            expect(dispatch.mock.calls[0][0].poll.answers).toEqual([
                { name: '0', voters: undefined },
                { name: '42', voters: undefined },
                { name: '', voters: undefined },
                { name: '', voters: undefined }
            ]);
        });

        it('accepts exactly 32 answers and truncates arrays longer than 32 answers', () => {
            const { conference, dispatch } = setupConferenceHandlers();
            const pollReceivedHandler = getConferenceHandler(conference, 'conference.pollReceived');

            const thirtyTwoAnswers = Array.from({ length: 32 }, (_, index) => ({
                name: `Option ${index + 1}`
            }));

            pollReceivedHandler({
                answers: thirtyTwoAnswers,
                history: true,
                pollId: 'poll-32',
                question: '32 options?',
                senderId: 'user-1'
            });

            expect(dispatch.mock.calls[0][0].poll.answers).toHaveLength(32);
            expect(dispatch.mock.calls[0][0].poll.answers[31]).toEqual({
                name: 'Option 32',
                voters: undefined
            });

            dispatch.mockClear();

            const thirtyFiveAnswers = Array.from({ length: 35 }, (_, index) => ({
                name: `Option ${index + 1}`
            }));

            pollReceivedHandler({
                answers: thirtyFiveAnswers,
                history: true,
                pollId: 'poll-35',
                question: '35 options?',
                senderId: 'user-1'
            });

            expect(dispatch.mock.calls[0][0].poll.answers).toHaveLength(32);
            expect(dispatch.mock.calls[0][0].poll.answers[31]).toEqual({
                name: 'Option 32',
                voters: undefined
            });
        });
    });

    describe('POLL_ANSWER_RECEIVED handling', () => {
        it('dispatches receiveAnswer with normalized boolean answers and existing participant display name', () => {
            getParticipantByIdMock.mockReturnValue({ id: 'user-1', name: 'Alice' });
            getParticipantDisplayNameMock.mockReturnValue('Alice Display');

            const { conference, dispatch } = setupConferenceHandlers();
            const pollAnswerHandler = getConferenceHandler(conference, 'conference.pollAnswerReceived');

            pollAnswerHandler({
                answers: [ true, false, 1, 0, 'yes', '', null ],
                pollId: 'poll-1',
                senderId: 'user-1',
                senderName: 'Fallback Alice'
            });

            expect(dispatch).toHaveBeenCalledTimes(1);
            expect(dispatch).toHaveBeenCalledWith({
                answer: {
                    answers: [ true, false, true, false, true, false, false ],
                    pollId: 'poll-1',
                    senderId: 'user-1',
                    voterName: 'Alice Display'
                },
                type: RECEIVE_ANSWER
            });
        });

        it('falls back to incoming senderName when participant is not found', () => {
            getParticipantByIdMock.mockReturnValue(undefined);

            const { conference, dispatch } = setupConferenceHandlers();
            const pollAnswerHandler = getConferenceHandler(conference, 'conference.pollAnswerReceived');

            pollAnswerHandler({
                answers: [ true, false ],
                pollId: 'poll-1',
                senderId: 'unknown-user',
                senderName: 'Guest Voter'
            });

            expect(getParticipantDisplayNameMock).not.toHaveBeenCalled();
            expect(dispatch).toHaveBeenCalledWith({
                answer: {
                    answers: [ true, false ],
                    pollId: 'poll-1',
                    senderId: 'unknown-user',
                    voterName: 'Guest Voter'
                },
                type: RECEIVE_ANSWER
            });
        });

        it('normalizes non-array answers to an empty array and truncates answers beyond 32', () => {
            getParticipantByIdMock.mockReturnValue(undefined);

            const { conference, dispatch } = setupConferenceHandlers();
            const pollAnswerHandler = getConferenceHandler(conference, 'conference.pollAnswerReceived');

            pollAnswerHandler({
                answers: null,
                pollId: 'poll-1',
                senderId: 'user-1',
                senderName: 'Bob'
            });

            expect(dispatch).toHaveBeenCalledWith({
                answer: {
                    answers: [],
                    pollId: 'poll-1',
                    senderId: 'user-1',
                    voterName: 'Bob'
                },
                type: RECEIVE_ANSWER
            });

            dispatch.mockClear();

            const fortyVotes = Array.from({ length: 40 }, (_, index) => index % 2 === 0);

            pollAnswerHandler({
                answers: fortyVotes,
                pollId: 'poll-1',
                senderId: 'user-1',
                senderName: 'Bob'
            });

            expect(dispatch.mock.calls[0][0].answer.answers).toHaveLength(32);
            expect(dispatch.mock.calls[0][0].answer.answers).toEqual(fortyVotes.slice(0, 32));
        });

        it('ignores incoming votes when polls are disabled', () => {
            const { conference, dispatch } = setupConferenceHandlers({ disablePolls: true });
            const pollAnswerHandler = getConferenceHandler(conference, 'conference.pollAnswerReceived');

            pollAnswerHandler({
                answers: [ true ],
                pollId: 'poll-1',
                senderId: 'user-1',
                senderName: 'Bob'
            });

            expect(dispatch).not.toHaveBeenCalled();
        });
    });

    describe('POLL_CLOSED handling', () => {
        it('dispatches receivePollClosed with pollId and undefined when answers are missing or not an array', () => {
            const { conference, dispatch } = setupConferenceHandlers();
            const pollClosedHandler = getConferenceHandler(conference, 'conference.pollClosed');

            pollClosedHandler({ pollId: 'poll-1' });
            expect(dispatch).toHaveBeenCalledWith({
                answers: undefined,
                pollId: 'poll-1',
                type: RECEIVE_POLL_CLOSED
            });

            dispatch.mockClear();

            pollClosedHandler({ answers: 'invalid', pollId: 'poll-2' });
            expect(dispatch).toHaveBeenCalledWith({
                answers: undefined,
                pollId: 'poll-2',
                type: RECEIVE_POLL_CLOSED
            });
        });

        it('normalizes and truncates answers when present in a poll-close event', () => {
            const { conference, dispatch } = setupConferenceHandlers();
            const pollClosedHandler = getConferenceHandler(conference, 'conference.pollClosed');
            const voters = [ { id: 'v1', name: 'Alice' } ];
            const rawAnswers = Array.from({ length: 35 }, (_, index) => ({
                extra: true,
                name: index === 0 ? 100 : `Choice ${index + 1}`,
                voters: index === 0 ? voters : 'invalid'
            }));

            pollClosedHandler({
                answers: rawAnswers,
                pollId: 'poll-closed-1'
            });

            expect(dispatch).toHaveBeenCalledTimes(1);
            const action = dispatch.mock.calls[0][0];

            expect(action.type).toBe(RECEIVE_POLL_CLOSED);
            expect(action.pollId).toBe('poll-closed-1');
            expect(action.answers).toHaveLength(32);
            expect(action.answers[0]).toEqual({
                name: '100',
                voters
            });
            expect(action.answers[0]).not.toHaveProperty('extra');
            expect(action.answers[1]).toEqual({
                name: 'Choice 2',
                voters: undefined
            });
        });

        it.each([
            undefined,
            null,
            123,
            { id: 'poll-1' }
        ])('does not dispatch receivePollClosed when pollId is invalid (%s)', invalidPollId => {
            const { conference, dispatch } = setupConferenceHandlers();
            const pollClosedHandler = getConferenceHandler(conference, 'conference.pollClosed');

            pollClosedHandler({
                answers: [ { name: 'Yes' } ],
                pollId: invalidPollId
            });

            expect(dispatch).not.toHaveBeenCalled();
        });
    });

    describe('Redux middleware notification and sound behavior', () => {
        const samplePoll: IPoll = {
            answers: [ { name: 'Yes' } ],
            pollId: 'poll-1',
            question: 'Question?',
            senderId: 'user-1'
        };

        it.each([
            {
                description: 'chat is closed and notify is true',
                disablePolls: false,
                focusedTab: ChatTabs.CHAT,
                isChatOpen: false,
                notify: true,
                shouldPlaySound: true
            },
            {
                description: 'chat is open, polls tab is not focused, and notify is true',
                disablePolls: false,
                focusedTab: ChatTabs.CHAT,
                isChatOpen: true,
                notify: true,
                shouldPlaySound: true
            },
            {
                description: 'chat is open and polls tab is focused',
                disablePolls: false,
                focusedTab: ChatTabs.POLLS,
                isChatOpen: true,
                notify: true,
                shouldPlaySound: false
            },
            {
                description: 'notify is false',
                disablePolls: false,
                focusedTab: ChatTabs.CHAT,
                isChatOpen: false,
                notify: false,
                shouldPlaySound: false
            },
            {
                description: 'polls are disabled',
                disablePolls: true,
                focusedTab: ChatTabs.CHAT,
                isChatOpen: false,
                notify: true,
                shouldPlaySound: false
            }
        ])('handles RECEIVE_POLL when $description', ({
            disablePolls,
            focusedTab,
            isChatOpen,
            notify,
            shouldPlaySound
        }) => {
            const middleware = getPollsMiddleware();
            const dispatch = vi.fn();
            const state = createState({
                disablePolls,
                focusedTab,
                isChatOpen
            });
            const getState = vi.fn(() => state);
            const expectedReturnValue = { forwarded: true };
            const next = vi.fn().mockReturnValue(expectedReturnValue);
            const action: AnyAction = {
                notify,
                poll: samplePoll,
                type: RECEIVE_POLL
            };

            const result = middleware({
                dispatch,
                getState
            })(next)(action);

            expect(next).toHaveBeenCalledTimes(1);
            expect(next).toHaveBeenCalledWith(action);
            expect(result).toBe(expectedReturnValue);

            if (shouldPlaySound) {
                expect(playSoundMock).toHaveBeenCalledTimes(1);
                expect(playSoundMock).toHaveBeenCalledWith(INCOMING_MSG_SOUND_ID);
                expect(dispatch).toHaveBeenCalledTimes(1);
                expect(dispatch).toHaveBeenCalledWith({
                    soundId: INCOMING_MSG_SOUND_ID,
                    type: 'MOCK_PLAY_SOUND'
                });
            } else {
                expect(playSoundMock).not.toHaveBeenCalled();
                expect(dispatch).not.toHaveBeenCalled();
            }
        });

        it('passes unrelated actions through without poll-specific side effects', () => {
            const middleware = getPollsMiddleware();
            const dispatch = vi.fn();
            const getState = vi.fn(() => createState());
            const expectedReturnValue = 'next-result';
            const next = vi.fn().mockReturnValue(expectedReturnValue);
            const action: AnyAction = {
                payload: 'value',
                type: 'UNRELATED_ACTION'
            };

            const result = middleware({
                dispatch,
                getState
            })(next)(action);

            expect(next).toHaveBeenCalledTimes(1);
            expect(next).toHaveBeenCalledWith(action);
            expect(result).toBe(expectedReturnValue);
            expect(playSoundMock).not.toHaveBeenCalled();
            expect(dispatch).not.toHaveBeenCalled();
        });
    });
});
