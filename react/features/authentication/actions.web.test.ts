// @vitest-environment happy-dom

import nodeConsole from 'node:console';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { silentLogout } from './actions.web';

// Keep the import graph away from the app, the dialogs and i18n, which need a running app.
vi.mock('../app/actions.web', () => ({ maybeRedirectToWelcomePage: vi.fn() }));
vi.mock('../base/connection/actions', () => ({ connect: vi.fn() }));
vi.mock('../base/dialog/actions', () => ({ openDialog: vi.fn() }));
vi.mock('../base/jwt/actions', () => ({ setJWT: vi.fn() }));
vi.mock('../base/lib-jitsi-meet', () => ({ browser: {} }));
vi.mock('../notifications/actions', () => {
    return {
        hideNotification: vi.fn(),
        showErrorNotification: vi.fn(),
        showNotification: vi.fn()
    };
});
vi.mock('./actions.any', () => ({}));
vi.mock('./components/web/LoginQuestionDialog', () => ({ default: () => null }));
vi.mock('./functions.any', () => ({ isTokenAuthInline: vi.fn() }));
vi.mock('./logger', () => ({ default: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));

const LOGOUT_URL = 'https://idp.example.com/logout';
const TIMEOUT = 1000;

const getIframes = () => document.querySelectorAll('iframe');

/**
 * Posts a message to the window as the logout page in the iframe would.
 *
 * @param {any} data - The message.
 * @param {string} origin - The origin of the sender.
 * @param {Window | null} source - The window of the sender, by default the one of the logout iframe.
 * @returns {void}
 */
const postFromLogoutPage = (data: any, origin = window.location.origin, source = getIframes()[0]?.contentWindow) =>
    window.dispatchEvent(new MessageEvent('message', { data, origin, source }));

describe('silentLogout', () => {
    let addEventListener: ReturnType<typeof vi.spyOn>;
    let removeEventListener: ReturnType<typeof vi.spyOn>;

    /**
     * Returns the 'message' listeners added to the window and not removed since.
     *
     * @returns {number}
     */
    const pendingMessageListeners = () => {
        const isMessage = (call: unknown[]) => call[0] === 'message';
        const added = addEventListener.mock.calls.filter(isMessage).length;
        const removed = removeEventListener.mock.calls.filter(isMessage).length;

        return added - removed;
    };

    beforeEach(() => {
        vi.useFakeTimers();

        // happy-dom does not load iframe pages and reports each attempt on the console it was created with, which is
        // Node's own rather than the one of the test.
        vi.spyOn(nodeConsole, 'error').mockImplementation(() => undefined);
        addEventListener = vi.spyOn(window, 'addEventListener');
        removeEventListener = vi.spyOn(window, 'removeEventListener');

        // happy-dom gives the iframe no window, as it does not load the page. Give each iframe one of its own.
        const iframeWindows = new WeakMap<HTMLIFrameElement, Window>();

        vi.spyOn(HTMLIFrameElement.prototype, 'contentWindow', 'get').mockImplementation(function(
                this: HTMLIFrameElement) {
            if (!iframeWindows.has(this)) {
                iframeWindows.set(this, {} as Window);
            }

            return iframeWindows.get(this) ?? null;
        });
    });

    afterEach(async () => {
        // Let the logouts a test left pending time out, so their listeners do not see the next test's messages.
        await vi.runAllTimersAsync();
        vi.restoreAllMocks();
        vi.useRealTimers();
        document.body.innerHTML = '';
    });

    it('loads the logout URL in a hidden iframe', () => {
        silentLogout(LOGOUT_URL, TIMEOUT).catch(() => undefined);

        const iframes = getIframes();

        expect(iframes).toHaveLength(1);
        expect(iframes[0].src).toBe(LOGOUT_URL);
        expect(iframes[0].style.display).toBe('none');
    });

    it('resolves and cleans up when the logout page reports success', async () => {
        const logout = silentLogout(LOGOUT_URL, TIMEOUT);

        postFromLogoutPage({ type: 'logout-success' });

        await expect(logout).resolves.toBeUndefined();
        expect(getIframes()).toHaveLength(0);
        expect(pendingMessageListeners()).toBe(0);
    });

    it('rejects and cleans up when the logout page never reports back', async () => {
        // happy-dom never loads the iframe (it fires 'error', not 'load'), so this is also the iframe that never loads.
        const logout = silentLogout(LOGOUT_URL, TIMEOUT);
        const settled = expect(logout).rejects.toThrow();

        await vi.advanceTimersByTimeAsync(TIMEOUT - 1);
        expect(getIframes()).toHaveLength(1);

        await vi.advanceTimersByTimeAsync(1);
        await settled;
        expect(getIframes()).toHaveLength(0);
        expect(pendingMessageListeners()).toBe(0);
    });

    it('does not reject once the logout succeeded', async () => {
        const logout = silentLogout(LOGOUT_URL, TIMEOUT);

        postFromLogoutPage({ type: 'logout-success' });
        await vi.advanceTimersByTimeAsync(TIMEOUT * 2);

        await expect(logout).resolves.toBeUndefined();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('ignores messages from other origins and other or empty messages', async () => {
        const logout = silentLogout(LOGOUT_URL, TIMEOUT);
        const settled = expect(logout).rejects.toThrow();

        postFromLogoutPage({ type: 'logout-success' }, 'https://evil.example.com');
        postFromLogoutPage({ type: 'oauth-success' });
        postFromLogoutPage(null);
        postFromLogoutPage(undefined);
        postFromLogoutPage({});
        postFromLogoutPage('logout-success');
        expect(getIframes()).toHaveLength(1);

        await vi.advanceTimersByTimeAsync(TIMEOUT);
        await settled;
    });

    it('ignores a logout success reported by a window other than its iframe', async () => {
        const logout = silentLogout(LOGOUT_URL, TIMEOUT);
        const settled = expect(logout).rejects.toThrow();

        postFromLogoutPage({ type: 'logout-success' }, window.location.origin, window);
        postFromLogoutPage({ type: 'logout-success' }, window.location.origin, null);
        expect(getIframes()).toHaveLength(1);

        await vi.advanceTimersByTimeAsync(TIMEOUT);
        await settled;
    });

    it('runs one logout at a time', async () => {
        const first = silentLogout(LOGOUT_URL, TIMEOUT);
        const others = [ silentLogout(LOGOUT_URL, TIMEOUT), silentLogout(LOGOUT_URL, TIMEOUT) ];

        expect(others).toEqual([ first, first ]);
        expect(getIframes()).toHaveLength(1);
        expect(pendingMessageListeners()).toBe(1);
        expect(vi.getTimerCount()).toBe(1);

        postFromLogoutPage({ type: 'logout-success' });

        await expect(first).resolves.toBeUndefined();
        expect(getIframes()).toHaveLength(0);
        expect(pendingMessageListeners()).toBe(0);
        expect(vi.getTimerCount()).toBe(0);

        // The next logout, e.g. after logging in again, starts afresh.
        const next = silentLogout(LOGOUT_URL, TIMEOUT);

        expect(next).not.toBe(first);
        expect(getIframes()).toHaveLength(1);
        next.catch(() => undefined);
    });

    it('starts a new logout after a failed one', async () => {
        const failed = silentLogout(LOGOUT_URL, TIMEOUT);
        const settled = expect(failed).rejects.toThrow();
        const failedWindow = getIframes()[0].contentWindow;

        await vi.advanceTimersByTimeAsync(TIMEOUT);
        await settled;

        const retry = silentLogout(LOGOUT_URL, TIMEOUT);

        expect(retry).not.toBe(failed);
        expect(getIframes()).toHaveLength(1);

        // A late report from the logout page of the failed attempt does not complete the retry.
        postFromLogoutPage({ type: 'logout-success' }, window.location.origin, failedWindow);
        expect(getIframes()).toHaveLength(1);

        postFromLogoutPage({ type: 'logout-success' });

        await expect(retry).resolves.toBeUndefined();
        expect(getIframes()).toHaveLength(0);
        expect(pendingMessageListeners()).toBe(0);
    });
});
