import { beforeEach, describe, expect, it, vi } from 'vitest';

import { silentLogout } from '../authentication/actions.web';
import { setJWT } from '../base/jwt/actions';
import { updateSettings } from '../base/settings/actions';
import { getLocalVideoTrack } from '../base/tracks/functions.web';
import { hideNotification, showErrorNotification } from '../notifications/actions';
import { toggleBackgroundEffect } from '../virtual-background/actions';
import virtualBackgroundLogger from '../virtual-background/logger';

import { openLogoutDialog, submitVirtualBackgroundTab } from './actions.web';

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
vi.mock('../base/settings/actions', () => ({
    updateSettings: vi.fn(settings => ({ settings, type: 'UPDATE_SETTINGS' }))
}));
vi.mock('../base/tracks/functions.web', () => ({ getLocalVideoTrack: vi.fn() }));
vi.mock('../follow-me/actions', () => ({}));
vi.mock('../keyboard-shortcuts/actions', () => ({}));
vi.mock('../notifications/actions', () => {
    return {
        hideNotification: vi.fn((uid: string) => ({ type: 'HIDE_NOTIFICATION', uid })),
        showErrorNotification: vi.fn(props => ({ type: 'SHOW_NOTIFICATION', props }))
    };
});
vi.mock('../virtual-background/actions', () => ({
    toggleBackgroundEffect: vi.fn((options, track) => ({ options, track, type: 'TOGGLE_BACKGROUND_EFFECT' }))
}));
vi.mock('../virtual-background/logger', () => ({ default: { info: vi.fn() } }));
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

describe('submitVirtualBackgroundTab', () => {
    const mockTrack = { id: 'local-video-track' };
    const dispatch = vi.fn(action => Promise.resolve(action));

    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(getLocalVideoTrack).mockReturnValue({ jitsiTrack: mockTrack } as any);
    });

    it('reverts a previewed background when cancelling on a fresh session', async () => {
        const getState = vi.fn().mockReturnValue({
            'features/base/settings': { localFlipX: true },
            'features/base/tracks': [],
            'features/virtual-background': {
                backgroundEffectEnabled: true,
                backgroundType: 'blur',
                blurValue: 25,
                selectedThumbnail: 'blur'
            }
        });

        await submitVirtualBackgroundTab({ options: {} }, true)(dispatch as any, getState as any);

        expect(toggleBackgroundEffect).toHaveBeenCalledTimes(1);
        expect(toggleBackgroundEffect).toHaveBeenCalledWith({}, mockTrack);
        expect(updateSettings).not.toHaveBeenCalled();
        expect(virtualBackgroundLogger.info).not.toHaveBeenCalled();
    });

    it('does nothing when cancelling on a fresh session without previewing any background', async () => {
        const getState = vi.fn().mockReturnValue({
            'features/base/settings': { localFlipX: true },
            'features/base/tracks': [],
            'features/virtual-background': {}
        });

        await submitVirtualBackgroundTab({ options: {} }, true)(dispatch as any, getState as any);

        expect(toggleBackgroundEffect).not.toHaveBeenCalled();
        expect(updateSettings).not.toHaveBeenCalled();
    });

    it('does nothing when cancelling without touching the tab and an API-set background is active', async () => {
        const apiBackground = {
            backgroundEffectEnabled: true,
            backgroundType: 'image',
            virtualSource: 'https://example.com/background.jpg'
        };
        const getState = vi.fn().mockReturnValue({
            'features/base/settings': { localFlipX: true },
            'features/base/tracks': [],
            'features/virtual-background': { ...apiBackground }
        });

        await submitVirtualBackgroundTab({ options: apiBackground }, true)(dispatch as any, getState as any);

        expect(toggleBackgroundEffect).not.toHaveBeenCalled();
        expect(updateSettings).not.toHaveBeenCalled();
    });

    it('restores an API-set background when cancelling after previewing another background', async () => {
        const apiBackground = {
            backgroundEffectEnabled: true,
            backgroundType: 'image',
            virtualSource: 'https://example.com/background.jpg'
        };
        const getState = vi.fn().mockReturnValue({
            'features/base/settings': { localFlipX: true },
            'features/base/tracks': [],
            'features/virtual-background': {
                backgroundEffectEnabled: true,
                backgroundType: 'blur',
                blurValue: 25,
                selectedThumbnail: 'blur'
            }
        });

        await submitVirtualBackgroundTab({ options: apiBackground }, true)(dispatch as any, getState as any);

        expect(toggleBackgroundEffect).toHaveBeenCalledTimes(1);
        expect(toggleBackgroundEffect).toHaveBeenCalledWith(apiBackground, mockTrack);
        expect(updateSettings).not.toHaveBeenCalled();
    });

    it('restores the previously saved background when cancelling after previewing another', async () => {
        const previousOptions = {
            backgroundEffectEnabled: true,
            backgroundType: 'blur',
            blurValue: 25,
            selectedThumbnail: 'blur'
        };
        const getState = vi.fn().mockReturnValue({
            'features/base/settings': { localFlipX: true },
            'features/base/tracks': [],
            'features/virtual-background': {
                backgroundEffectEnabled: true,
                backgroundType: 'image',
                selectedThumbnail: '1',
                virtualSource: 'images/virtual-background/background-1.jpg'
            }
        });

        await submitVirtualBackgroundTab({ options: previousOptions }, true)(dispatch as any, getState as any);

        expect(toggleBackgroundEffect).toHaveBeenCalledTimes(1);
        expect(toggleBackgroundEffect).toHaveBeenCalledWith(previousOptions, mockTrack);
        expect(updateSettings).not.toHaveBeenCalled();
    });

    it('applies the selected background and updates localFlipX on submit', async () => {
        const selectedOptions = {
            backgroundEffectEnabled: true,
            backgroundType: 'blur',
            blurValue: 25,
            selectedThumbnail: 'blur'
        };
        const getState = vi.fn().mockReturnValue({
            'features/base/settings': { localFlipX: false },
            'features/base/tracks': [],
            'features/virtual-background': selectedOptions
        });

        await submitVirtualBackgroundTab({ options: selectedOptions })(dispatch as any, getState as any);

        expect(toggleBackgroundEffect).toHaveBeenCalledTimes(1);
        expect(toggleBackgroundEffect).toHaveBeenCalledWith(selectedOptions, mockTrack);
        expect(updateSettings).toHaveBeenCalledWith({ localFlipX: false });
        expect(virtualBackgroundLogger.info).toHaveBeenCalledTimes(1);
    });

    it('does nothing on submit when no background was selected', async () => {
        const getState = vi.fn().mockReturnValue({
            'features/base/settings': { localFlipX: true },
            'features/base/tracks': [],
            'features/virtual-background': {}
        });

        await submitVirtualBackgroundTab({ options: {} })(dispatch as any, getState as any);

        expect(toggleBackgroundEffect).not.toHaveBeenCalled();
        expect(updateSettings).not.toHaveBeenCalled();
    });
});
