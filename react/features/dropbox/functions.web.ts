import { Dropbox, DropboxAuth } from 'dropbox';
import { v4 as uuidv4 } from 'uuid';

import { IReduxState } from '../app/types';

/**
 * Executes the oauth flow.
 *
 * @param {string} authUrl - The URL to oauth service.
 * @param {string} redirectURI - The return URL, whose page posts the result back to us.
 * @returns {Promise<string>} - The URL with the authorization details.
 */
function authorize(authUrl: string, redirectURI: string): Promise<string> {
    const windowName = `oauth${uuidv4()}`;
    const redirectOrigin = new URL(redirectURI).origin;

    return new Promise((resolve, reject) => {
        // eslint-disable-next-line prefer-const
        let popup: Window | null = null;
        let closedCheckInterval: ReturnType<typeof setInterval> | undefined;

        const clearTimer = () => {
            if (closedCheckInterval !== undefined) {
                clearInterval(closedCheckInterval);
                closedCheckInterval = undefined;
            }
        };

        const handleAuth = ({ data, origin, source }: MessageEvent) => {
            if (source === popup
                    && origin === redirectOrigin
                    && data?.type === 'dropbox-login'
                    && data.windowName === windowName) {
                if (popup) {
                    popup.close();
                }
                clearTimer();
                window.removeEventListener('message', handleAuth);
                resolve(data.url);
            }
        };

        const cleanup = () => {
            clearTimer();
            window.removeEventListener('message', handleAuth);
        };

        window.addEventListener('message', handleAuth);
        popup = window.open(authUrl, windowName);

        if (!popup) {
            cleanup();
            reject(new Error('Dropbox authorization popup was blocked'));

            return;
        }

        closedCheckInterval = setInterval(() => {
            if (popup?.closed) {
                cleanup();
                reject(new Error('Dropbox authorization popup was closed'));
            }
        }, 500);
    });
}

/**
 * Returns the token's expiry date as UNIX timestamp.
 *
 * @param {number} expiresIn - The seconds in which the token expires.
 * @returns {number} - The timestamp value for the expiry date.
 */
function getTokenExpiresAtTimestamp(expiresIn: number) {
    return new Date(Date.now() + (expiresIn * 1000)).getTime();
}

/**
 * Action to authorize the Jitsi Recording app in dropbox.
 *
 * @param {string} appKey - The Jitsi Recorder dropbox app key.
 * @param {string} redirectURI - The return URL.
 * @returns {Promise<Object>}
 */
export function _authorizeDropbox(
        appKey: string,
        redirectURI: string
): Promise<any> {
    const dropbox = new DropboxAuth({ clientId: appKey });

    return dropbox.getAuthenticationUrl(redirectURI, undefined, 'code', 'offline', undefined, undefined, true)

        // @ts-ignore
        .then(authUrl => authorize(authUrl, redirectURI))
        .then(returnUrl => {
            const params = new URLSearchParams(new URL(returnUrl).search);
            const error = params.get('error');
            const code = params.get('code');

            if (error || !code) {
                throw new Error(params.get('error_description') ?? error ?? 'Missing authorization code');
            }

            return dropbox.getAccessTokenFromCode(redirectURI, code);
        })
        .then((resp: any) => {
            return {
                token: resp.result.access_token,
                rToken: resp.result.refresh_token,
                expireDate: getTokenExpiresAtTimestamp(resp.result.expires_in)
            };
        });
}


/**
 * Gets a new access token based on the refresh token.
 *
 * @param {string} appKey - The dropbox appKey.
 * @param {string} rToken - The refresh token.
 * @returns {Promise}
 */
export function getNewAccessToken(appKey: string, rToken: string) {
    const dropbox = new DropboxAuth({ clientId: appKey });

    dropbox.setRefreshToken(rToken);

    return dropbox.refreshAccessToken() // @ts-ignore
        .then(() => {
            return {
                token: dropbox.getAccessToken(),
                rToken: dropbox.getRefreshToken(),
                expireDate: dropbox.getAccessTokenExpiresAt().getTime()
            };
        });
}

/**
 * Returns the display name for the current dropbox account.
 *
 * @param {string} token - The dropbox access token.
 * @param {string} appKey - The Jitsi Recorder dropbox app key.
 * @returns {Promise<string>}
 */
export function getDisplayName(token: string, appKey: string) {
    const dropboxAPI = new Dropbox({
        accessToken: token,
        clientId: appKey
    });

    return (
        dropboxAPI.usersGetCurrentAccount()
            .then(account => account.result.name.display_name));
}

/**
 * Returns information about the space usage for the current dropbox account.
 *
 * @param {string} token - The dropbox access token.
 * @param {string} appKey - The Jitsi Recorder dropbox app key.
 * @returns {Promise<Object>}
 */
export function getSpaceUsage(token: string, appKey: string) {
    const dropboxAPI = new Dropbox({
        accessToken: token,
        clientId: appKey
    });

    return dropboxAPI.usersGetSpaceUsage().then(space => {
        const { allocation, used } = space.result;

        // @ts-ignore
        const { allocated } = allocation;

        return {
            allocated,
            used
        };
    });
}

/**
 * Returns <tt>true</tt> if the dropbox features is enabled and <tt>false</tt>
 * otherwise.
 *
 * @param {Object} state - The redux state.
 * @returns {boolean}
 */
export function isEnabled(state: IReduxState) {
    const { dropbox = { appKey: undefined } } = state['features/base/config'];

    return typeof dropbox.appKey === 'string';
}
