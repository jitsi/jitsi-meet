import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
    capturedMiddleware,
    capturedListener,
    mockGetCurrentConference,
    mockIsFatalJitsiConferenceError,
    mockIsFatalJitsiConnectionError,
    mockOpenPageReloadDialog
} = vi.hoisted(() => ({
    capturedMiddleware: {
        current: undefined as unknown as (store: unknown) => (next: unknown) => (action: unknown) => unknown
    },
    capturedListener: {
        current: undefined as unknown as {
            listener: (error: unknown, store: unknown) => void;
            selector: (state: unknown) => unknown;
        }
    },
    mockGetCurrentConference: vi.fn(),
    mockIsFatalJitsiConferenceError: vi.fn(() => true),
    mockIsFatalJitsiConnectionError: vi.fn(() => false),
    mockOpenPageReloadDialog: vi.fn((conferenceError: unknown, configError: unknown, connectionError: unknown) => ({
        type: 'OPEN_PAGE_RELOAD_DIALOG',
        conferenceError,
        configError,
        connectionError
    }))
}));

vi.mock('../base/redux/MiddlewareRegistry', () => ({
    default: {
        register: (mw: (store: unknown) => (next: unknown) => (action: unknown) => unknown) => {
            capturedMiddleware.current = mw;
        }
    }
}));

vi.mock('../base/redux/StateListenerRegistry', () => ({
    default: {
        register: (
                selector: (state: unknown) => unknown,
                listener: (error: unknown, store: unknown) => void
        ) => {
            capturedListener.current = { selector, listener };
        }
    }
}));

vi.mock('../base/conference/functions', () => ({
    getCurrentConference: mockGetCurrentConference
}));

vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiConferenceErrors: {
        CONFERENCE_ACCESS_DENIED: 'conference.accessDenied',
        CONFERENCE_DESTROYED: 'conference.destroyed',
        CONNECTION_ERROR: 'conference.connectionError',
        CONFERENCE_RESTARTED: 'conference.restarted',
        DISPLAY_NAME_REQUIRED: 'conference.displayNameRequired'
    },
    JitsiConnectionErrors: {
        NOT_LIVE_ERROR: 'connection.notLive',
        SHARD_CHANGED_ERROR: 'connection.shardChanged'
    }
}));

vi.mock('../base/lib-jitsi-meet/functions.any', () => ({
    isFatalJitsiConferenceError: mockIsFatalJitsiConferenceError,
    isFatalJitsiConnectionError: mockIsFatalJitsiConnectionError
}));

vi.mock('./actions', () => ({
    openPageReloadDialog: mockOpenPageReloadDialog
}));

vi.mock('./logger', () => ({
    default: {
        info: vi.fn()
    }
}));

import { JitsiConferenceErrors, JitsiConnectionErrors } from '../base/lib-jitsi-meet';

import { PAGE_RELOAD_APPLICATION_LOG } from './actionTypes';
import './middleware';

describe('overlay middleware', () => {
    let dispatch: ReturnType<typeof vi.fn>;
    let next: ReturnType<typeof vi.fn>;
    let state: {
        'features/base/conference': {
            error?: { name: string; recoverable?: boolean; };
            leaving?: { sendApplicationLog: ReturnType<typeof vi.fn>; };
        };
        'features/base/config': {
            error?: { name: string; recoverable?: boolean; };
        };
        'features/base/connection': {
            error?: { name: string; recoverable?: boolean; };
        };
    };

    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers();
        dispatch = vi.fn();
        next = vi.fn((action: unknown) => action);
        state = {
            'features/base/conference': {},
            'features/base/config': {},
            'features/base/connection': {}
        };
        mockGetCurrentConference.mockReturnValue(undefined);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    const invokeMiddleware = (action: unknown) =>
        capturedMiddleware.current({ dispatch, getState: () => state })(next)(action);

    describe('StateListenerRegistry selector', () => {
        it('prioritizes configError, then connectionError, then conferenceError', () => {
            const configError = { name: 'config.error' };
            const connectionError = { name: 'connection.error' };
            const conferenceError = { name: 'conference.error' };

            expect(capturedListener.current.selector(state)).toBeUndefined();

            state['features/base/conference'].error = conferenceError;
            expect(capturedListener.current.selector(state)).toBe(conferenceError);

            state['features/base/connection'].error = connectionError;
            expect(capturedListener.current.selector(state)).toBe(connectionError);

            state['features/base/config'].error = configError;
            expect(capturedListener.current.selector(state)).toBe(configError);
        });
    });

    describe('StateListenerRegistry listener', () => {
        it('does nothing when error is falsy', () => {
            const notifyError = vi.fn();

            vi.stubGlobal('APP', { API: { notifyError } });

            capturedListener.current.listener(undefined, { dispatch, getState: () => state });

            expect(notifyError).not.toHaveBeenCalled();
            expect(dispatch).not.toHaveBeenCalled();
        });

        it.each([
            [ 'CONFERENCE', 'features/base/conference', { name: 'conference.fatal' }, true, mockIsFatalJitsiConferenceError ],
            [ 'CONFIG', 'features/base/config', { name: 'config.fatal' }, true, undefined ],
            [ 'CONNECTION', 'features/base/connection', { name: 'connection.nonFatal' }, false, mockIsFatalJitsiConnectionError ]
        ] as const)('notifies APP.API with %s extra info when APP is defined and never opens reload dialog', (type, slice, error, isFatal, fatalCheck) => {
            const notifyError = vi.fn();

            vi.stubGlobal('APP', { API: { notifyError } });
            state[slice].error = error;
            if (fatalCheck) {
                fatalCheck.mockReturnValue(isFatal);
            }

            capturedListener.current.listener(error, { dispatch, getState: () => state });

            expect(notifyError).toHaveBeenCalledWith({
                ...error,
                type,
                isFatal
            });
            if (fatalCheck) {
                expect(fatalCheck).toHaveBeenCalledWith(error.name);
            }

            vi.advanceTimersByTime(500);
            expect(dispatch).not.toHaveBeenCalled();
        });

        it('reports the type of the error it was called with when other errors are set too', () => {
            const notifyError = vi.fn();
            const connectionError = { name: 'connection.fatal' };

            vi.stubGlobal('APP', { API: { notifyError } });
            state['features/base/conference'].error = { name: 'conference.fatal' };
            state['features/base/config'].error = { name: 'config.fatal' };
            state['features/base/connection'].error = connectionError;

            capturedListener.current.listener(connectionError, { dispatch, getState: () => state });

            expect(notifyError).toHaveBeenCalledWith(expect.objectContaining({ type: 'CONNECTION' }));
        });

        it('passes string error directly to isFatalJitsiConferenceError', () => {
            const notifyError = vi.fn();
            const stringError = 'conference.stringError' as unknown as { name: string; };

            vi.stubGlobal('APP', { API: { notifyError } });
            state['features/base/conference'].error = stringError;

            capturedListener.current.listener(stringError, { dispatch, getState: () => state });

            expect(mockIsFatalJitsiConferenceError).toHaveBeenCalledWith('conference.stringError');
        });

        it('dispatches openPageReloadDialog after 500ms when APP is undefined and error is not recoverable', () => {
            vi.stubGlobal('APP', undefined);
            const conferenceError = { name: 'conference.fatal' };
            const configError = { name: 'config.fatal' };
            const connectionError = { name: 'connection.fatal' };

            state['features/base/conference'].error = conferenceError;
            state['features/base/config'].error = configError;
            state['features/base/connection'].error = connectionError;

            capturedListener.current.listener(configError, { dispatch, getState: () => state });

            vi.advanceTimersByTime(499);
            expect(dispatch).not.toHaveBeenCalled();

            state['features/base/conference'] = { leaving: { sendApplicationLog: vi.fn() } };
            state['features/base/config'] = {};
            state['features/base/connection'] = {};

            vi.advanceTimersByTime(1);
            expect(dispatch).toHaveBeenCalledWith(
                mockOpenPageReloadDialog(conferenceError, configError, connectionError)
            );
        });

        it.each([
            JitsiConnectionErrors.NOT_LIVE_ERROR,
            JitsiConnectionErrors.SHARD_CHANGED_ERROR,
            JitsiConferenceErrors.CONFERENCE_ACCESS_DENIED,
            JitsiConferenceErrors.CONFERENCE_DESTROYED,
            JitsiConferenceErrors.CONNECTION_ERROR,
            JitsiConferenceErrors.CONFERENCE_RESTARTED,
            JitsiConferenceErrors.DISPLAY_NAME_REQUIRED
        ])('does not open page reload dialog for %s when APP is undefined', errorName => {
            vi.stubGlobal('APP', undefined);
            const error = { name: errorName };

            capturedListener.current.listener(error, { dispatch, getState: () => state });
            vi.advanceTimersByTime(500);

            expect(dispatch).not.toHaveBeenCalled();
        });

        it.each([ true, false ])('does not open page reload dialog when error.recoverable is %s', recoverable => {
            vi.stubGlobal('APP', undefined);
            const error = { name: 'conference.fatal', recoverable };

            capturedListener.current.listener(error, { dispatch, getState: () => state });
            vi.advanceTimersByTime(500);

            expect(dispatch).not.toHaveBeenCalled();
        });

        it('does not open page reload dialog while leaving conference', () => {
            vi.stubGlobal('APP', undefined);
            const error = { name: 'conference.fatal' };

            state['features/base/conference'].leaving = { sendApplicationLog: vi.fn() };

            capturedListener.current.listener(error, { dispatch, getState: () => state });
            vi.advanceTimersByTime(500);

            expect(dispatch).not.toHaveBeenCalled();
        });
    });

    describe('MiddlewareRegistry', () => {
        it('passes unknown actions to next without sending application log', () => {
            const sendApplicationLog = vi.fn();
            const action = { type: 'UNKNOWN_ACTION' };

            mockGetCurrentConference.mockReturnValue({ sendApplicationLog });
            next.mockReturnValue('next-result');

            expect(invokeMiddleware(action)).toBe('next-result');
            expect(next).toHaveBeenCalledWith(action);
            expect(sendApplicationLog).not.toHaveBeenCalled();
        });

        it('sends application log via current conference on PAGE_RELOAD_APPLICATION_LOG', () => {
            const sendApplicationLog = vi.fn();
            const leavingSendApplicationLog = vi.fn();

            mockGetCurrentConference.mockReturnValue({ sendApplicationLog });
            state['features/base/conference'].leaving = { sendApplicationLog: leavingSendApplicationLog };
            next.mockReturnValue('log-result');

            const result = invokeMiddleware({
                type: PAGE_RELOAD_APPLICATION_LOG,
                reason: 'fatal.error'
            });

            expect(result).toBe('log-result');
            expect(mockGetCurrentConference).toHaveBeenCalledWith(state);
            expect(next.mock.invocationCallOrder[0]).toBeLessThan(sendApplicationLog.mock.invocationCallOrder[0]);
            expect(sendApplicationLog).toHaveBeenCalledWith(JSON.stringify({
                name: 'page.reload',
                label: 'fatal.error'
            }));
            expect(leavingSendApplicationLog).not.toHaveBeenCalled();
        });

        it('falls back to leaving conference on PAGE_RELOAD_APPLICATION_LOG when current conference is missing', () => {
            const sendApplicationLog = vi.fn();

            mockGetCurrentConference.mockReturnValue(undefined);
            state['features/base/conference'].leaving = { sendApplicationLog };

            invokeMiddleware({
                type: PAGE_RELOAD_APPLICATION_LOG,
                reason: 'leaving.error'
            });

            expect(sendApplicationLog).toHaveBeenCalledWith(JSON.stringify({
                name: 'page.reload',
                label: 'leaving.error'
            }));
        });

        it('does not throw on PAGE_RELOAD_APPLICATION_LOG when no conference is available', () => {
            mockGetCurrentConference.mockReturnValue(undefined);
            state['features/base/conference'].leaving = undefined;

            expect(() => invokeMiddleware({
                type: PAGE_RELOAD_APPLICATION_LOG,
                reason: 'no.conference'
            })).not.toThrow();
        });
    });
});
