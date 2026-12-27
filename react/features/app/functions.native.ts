import { NativeModules } from 'react-native';

import { IStateful } from '../base/app/types';
import { toState } from '../base/redux/functions';
import { getServerURL } from '../base/settings/functions.native';
import { parseStandardURIString } from '../base/util/uri';

export * from './functions.any';

/**
 * Retrieves the default URL for the app. This can either come from a prop to
 * the root App component or be configured in the settings.
 *
 * The server may be deployed under a path (e.g. https://example.com/meet). The
 * last segment of a path is parsed as a room name unless a slash follows it, so
 * make sure that the path ends with one.
 *
 * @param {Function|Object} stateful - The redux store or {@code getState}
 * function.
 * @returns {string} - Default URL for the app.
 */
export function getDefaultURL(stateful: IStateful): string {
    const state = toState(stateful);
    const serverURL = getServerURL(state);
    const url = parseStandardURIString(serverURL);

    if (!url.host || url.pathname.endsWith('/')) {
        return serverURL;
    }

    url.pathname += '/';

    return url.toString();
}

/**
 * Returns application name.
 *
 * @returns {string} The application name.
 */
export function getName() {
    return NativeModules.AppInfo.name;
}

/**
 * Returns the path to the Jitsi Meet SDK bundle on iOS. On Android it will be
 * undefined.
 *
 * @returns {string|undefined}
 */
export function getSdkBundlePath() {
    return NativeModules.AppInfo.sdkBundlePath;
}
