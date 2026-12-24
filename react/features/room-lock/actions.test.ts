import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
    mockAppNavigate,
    mockMaybeRedirectToWelcomePage,
    mockConferenceLeft,
    mockSetPassword,
    mockHideDialog,
    mockOpenDialog,
    mockPasswordRequiredPrompt,
    mockSecurityDialog
} = vi.hoisted(() => ({
    mockAppNavigate: vi.fn((url: unknown) => ({ type: 'APP_NAVIGATE', url })),
    mockMaybeRedirectToWelcomePage: vi.fn(() => ({ type: 'MAYBE_REDIRECT_TO_WELCOME_PAGE' })),
    mockConferenceLeft: vi.fn((conference: unknown) => ({ type: 'CONFERENCE_LEFT', conference })),
    mockSetPassword: vi.fn((conference: unknown, method: unknown, password: string) => ({
        type: 'SET_PASSWORD',
        conference,
        method,
        password
    })),
    mockHideDialog: vi.fn((name: string, component: unknown) => ({ type: 'HIDE_DIALOG', name, component })),
    mockOpenDialog: vi.fn((name: string, component: unknown, props: unknown) => ({
        type: 'OPEN_DIALOG',
        name,
        component,
        props
    })),
    mockPasswordRequiredPrompt: () => null,
    mockSecurityDialog: () => null
}));

vi.mock('../app/actions', () => ({
    appNavigate: mockAppNavigate,
    maybeRedirectToWelcomePage: mockMaybeRedirectToWelcomePage
}));

vi.mock('../base/conference/actions', () => ({
    conferenceLeft: mockConferenceLeft,
    setPassword: mockSetPassword
}));

vi.mock('../base/dialog/actions', () => ({
    hideDialog: mockHideDialog,
    openDialog: mockOpenDialog
}));

vi.mock('../security/components/security-dialog', () => ({
    SecurityDialog: mockSecurityDialog
}));

vi.mock('./components/PasswordRequiredPrompt', () => ({
    default: mockPasswordRequiredPrompt
}));

import { IStore } from '../app/types';
import { JITSI_CONFERENCE_URL_KEY } from '../base/conference/constants';
import { IJitsiConference } from '../base/conference/reducer';

import {
    _cancelPasswordRequiredPrompt,
    _openPasswordRequiredPrompt,
    endRoomLockRequest,
    unlockRoom
} from './actions';

describe('room-lock actions', () => {
    let dispatch: ReturnType<typeof vi.fn>;
    let state: {
        'features/base/conference': {
            conference?: IJitsiConference;
            passwordRequired?: IJitsiConference;
        };
        'features/base/connection': {
            locationURL?: string;
        };
    };

    beforeEach(() => {
        vi.clearAllMocks();
        dispatch = vi.fn((action: unknown) => action);
        state = {
            'features/base/conference': {},
            'features/base/connection': {}
        };
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('_cancelPasswordRequiredPrompt', () => {
        it('notifies APP.API and redirects to welcome page when APP is defined', () => {
            const notifyReadyToClose = vi.fn();

            vi.stubGlobal('APP', { API: { notifyReadyToClose } });
            const conference = { [JITSI_CONFERENCE_URL_KEY]: 'https://meet.jit.si/room' } as unknown as IJitsiConference;

            // State matches, so only the early return keeps the mobile path from running.
            state['features/base/conference'].passwordRequired = conference;
            state['features/base/connection'].locationURL = 'https://meet.jit.si/room';

            _cancelPasswordRequiredPrompt(conference)(
                dispatch as unknown as IStore['dispatch'],
                (() => state) as unknown as IStore['getState']
            );

            expect(notifyReadyToClose).toHaveBeenCalledTimes(1);
            expect(dispatch).toHaveBeenCalledTimes(1);
            expect(dispatch).toHaveBeenCalledWith(mockMaybeRedirectToWelcomePage());
        });

        it('dispatches conferenceLeft and appNavigate when APP is undefined and conference/URL match', () => {
            vi.stubGlobal('APP', undefined);
            const conference = { [JITSI_CONFERENCE_URL_KEY]: 'https://meet.jit.si/room' } as unknown as IJitsiConference;

            state['features/base/conference'].passwordRequired = conference;
            state['features/base/connection'].locationURL = 'https://meet.jit.si/room';

            _cancelPasswordRequiredPrompt(conference)(
                dispatch as unknown as IStore['dispatch'],
                (() => state) as unknown as IStore['getState']
            );

            expect(dispatch).toHaveBeenCalledTimes(2);
            expect(dispatch).toHaveBeenNthCalledWith(1, mockConferenceLeft(conference));
            expect(dispatch).toHaveBeenNthCalledWith(2, mockAppNavigate(undefined));
        });

        it('does not dispatch when APP is undefined and conference does not match passwordRequired', () => {
            vi.stubGlobal('APP', undefined);
            const conference = { [JITSI_CONFERENCE_URL_KEY]: 'https://meet.jit.si/room' } as unknown as IJitsiConference;
            const otherConference = { [JITSI_CONFERENCE_URL_KEY]: 'https://meet.jit.si/room' } as unknown as IJitsiConference;

            state['features/base/conference'].passwordRequired = otherConference;
            state['features/base/connection'].locationURL = 'https://meet.jit.si/room';

            _cancelPasswordRequiredPrompt(conference)(
                dispatch as unknown as IStore['dispatch'],
                (() => state) as unknown as IStore['getState']
            );

            expect(dispatch).not.toHaveBeenCalled();
        });

        it('does not dispatch when APP is undefined and locationURL does not match', () => {
            vi.stubGlobal('APP', undefined);
            const conference = { [JITSI_CONFERENCE_URL_KEY]: 'https://meet.jit.si/room-1' } as unknown as IJitsiConference;

            state['features/base/conference'].passwordRequired = conference;
            state['features/base/connection'].locationURL = 'https://meet.jit.si/room-2';

            _cancelPasswordRequiredPrompt(conference)(
                dispatch as unknown as IStore['dispatch'],
                (() => state) as unknown as IStore['getState']
            );

            expect(dispatch).not.toHaveBeenCalled();
        });
    });

    describe('endRoomLockRequest', () => {
        it('hides SecurityDialog only after setPassword resolves', async () => {
            const conference = { lock: vi.fn() } as unknown as IJitsiConference;
            let resolveSetPassword: () => void = () => undefined;

            dispatch.mockImplementation((action: unknown) => {
                if ((action as { type?: string; }).type === 'SET_PASSWORD') {
                    return new Promise<void>(resolve => {
                        resolveSetPassword = resolve;
                    });
                }

                return action;
            });

            endRoomLockRequest(conference, 'secret')(dispatch as unknown as IStore['dispatch']);
            await Promise.resolve();

            expect(dispatch).toHaveBeenCalledWith(mockSetPassword(conference, conference.lock, 'secret'));
            expect(dispatch).not.toHaveBeenCalledWith(mockHideDialog('SecurityDialog', mockSecurityDialog));

            resolveSetPassword();
            await Promise.resolve();

            expect(dispatch).toHaveBeenCalledWith(mockHideDialog('SecurityDialog', mockSecurityDialog));
        });

        it('still hides SecurityDialog when setPassword rejects', async () => {
            const conference = { lock: vi.fn() } as unknown as IJitsiConference;

            dispatch.mockImplementation((action: unknown) => {
                if ((action as { type?: string; }).type === 'SET_PASSWORD') {
                    return Promise.reject(new Error('lock failed'));
                }

                return action;
            });

            endRoomLockRequest(conference, 'secret')(dispatch as unknown as IStore['dispatch']);
            await Promise.resolve();
            await Promise.resolve();

            expect(dispatch).toHaveBeenCalledWith(mockSetPassword(conference, conference.lock, 'secret'));
            expect(dispatch).toHaveBeenCalledWith(mockHideDialog('SecurityDialog', mockSecurityDialog));
        });

        it('only hides SecurityDialog when password is omitted', async () => {
            const conference = { lock: vi.fn() } as unknown as IJitsiConference;

            endRoomLockRequest(conference)(dispatch as unknown as IStore['dispatch']);
            await Promise.resolve();

            expect(mockSetPassword).not.toHaveBeenCalled();
            expect(dispatch).toHaveBeenCalledWith(mockHideDialog('SecurityDialog', mockSecurityDialog));
        });
    });

    describe('_openPasswordRequiredPrompt', () => {
        it('returns openDialog action for PasswordRequiredPrompt with conference', () => {
            const conference = { id: 'conf-1' } as unknown as IJitsiConference;

            expect(_openPasswordRequiredPrompt(conference)).toEqual(
                mockOpenDialog('PasswordRequiredPrompt', mockPasswordRequiredPrompt, { conference })
            );
        });
    });

    describe('unlockRoom', () => {
        it('dispatches setPassword with empty string using conference.lock', () => {
            const conference = { lock: vi.fn() } as unknown as IJitsiConference;

            state['features/base/conference'].conference = conference;
            dispatch.mockReturnValue('unlock-result');

            const result = unlockRoom()(
                dispatch as unknown as IStore['dispatch'],
                (() => state) as unknown as IStore['getState']
            );

            expect(result).toBe('unlock-result');
            expect(dispatch).toHaveBeenCalledWith(mockSetPassword(conference, conference.lock, ''));
        });

        it('dispatches setPassword with undefined conference and lock when no conference is in state', () => {
            state['features/base/conference'].conference = undefined;

            unlockRoom()(
                dispatch as unknown as IStore['dispatch'],
                (() => state) as unknown as IStore['getState']
            );

            expect(dispatch).toHaveBeenCalledWith(mockSetPassword(undefined, undefined, ''));
        });
    });
});

