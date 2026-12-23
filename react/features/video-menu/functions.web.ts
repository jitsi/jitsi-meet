import { IReduxState } from '../app/types';
import { isIosMobileBrowser } from '../base/environment/utils';
import { getAllowedAgentIds, isVoiceAgentBlockedByE2EE } from '../voice-agents/functions';

/**
 * Whether a voice agent's context menu has anything in it. Its only item is the volume slider, which needs an agent
 * the local participant hears, and is never offered with startSilent or on iOS, which has no volume control.
 *
 * @param {IReduxState} state - The redux state.
 * @param {string} [agentId] - The agent id.
 * @returns {boolean}
 */
export function hasVoiceAgentMenuItems(state: IReduxState, agentId?: string): boolean {
    return Boolean(agentId && getAllowedAgentIds(state).includes(agentId))
        && !isVoiceAgentBlockedByE2EE(state)
        && !state['features/base/config'].startSilent
        && !isIosMobileBrowser();
}
