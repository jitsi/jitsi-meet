// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

import { CONFERENCE_FAILED } from './actionTypes';

const {
    conferenceLeaveMock,
    connectMock,
    disconnectMock,
    loggerErrorMock,
    restoreConferenceOptionsMock,
    stateHolder
} = vi.hoisted(() => ({
    conferenceLeaveMock: vi.fn(),
    connectMock: vi.fn(),
    disconnectMock: vi.fn(),
    loggerErrorMock: vi.fn(),
    restoreConferenceOptionsMock: vi.fn(),
    stateHolder: {
        middleware: undefined as unknown as (
            store: { dispatch: (action: unknown) => unknown; getState: () => unknown; }
        ) => (next: (action: unknown) => unknown) => (action: unknown) => unknown
    }
}));

vi.mock('../../../../modules/UI/videolayout/LargeVideoManager', () => ({}));
vi.mock('../../../../modules/UI/videolayout/VideoContainer', () => ({}));

vi.mock('../environment/environment', () => ({}));

vi.mock('../i18n/languageDetector.web', () => ({
    default: {}
}));

vi.mock('../i18n/i18next', () => ({
    default: {
        t: (key: string) => key
    }
}));

vi.mock('../redux/MiddlewareRegistry', () => ({
    default: {
        register: (mw: typeof stateHolder.middleware) => {
            stateHolder.middleware = mw;

            return mw;
        }
    }
}));

vi.mock('../lib-jitsi-meet/_', () => ({
    default: {
        errors: {
            conference: {},
            connection: {}
        },
        events: {
            track: {}
        }
    }
}));

vi.mock('../lib-jitsi-meet', () => ({
    JitsiConferenceErrors: {
        CONFERENCE_MAX_USERS: 'conference.max_users',
        CONFERENCE_TIME_LIMIT: 'conference.time_limit'
    },
    JitsiConferenceEvents: {},
    JitsiConnectionErrors: {},
    JitsiRecordingConstants: {
        status: {
            OFF: 'off',
            ON: 'on',
            PENDING: 'pending'
        }
    },
    JitsiTrackErrors: {}
}));

vi.mock('../connection/actions', () => ({
    connect: () => connectMock,
    disconnect: (preferVisitor?: boolean) => () => disconnectMock(preferVisitor),
    setPreferVisitor: (preferVisitor: boolean) => ({
        preferVisitor,
        type: 'SET_PREFER_VISITOR'
    })
}));

vi.mock('../config/actions', () => ({
    overwriteConfig: (config: unknown) => ({
        config,
        type: 'OVERWRITE_CONFIG'
    })
}));

vi.mock('./functions', async importOriginal => ({
    ...await importOriginal<typeof import('./functions')>(),
    restoreConferenceOptions: restoreConferenceOptionsMock
}));

vi.mock('../../notifications/actions', () => ({
    showErrorNotification: () => ({ type: 'SHOW_ERROR_NOTIFICATION' })
}));

vi.mock('./logger', () => ({
    default: {
        debug: vi.fn(),
        error: loggerErrorMock,
        info: vi.fn(),
        warn: vi.fn()
    }
}));

import './middleware.any';

describe('base/conference middleware CONFERENCE_MAX_USERS', () => {
    it('disconnects and catches rejection when conference.leave() rejects', async () => {
        conferenceLeaveMock.mockReset();
        disconnectMock.mockReset();
        loggerErrorMock.mockClear();
        restoreConferenceOptionsMock.mockReturnValue({ hosts: {} });

        conferenceLeaveMock.mockRejectedValue(new Error('leave failed'));
        disconnectMock.mockResolvedValue(undefined);

        const store = {
            dispatch: vi.fn((action: unknown) => (typeof action === 'function' ? (action as () => unknown)() : action)),
            getState: () => ({
                'features/base/conference': {},
                'features/base/config': {},
                'features/base/dialog': {},
                'features/visitors': {}
            })
        };

        const next = vi.fn();
        const action = {
            conference: {
                leave: conferenceLeaveMock
            },
            error: {
                name: 'conference.max_users',
                params: []
            },
            type: CONFERENCE_FAILED
        };

        stateHolder.middleware(store)(next)(action);

        await new Promise<void>(resolve => {
            setTimeout(() => resolve(), 10);
        });

        expect(conferenceLeaveMock).toHaveBeenCalled();
        expect(disconnectMock).toHaveBeenCalled();
        expect(loggerErrorMock).toHaveBeenCalled();
    });

    it('catches rejection when visitor-retry connect() rejects', async () => {
        conferenceLeaveMock.mockReset();
        connectMock.mockReset();
        disconnectMock.mockReset();
        loggerErrorMock.mockClear();
        restoreConferenceOptionsMock.mockReturnValue(undefined);

        conferenceLeaveMock.mockResolvedValue(undefined);
        disconnectMock.mockResolvedValue(undefined);
        connectMock.mockRejectedValue(new Error('connect failed'));

        const store = {
            dispatch: vi.fn((action: unknown) => (typeof action === 'function' ? (action as () => unknown)() : action)),
            getState: () => ({
                'features/base/conference': {},
                'features/base/config': {},
                'features/base/dialog': {},
                'features/visitors': {}
            })
        };

        const next = vi.fn();
        const action = {
            conference: {
                leave: conferenceLeaveMock
            },
            error: {
                name: 'conference.max_users',
                params: [ { visitorsSupported: 'true' } ]
            },
            type: CONFERENCE_FAILED
        };

        stateHolder.middleware(store)(next)(action);

        await new Promise<void>(resolve => {
            setTimeout(() => resolve(), 10);
        });

        expect(disconnectMock).toHaveBeenCalledWith(true);
        expect(connectMock).toHaveBeenCalled();
        expect(loggerErrorMock).toHaveBeenCalled();
    });
});
