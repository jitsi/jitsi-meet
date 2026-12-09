import { beforeEach, describe, expect, it, vi } from 'vitest';

import { silentLogout } from '../authentication/actions.web';
import { setJWT } from '../base/jwt/actions';
import { hideNotification, showErrorNotification } from '../notifications/actions';

import { openLogoutDialog } from './actions.web';

// Keep the import graph away from the dialogs, the conference and i18n, which need a running app.
vi.mock('../authentication/actions.web', () => ({ silentLogout: vi.fn() }));
vi.mock('../authentication/functions', () => ({ isTokenAuthInline: () => true }));
vi.mock('../base/conference/actions', () => ({}));
vi.mock('../base/conference/functions', () => ({}));
vi.mock('../base/connection/actions.web', () => ({ hangup: vi.fn() }));
vi.mock('../base/dialog/actions', () => ({ openDialog: vi.fn() }));
vi.mock('../base/i18n/functions', () => ({}));
vi.mock('../base/i18n/i18next', () => ({ default: {} }));
vi.mock('../base/jwt/actions', () => ({ setJWT: vi.fn(() => ({ type: 'SET_JWT' })) }));
vi.mock('../base/lib-jitsi-meet', () => ({ browser: { isElectron: () => false } }));
vi.mock('../base/participants/functions', () => ({}));
vi.mock('../base/settings/actions', () => ({}));
vi.mock('../base/tracks/functions.web', () => ({}));
vi.mock('../follow-me/actions', () => ({}));
vi.mock('../keyboard-shortcuts/actions', () => ({}));
vi.mock('../notifications/actions', () => {
    return {
        hideNotification: vi.fn((uid: string) => ({ type: 'HIDE_NOTIFICATION', uid })),
        showErrorNotification: vi.fn(props => ({ type: 'SHOW_NOTIFICATION', props }))
    };
});
vi.mock('../virtual-background/actions', () => ({}));
vi.mock('../virtual-background/logger', () => ({ default: {} }));
vi.mock('./components/web/LogoutDialog', () => ({ default: () => null }));
vi.mock('./components/web/SettingsDialog', () => ({ default: () => null }));
vi.mock('./functions.web', () => ({}));
vi.mock('./logger', () => ({ default: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));

const state = {
    'features/base/conference': {},
    'features/base/config': { tokenLogoutUrl: 'https://idp.example.com/logout' },
    'features/base/jwt': {}
};

/**
 * Runs {@code openLogoutDialog} and waits for the silent logout to settle.
 *
 * @returns {Promise<Function>} The dispatch it was given.
 */
const logOut = async () => {
    const dispatch = vi.fn();

    openLogoutDialog()(dispatch, () => state as any);
    await vi.mocked(silentLogout).mock.results.at(-1)?.value.catch(() => undefined);

    // Let the handlers of openLogoutDialog run after the ones above.
    await Promise.resolve();

    return dispatch;
};

describe('openLogoutDialog with inline token authentication', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('clears the token once the silent logout succeeds', async () => {
        vi.mocked(silentLogout).mockResolvedValue();

        await logOut();

        expect(setJWT).toHaveBeenCalledWith();
        expect(showErrorNotification).not.toHaveBeenCalled();
    });

    it('keeps the token and tells the user what happened when the silent logout fails', async () => {
        vi.mocked(silentLogout).mockRejectedValue(new Error('timeout'));

        await logOut();

        expect(setJWT).not.toHaveBeenCalled();
        expect(showErrorNotification).toHaveBeenCalledWith({
            descriptionKey: 'dialog.logoutFailedDescription',
            titleKey: 'dialog.logoutFailed',
            uid: 'LOGOUT_FAILED_NOTIFICATION_ID'
        });
    });

    it('removes the notice of an earlier failure when the user tries again', async () => {
        vi.mocked(silentLogout).mockRejectedValue(new Error('timeout'));
        await logOut();

        vi.mocked(silentLogout).mockResolvedValue();
        const dispatch = await logOut();

        expect(hideNotification).toHaveBeenLastCalledWith('LOGOUT_FAILED_NOTIFICATION_ID');
        expect(dispatch).toHaveBeenCalledWith({ type: 'HIDE_NOTIFICATION', uid: 'LOGOUT_FAILED_NOTIFICATION_ID' });
        expect(setJWT).toHaveBeenCalled();
    });

    it.each([
        {
            failureNotices: 0,
            outcome: 'succeeds',
            settle: (logout: PromiseWithResolvers<void>) => logout.resolve(),
            tokenClears: 1
        },
        {
            failureNotices: 1,
            outcome: 'fails',
            settle: (logout: PromiseWithResolvers<void>) => logout.reject(new Error('timeout')),
            tokenClears: 0
        }
    ])('handles a logout clicked again while it runs once when it $outcome', async ({
        failureNotices, settle, tokenClears
    }) => {
        const logout = Promise.withResolvers<void>();

        // silentLogout gives every call made while a logout is in progress the promise of that logout.
        vi.mocked(silentLogout).mockReturnValue(logout.promise);

        const dispatch = vi.fn();

        openLogoutDialog()(dispatch, () => state as any);
        openLogoutDialog()(dispatch, () => state as any);
        settle(logout);
        await logout.promise.catch(() => undefined);
        await Promise.resolve();

        expect(silentLogout).toHaveBeenCalledTimes(2);
        expect(setJWT).toHaveBeenCalledTimes(tokenClears);
        expect(showErrorNotification).toHaveBeenCalledTimes(failureNotices);
        expect(hideNotification).toHaveBeenCalledTimes(1);
    });
});
