import { IStateful } from '../base/app/types';
import { toState } from '../base/redux/functions';
import { MAX_ACTIVE_PARTICIPANTS } from '../filmstrip/constants';
import { IFilmstripState } from '../filmstrip/reducer';

export type IPinnedStageParticipant = IFilmstripState['activeParticipants'][number];

/**
 * Parses and validates an incoming Follow Me {@code pinnedStageParticipants} attribute.
 *
 * @param {unknown} value - The incoming attribute value.
 * @returns {IPinnedStageParticipant[]|undefined} - A valid array of stage participant entries, or undefined if invalid.
 */
export function parsePinnedStageParticipants(value: unknown): IPinnedStageParticipant[] | undefined {
    if (typeof value !== 'string') {
        return undefined;
    }

    let parsed: unknown;

    try {
        parsed = JSON.parse(value);
    } catch {
        return undefined;
    }

    if (!Array.isArray(parsed)) {
        return undefined;
    }

    const isValid = parsed.every(
        item => Boolean(item)
            && typeof item === 'object'
            && typeof item.participantId === 'string'
            && item.participantId.length > 0
    );

    return isValid ? parsed as IPinnedStageParticipant[] : undefined;
}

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
