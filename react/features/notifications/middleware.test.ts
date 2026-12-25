// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

type Action = {
    [key: string]: unknown;
    type: string;
};

type ParticipantsState = import('../base/participants/reducer').IParticipantsState;

type TestState = {
    'features/base/conference': {
        conference?: object;
    };
    'features/base/config': {
        defaultLocalDisplayName?: string;
        defaultRemoteDisplayName?: string;
    };
    'features/base/participants': ParticipantsState;
};

type TestStore = {
    dispatch: (action: Action) => unknown;
    getState: () => TestState;
};

type NotificationsMiddleware
    = (store: TestStore) => (next: (action: Action) => unknown) => (action: Action) => unknown;

type ParticipantsReducer = (state: ParticipantsState | undefined, action: Action) => ParticipantsState;

const mocks = vi.hoisted(() => {
    return {
        getCurrentConference: vi.fn(),
        joinLeaveNotificationsDisabled: vi.fn(() => false),
        participantsReducer: undefined as ParticipantsReducer | undefined,
        registeredMiddleware: undefined as NotificationsMiddleware | undefined,
        showParticipantJoinedNotification: vi.fn((displayName: string) => ({
            displayName,
            type: 'MOCK_SHOW_PARTICIPANT_JOINED_NOTIFICATION'
        })),
        showParticipantLeftNotification: vi.fn((displayName: string) => ({
            displayName,
            type: 'MOCK_SHOW_PARTICIPANT_LEFT_NOTIFICATION'
        }))
    };
});

vi.mock('../analytics/functions', () => ({}));
vi.mock('../base/conference/functions', () => ({
    getCurrentConference: mocks.getCurrentConference
}));
vi.mock('../base/i18n/i18next', () => ({
    default: {
        t: (key: string) => key
    }
}));
vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiRecordingConstants: {
        status: {
            OFF: 'off',
            ON: 'on',
            PENDING: 'pending'
        }
    }
}));
vi.mock('../base/redux/MiddlewareRegistry', () => ({
    default: {
        register: (middleware: NotificationsMiddleware) => {
            mocks.registeredMiddleware = middleware;
        }
    }
}));
vi.mock('../base/redux/ReducerRegistry', () => ({
    default: {
        register: (name: string, reducer: ParticipantsReducer) => {
            if (name === 'features/base/participants') {
                mocks.participantsReducer = reducer;
            }
        }
    }
}));
vi.mock('../base/redux/StateListenerRegistry', () => ({
    default: {
        register: vi.fn()
    }
}));
vi.mock('./actions', () => ({
    clearNotifications: vi.fn(),
    hideNotification: vi.fn(),
    showNotification: vi.fn(),
    showParticipantJoinedNotification: mocks.showParticipantJoinedNotification,
    showParticipantLeftNotification: mocks.showParticipantLeftNotification
}));
vi.mock('./functions', () => ({
    areThereNotifications: vi.fn(() => false),
    joinLeaveNotificationsDisabled: mocks.joinLeaveNotificationsDisabled
}));

import { PARTICIPANT_JOINED, PARTICIPANT_LEFT } from '../base/participants/actionTypes';
import '../base/participants/reducer';
import './middleware';

/**
 * Creates a minimal Redux store wired with the real {@code features/base/participants}
 * reducer and {@code notifications} middleware.
 *
 * @returns {Object} Store helpers.
 */
function createStore() {
    if (!mocks.participantsReducer || !mocks.registeredMiddleware) {
        throw new Error('Participants reducer or notifications middleware was not registered');
    }

    const reducer = mocks.participantsReducer;
    const middleware = mocks.registeredMiddleware;
    let participantsState = reducer(undefined, { type: '@@INIT' });

    const getState = (): TestState => ({
        'features/base/conference': {
            conference: {}
        },
        'features/base/config': {
            defaultLocalDisplayName: 'me',
            defaultRemoteDisplayName: 'Fellow Jitster'
        },
        'features/base/participants': participantsState
    });

    const next = (action: Action) => {
        participantsState = reducer(participantsState, action);

        return action;
    };

    const dispatch = (action: Action): unknown => middleware({
        dispatch,
        getState
    })(next)(action);

    return { dispatch, getState };
}

describe('notifications middleware PARTICIPANT_JOINED', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.joinLeaveNotificationsDisabled.mockReturnValue(false);
    });

    it('shows the joined participant display name when a named remote participant joins', () => {
        const { dispatch } = createStore();

        dispatch({
            participant: {
                id: 'remote-1',
                local: false,
                name: 'Alice'
            },
            type: PARTICIPANT_JOINED
        });

        expect(mocks.showParticipantJoinedNotification).toHaveBeenCalledTimes(1);
        expect(mocks.showParticipantJoinedNotification).toHaveBeenCalledWith('Alice');
    });

    it('falls back to defaultRemoteDisplayName when the joined participant has no name', () => {
        const { dispatch } = createStore();

        dispatch({
            participant: {
                id: 'remote-2',
                local: false
            },
            type: PARTICIPANT_JOINED
        });

        expect(mocks.showParticipantJoinedNotification).toHaveBeenCalledTimes(1);
        expect(mocks.showParticipantJoinedNotification).toHaveBeenCalledWith('Fellow Jitster');
    });

    it('does not show a notification for local or replacing participants', () => {
        const { dispatch } = createStore();

        dispatch({
            participant: {
                id: 'local-1',
                local: true,
                name: 'Local User'
            },
            type: PARTICIPANT_JOINED
        });
        dispatch({
            participant: {
                id: 'remote-3',
                isReplacing: true,
                local: false,
                name: 'Bob'
            },
            type: PARTICIPANT_JOINED
        });

        expect(mocks.showParticipantJoinedNotification).not.toHaveBeenCalled();
    });
});

describe('notifications middleware PARTICIPANT_LEFT', () => {
    const conference = {};
    let dispatch: TestStore['dispatch'];

    beforeEach(() => {
        vi.clearAllMocks();
        mocks.joinLeaveNotificationsDisabled.mockReturnValue(false);
        mocks.getCurrentConference.mockReturnValue(conference);

        dispatch = createStore().dispatch;
        dispatch({
            participant: {
                conference,
                id: 'remote-1',
                local: false,
                name: 'Alice'
            },
            type: PARTICIPANT_JOINED
        });
    });

    const removeAlice = () => dispatch({
        participant: {
            conference,
            id: 'remote-1'
        },
        type: PARTICIPANT_LEFT
    });

    it('shows a notification when a remote participant leaves the current conference', () => {
        removeAlice();

        expect(mocks.showParticipantLeftNotification).toHaveBeenCalledTimes(1);
        expect(mocks.showParticipantLeftNotification).toHaveBeenCalledWith('Alice');
    });

    it.each([
        [ 'left the conference', undefined ],
        [ 'moved to another conference', {} ]
    ])('does not show a notification when the local participant %s', (_description, currentConference) => {
        mocks.getCurrentConference.mockReturnValue(currentConference);
        removeAlice();

        expect(mocks.showParticipantLeftNotification).not.toHaveBeenCalled();
    });
});
