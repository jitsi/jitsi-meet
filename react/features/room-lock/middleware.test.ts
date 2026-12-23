import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
    capturedMiddleware,
    mockHideDialog,
    mockOpenPasswordRequiredPrompt,
    mockShowErrorNotification,
    mockShowNotification,
    mockPasswordRequiredPrompt
} = vi.hoisted(() => ({
    capturedMiddleware: {
        current: undefined as unknown as (store: unknown) => (next: unknown) => (action: unknown) => unknown
    },
    mockHideDialog: vi.fn((name: string, component: unknown) => ({ type: 'HIDE_DIALOG', name, component })),
    mockOpenPasswordRequiredPrompt: vi.fn((conference: unknown) => ({
        type: 'OPEN_PASSWORD_REQUIRED_PROMPT',
        conference
    })),
    mockShowErrorNotification: vi.fn((props: unknown) => ({ type: 'SHOW_ERROR_NOTIFICATION', props })),
    mockShowNotification: vi.fn((props: unknown, timeout: unknown) => ({ type: 'SHOW_NOTIFICATION', props, timeout })),
    mockPasswordRequiredPrompt: () => null
}));

vi.mock('../base/redux/MiddlewareRegistry', () => ({
    default: {
        register: (mw: (store: unknown) => (next: unknown) => (action: unknown) => unknown) => {
            capturedMiddleware.current = mw;
        }
    }
}));

vi.mock('../base/dialog/actions', () => ({
    hideDialog: mockHideDialog
}));

vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiConferenceErrors: {
        PASSWORD_REQUIRED: 'conference.passwordRequired',
        PASSWORD_NOT_SUPPORTED: 'conference.passwordNotSupported'
    }
}));

vi.mock('../notifications/actions', () => ({
    showErrorNotification: mockShowErrorNotification,
    showNotification: mockShowNotification
}));

vi.mock('./actions', () => ({
    _openPasswordRequiredPrompt: mockOpenPasswordRequiredPrompt
}));

vi.mock('./components/PasswordRequiredPrompt', () => ({
    default: mockPasswordRequiredPrompt
}));

vi.mock('./logger', () => ({
    default: {
        warn: vi.fn()
    }
}));

import {
    CONFERENCE_FAILED,
    CONFERENCE_JOINED,
    LOCK_STATE_CHANGED,
    SET_PASSWORD_FAILED
} from '../base/conference/actionTypes';
import { JitsiConferenceErrors } from '../base/lib-jitsi-meet';
import { NOTIFICATION_TIMEOUT_TYPE } from '../notifications/constants';

import { LOCKED_LOCALLY, LOCKED_REMOTELY } from './constants';
import './middleware';

describe('room-lock middleware', () => {
    let dispatch: ReturnType<typeof vi.fn>;
    let next: ReturnType<typeof vi.fn>;
    let state: {
        'features/base/conference': {
            locked?: string | boolean;
        };
    };

    beforeEach(() => {
        vi.clearAllMocks();
        dispatch = vi.fn();
        next = vi.fn((action: unknown) => action);
        state = {
            'features/base/conference': {
                locked: false
            }
        };
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    const invokeMiddleware = (action: unknown) =>
        capturedMiddleware.current({ dispatch, getState: () => state })(next)(action);

    it('passes unknown actions to next and returns its result', () => {
        const action = { type: 'UNKNOWN_ACTION' };

        next.mockReturnValue('next-result');

        expect(invokeMiddleware(action)).toBe('next-result');
        expect(next).toHaveBeenCalledWith(action);
        expect(dispatch).not.toHaveBeenCalled();
    });

    it('hides PasswordRequiredPrompt on CONFERENCE_JOINED', () => {
        const action = { type: CONFERENCE_JOINED };

        next.mockReturnValue('joined-result');

        expect(invokeMiddleware(action)).toBe('joined-result');
        expect(dispatch).toHaveBeenCalledWith(
            mockHideDialog('PasswordRequiredPrompt', mockPasswordRequiredPrompt)
        );
        expect(next).toHaveBeenCalledWith(action);
    });

    describe('CONFERENCE_FAILED', () => {
        it('opens password prompt and marks error recoverable when PASSWORD_REQUIRED has undefined recoverable', () => {
            const conference = { id: 'conf-1' };
            const error: { name: string; recoverable?: boolean; } = {
                name: JitsiConferenceErrors.PASSWORD_REQUIRED
            };
            const action = { type: CONFERENCE_FAILED, conference, error };

            next.mockImplementation(() => {
                expect(error.recoverable).toBe(true);

                return 'failed-result';
            });

            expect(invokeMiddleware(action)).toBe('failed-result');
            expect(dispatch).toHaveBeenCalledWith(mockOpenPasswordRequiredPrompt(conference));
            expect(next).toHaveBeenCalledWith(action);
        });

        it('opens password prompt when PASSWORD_REQUIRED already has recoverable set to true', () => {
            const conference = { id: 'conf-1' };
            const error = {
                name: JitsiConferenceErrors.PASSWORD_REQUIRED,
                recoverable: true
            };
            const action = { type: CONFERENCE_FAILED, conference, error };

            invokeMiddleware(action);

            expect(dispatch).toHaveBeenCalledWith(mockOpenPasswordRequiredPrompt(conference));
            expect(next).toHaveBeenCalledWith(action);
        });

        it('does not open password prompt or hide dialog when error.recoverable is false', () => {
            const conference = { id: 'conf-1' };
            const error = {
                name: JitsiConferenceErrors.PASSWORD_REQUIRED,
                recoverable: false
            };
            const action = { type: CONFERENCE_FAILED, conference, error };

            invokeMiddleware(action);

            expect(dispatch).not.toHaveBeenCalled();
            expect(next).toHaveBeenCalledWith(action);
        });

        it('hides PasswordRequiredPrompt when conference is missing', () => {
            const action = {
                type: CONFERENCE_FAILED,
                conference: undefined,
                error: { name: JitsiConferenceErrors.PASSWORD_REQUIRED }
            };

            invokeMiddleware(action);

            expect(dispatch).toHaveBeenCalledWith(
                mockHideDialog('PasswordRequiredPrompt', mockPasswordRequiredPrompt)
            );
            expect(next).toHaveBeenCalledWith(action);
        });

        it('hides PasswordRequiredPrompt for non-password errors', () => {
            const action = {
                type: CONFERENCE_FAILED,
                conference: { id: 'conf-1' },
                error: { name: 'conference.connectionError' }
            };

            invokeMiddleware(action);

            expect(dispatch).toHaveBeenCalledWith(
                mockHideDialog('PasswordRequiredPrompt', mockPasswordRequiredPrompt)
            );
            expect(next).toHaveBeenCalledWith(action);
        });
    });

    describe('LOCK_STATE_CHANGED', () => {
        it.each([
            [ undefined, LOCKED_REMOTELY, 'notify.passwordSetRemotely' ],
            [ LOCKED_REMOTELY, LOCKED_REMOTELY, 'notify.passwordSetRemotely' ],
            [ LOCKED_REMOTELY, undefined, 'notify.passwordRemovedRemotely' ],
            [ LOCKED_LOCALLY, undefined, 'no notification' ],
            [ LOCKED_LOCALLY, LOCKED_LOCALLY, 'no notification' ]
        ] as const)('on lock change %s -> %s shows %s', (before, after, titleKey) => {
            state['features/base/conference'].locked = before;
            next.mockImplementation(() => {
                state['features/base/conference'].locked = after;

                return 'lock-result';
            });

            expect(invokeMiddleware({ type: LOCK_STATE_CHANGED })).toBe('lock-result');

            if (titleKey === 'no notification') {
                expect(dispatch).not.toHaveBeenCalled();
            } else {
                expect(dispatch).toHaveBeenCalledWith(
                    mockShowNotification({ titleKey }, NOTIFICATION_TIMEOUT_TYPE.SHORT)
                );
            }
        });
    });

    describe('SET_PASSWORD_FAILED', () => {
        it('dispatches passwordNotSupported error notification when APP is defined', () => {
            const appDispatch = vi.fn();

            vi.stubGlobal('APP', { store: { dispatch: appDispatch } });
            const action = {
                type: SET_PASSWORD_FAILED,
                error: JitsiConferenceErrors.PASSWORD_NOT_SUPPORTED
            };

            next.mockReturnValue('pw-not-supported');

            expect(invokeMiddleware(action)).toBe('pw-not-supported');
            expect(appDispatch).toHaveBeenCalledWith(
                mockShowErrorNotification({
                    descriptionKey: 'dialog.passwordNotSupported',
                    titleKey: 'dialog.passwordNotSupportedTitle'
                })
            );
            expect(next).toHaveBeenCalledWith(action);
        });

        it('dispatches generic lock error notification for other errors when APP is defined', () => {
            const appDispatch = vi.fn();

            vi.stubGlobal('APP', { store: { dispatch: appDispatch } });
            const action = {
                type: SET_PASSWORD_FAILED,
                error: 'some.other.error'
            };

            invokeMiddleware(action);

            expect(appDispatch).toHaveBeenCalledWith(
                mockShowErrorNotification({
                    descriptionKey: 'dialog.lockMessage',
                    titleKey: 'dialog.lockTitle'
                })
            );
            expect(next).toHaveBeenCalledWith(action);
        });

        it.each([
            JitsiConferenceErrors.PASSWORD_NOT_SUPPORTED,
            'some.other.error'
        ])('does not throw for %s when APP is undefined and still calls next', error => {
            vi.stubGlobal('APP', undefined);
            const action = {
                type: SET_PASSWORD_FAILED,
                error
            };

            next.mockReturnValue('no-app-result');

            expect(invokeMiddleware(action)).toBe('no-app-result');
            expect(next).toHaveBeenCalledWith(action);
        });
    });
});

