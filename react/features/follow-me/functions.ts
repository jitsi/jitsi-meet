import { IStateful } from '../base/app/types';
import { toState } from '../base/redux/functions';
import { MAX_ACTIVE_PARTICIPANTS } from '../filmstrip/constants';

/**
 * Parses and validates an incoming Follow Me {@code maxStageParticipants} attribute.
 *
 * @param {unknown} value - The incoming attribute value.
 * @returns {number|undefined} - A valid integer in {@code [1, MAX_ACTIVE_PARTICIPANTS]}, or undefined if invalid.
 */
export function parseMaxStageParticipants(value: unknown): number | undefined {
    if (typeof value !== 'number' && typeof value !== 'string') {
        return undefined;
    }

    if (typeof value === 'string' && value.trim() === '') {
        return undefined;
    }

    const parsed = Number(value);

    if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_ACTIVE_PARTICIPANTS) {
        return undefined;
    }

    return parsed;
}

/**
 * Returns true if follow me is active and false otherwise.
 *
 * @param {Object|Function} stateful - Object or function that can be resolved
 * to the Redux state.
 * @returns {boolean} - True if follow me is active and false otherwise.
 */
export function isFollowMeActive(stateful: IStateful) {
    const state = toState(stateful);

    return Boolean(state['features/follow-me'].moderator);
}

/**
 * Returns true if follow me is active only for the recorder and false otherwise.
 *
 * @param {Object|Function} stateful - Object or function that can be resolved
 * to the Redux state.
 * @returns {boolean} - True if follow me is active and false otherwise.
 */
export function isFollowMeRecorderActive(stateful: IStateful) {
    const state = toState(stateful);

    return Boolean(state['features/follow-me'].recorder);
}
