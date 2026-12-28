import { SET_LAST_N } from './actionTypes';

/**
 * Sets the last-n, i.e., the number of remote videos to be requested from the bridge for the conference.
 *
 * @param {number} lastN - The number of remote videos to be requested.
 * @param {boolean} userSelected - Whether the user selected this limit with the video quality slider.
 * @returns {{
 *     type: SET_LAST_N,
 *     lastN: number,
 *     userSelected: boolean
 * }}
 */
export function setLastN(lastN: number, userSelected = false) {
    return {
        type: SET_LAST_N,
        lastN,
        userSelected
    };
}
