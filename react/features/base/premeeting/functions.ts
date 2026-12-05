import { IReduxState } from '../../app/types';

import { PRE_CALL_TEST_PROBLEM } from './constants';


/**
 * Returns the network problem that the pre-call connectivity check found, if any: either nothing connected through
 * the TURN servers, or only TCP did.
 *
 * @param {Object} state - The state of the app.
 * @returns {string | undefined} One of {@code PRE_CALL_TEST_PROBLEM}, or undefined when there is no problem.
 */
export function getPreCallTestProblem(state: IReduxState): string | undefined {
    const { result } = state['features/base/premeeting'].preCallTestState;

    if (!result) {
        return undefined;
    }

    if (!result.connected) {
        return PRE_CALL_TEST_PROBLEM.BLOCKED;
    }

    return result.relayProtocol === 'tcp' ? PRE_CALL_TEST_PROBLEM.UDP_BLOCKED : undefined;
}

/**
 * Selector for determining if the pre-call test is enabled.
 *
 * @param {Object} state - The state of the app.
 * @returns {boolean}
 */
export function isPreCallTestEnabled(state: IReduxState): boolean {
    const { prejoinConfig } = state['features/base/config'];

    return prejoinConfig?.preCallTestEnabled ?? false;
}

/**
 * Selector for retrieving the pre-call test ICE URL.
 *
 * @param {Object} state - The state of the app.
 * @returns {string | undefined}
 */
export function getPreCallICEUrl(state: IReduxState): string | undefined {
    const { prejoinConfig } = state['features/base/config'];

    return prejoinConfig?.preCallTestICEUrl;
}

/**
 * Selector for retrieving the page with a full network test, linked when the pre-call test finds a problem.
 *
 * @param {Object} state - The state of the app.
 * @returns {string | undefined}
 */
export function getPreCallTestHelpUrl(state: IReduxState): string | undefined {
    const { prejoinConfig } = state['features/base/config'];

    return prejoinConfig?.preCallTestHelpUrl;
}
