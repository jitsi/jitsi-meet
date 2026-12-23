import { IStateful } from '../base/app/types';
import { toState } from '../base/redux/functions';

const ETHERPAD_OPTIONS = {
    showControls: 'true',
    showChat: 'false',
    showLineNumbers: 'true',
    useMonospaceFont: 'false'
};

/**
 * Retrieves the current sahred document URL.
 *
 * @param {Function|Object} stateful - The redux store or {@code getState} function.
 * @returns {?string} - Current shared document URL or undefined.
 */
export function getSharedDocumentUrl(stateful: IStateful) {
    const state = toState(stateful);
    const { documentUrl } = state['features/etherpad'];
    const { displayName } = state['features/base/settings'];

    if (!documentUrl) {
        return undefined;
    }

    const url = new URL(documentUrl);

    for (const [ key, value ] of Object.entries(ETHERPAD_OPTIONS)) {
        if (!url.searchParams.has(key)) {
            url.searchParams.set(key, value);
        }
    }

    if (displayName) {
        url.searchParams.set('userName', displayName);
    }

    return url.toString();
}
