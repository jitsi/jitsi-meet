import { IReduxState } from '../app/types';
import { getCurrentConference } from '../base/conference/functions';
import { isAnyDialogOpen } from '../base/dialog/functions';
import { getParticipantById, isVoiceAgentParticipant } from '../base/participants/functions';
import { isE2EEOnInMeeting } from '../e2ee/functions';
import { iAmVisitor } from '../visitors/functions';

import { IVoiceAgent, IVoiceAgents } from './types';

/**
 * Keys that must never be used as object keys, since assigning them can pollute the prototype chain.
 * Agent ids come from room metadata (server-controlled, but treated as untrusted at this boundary).
 */
const UNSAFE_KEYS = new Set([ '__proto__', 'constructor', 'prototype' ]);

/** Reserved id namespace for agents; requiring it stops a metadata id shadowing a real participant. */
const AGENT_ID_PREFIX = 'agent-';

/**
 * Whether an agent id is safe to mirror: it must be in the reserved `agent-` namespace and not a
 * prototype-pollution key.
 *
 * @param {string} agentId - The agent id.
 * @returns {boolean}
 */
export function isSafeAgentId(agentId: string): boolean {
    return agentId.startsWith(AGENT_ID_PREFIX) && !UNSAFE_KEYS.has(agentId);
}

/**
 * Drops any prototype-pollution-prone keys from an agents map before it is stored or acted on.
 *
 * @param {IVoiceAgents} agents - The agents map from metadata.
 * @returns {IVoiceAgents}
 */
export function sanitizeAgents(agents: IVoiceAgents): IVoiceAgents {
    const safe: IVoiceAgents = {};

    for (const [ agentId, agent ] of Object.entries(agents)) {
        if (isSafeAgentId(agentId)) {
            safe[agentId] = agent;
        }
    }

    return safe;
}

/**
 * Whether a voice agent is present in the room: its media leg is up (state `active`). While it is being
 * provisioned it is not shown, so an agent whose allocation fails never joins the roster or fires the join and
 * leave notifications. A missing state (older deployments) counts as present.
 *
 * @param {IVoiceAgent} agent - The agent.
 * @returns {boolean}
 */
export function isVoiceAgentPresent(agent: IVoiceAgent): boolean {
    return agent.state === undefined || agent.state === 'active';
}

/**
 * Keeps only the agents that are present in the room (see {@link isVoiceAgentPresent}).
 *
 * @param {IVoiceAgents} agents - The agents map from metadata.
 * @returns {IVoiceAgents}
 */
export function pickPresentAgents(agents: IVoiceAgents): IVoiceAgents {
    const present: IVoiceAgents = {};

    for (const [ agentId, agent ] of Object.entries(agents)) {
        if (isVoiceAgentPresent(agent)) {
            present[agentId] = agent;
        }
    }

    return present;
}

/**
 * Whether receiving a voice agent's media requires an explicit user consent. Defaults to false, so every
 * participant is subscribed automatically; a deployment can ask first with `config.voiceAgents.requireConsent: true`.
 *
 * @param {IReduxState} state - The redux state.
 * @returns {boolean}
 */
export function isVoiceAgentConsentRequired(state: IReduxState): boolean {
    return state['features/base/config'].voiceAgents?.requireConsent === true;
}

/**
 * Whether anyone in the meeting has end-to-end encryption on. Agents cannot take part then: the bridge would hand
 * them ciphertext, and the audio they inject is not encrypted with the meeting's keys.
 *
 * @param {IReduxState} state - The redux state.
 * @returns {boolean}
 */
export function isVoiceAgentBlockedByE2EE(state: IReduxState): boolean {
    return isE2EEOnInMeeting(state);
}

/**
 * Whether the local participant must be asked before an agent may hear them. Recorders and visitors are
 * never exported and simply receive the agent, so they are not asked.
 *
 * @param {IReduxState} state - The redux state.
 * @returns {boolean}
 */
export function shouldAskForVoiceAgentConsent(state: IReduxState): boolean {
    return isVoiceAgentConsentRequired(state)
        && !state['features/base/config'].iAmRecorder
        && !iAmVisitor(state);
}

/**
 * The ids of the present agents the local participant has allowed to hear them.
 *
 * @param {IReduxState} state - The redux state.
 * @returns {Array<string>}
 */
export function getAllowedAgentIds(state: IReduxState): string[] {
    const { agents, consent } = state['features/voice-agents'];

    return Object.keys(agents).filter(agentId => consent[agentId] === true);
}

/**
 * A present agent the local participant has not allowed yet, if any (the one the meeting label offers to
 * decide about).
 *
 * @param {IReduxState} state - The redux state.
 * @returns {string|undefined}
 */
export function getVoiceAgentAwaitingConsent(state: IReduxState): string | undefined {
    if (isVoiceAgentBlockedByE2EE(state)) {
        return undefined;
    }
    const { agents, consent } = state['features/voice-agents'];

    return Object.keys(agents).find(agentId => consent[agentId] !== true);
}

/**
 * The agent to ask for consent now, if any: one agent at a time, and only while no other dialog is open, because
 * opening over one (e.g. recording consent) would replace it and this decision would then release its mute.
 *
 * @param {IReduxState} state - The redux state.
 * @returns {string|undefined}
 */
export function getNextVoiceAgentConsentRequest(state: IReduxState): string | undefined {
    if (!getCurrentConference(state)
            || !shouldAskForVoiceAgentConsent(state)
            || isVoiceAgentBlockedByE2EE(state)
            || isAnyDialogOpen(state)) {
        return undefined;
    }
    const { agents, consent } = state['features/voice-agents'];

    return Object.keys(agents).find(agentId => consent[agentId] === undefined);
}

/**
 * The agents to ask about again: the local participant allowed them when they did not read the chat, and they do
 * now. Decisions are kept over a reconnect, and an agent can be invited again in the meantime.
 *
 * @param {IReduxState} state - The redux state.
 * @param {IVoiceAgents} agents - The present agents from the updated room metadata.
 * @returns {Array<string>}
 */
export function getVoiceAgentsToAskAgain(state: IReduxState, agents: IVoiceAgents): string[] {
    if (!shouldAskForVoiceAgentConsent(state)) {
        return [];
    }
    const { agents: known, consent } = state['features/voice-agents'];

    return Object.keys(agents).filter(agentId => consent[agentId] === true
        && agents[agentId].chat === true && known[agentId]?.chat !== true);
}

/**
 * The text of the consent dialog: what the participant agrees to, and that they are muted until then.
 *
 * @param {IVoiceAgent|undefined} agent - The agent asking for consent.
 * @param {boolean} [forcedMute] - Whether the request muted the participant.
 * @returns {string} The translation key.
 */
export function getConsentDescriptionKey(agent?: IVoiceAgent, forcedMute?: boolean): string {
    if (agent?.chat === true) {
        return forcedMute ? 'voiceAgents.consentDescriptionChatMuted' : 'voiceAgents.consentDescriptionChat';
    }

    return forcedMute ? 'voiceAgents.consentDescriptionMuted' : 'voiceAgents.consentDescription';
}

/**
 * An agent's entry in the room metadata. Unlike this feature's state it has the agents that are not active yet, and
 * those can already write in the chat.
 *
 * @param {IReduxState} state - The redux state.
 * @param {string} [agentId] - The agent id.
 * @returns {Object|undefined}
 */
function getAgentMetadata(state: IReduxState, agentId?: string) {
    return agentId && isSafeAgentId(agentId)
        ? state['features/base/conference'].metadata?.agents?.[agentId]
        : undefined;
}

/**
 * The display name of the voice agent with this id, whether or not the local participant allowed it.
 *
 * @param {IReduxState} state - The redux state.
 * @param {string} [agentId] - The agent id.
 * @returns {string|undefined} Undefined when no agent in the room has this id.
 */
export function getVoiceAgentDisplayName(state: IReduxState, agentId?: string): string | undefined {
    return getAgentMetadata(state, agentId)?.displayName;
}

/**
 * Whether a chat message in the room was written by a voice agent. Everyone gets those, also the participants who
 * did not allow the agent and have no roster entry for it.
 *
 * @param {IReduxState} state - The redux state.
 * @param {string} [senderId] - The id the message came from.
 * @param {string} [source] - What the server says about the author of a message from the room's history.
 * @returns {boolean}
 */
export function isVoiceAgentMessage(state: IReduxState, senderId?: string, source?: string): boolean {
    if (!senderId || !isSafeAgentId(senderId)) {
        return false;
    }
    const participant = getParticipantById(state, senderId);

    // A deployment that does not check the ids lets a participant take one like an agent's.
    if (participant && !isVoiceAgentParticipant(participant)) {
        return false;
    }

    return source ? source === 'agent' : Boolean(getAgentMetadata(state, senderId));
}

/**
 * The source names of the voice agents the local participant currently receives: agents still present
 * in the room whose consent decision is 'allowed'.
 *
 * @param {IReduxState} state - The redux state.
 * @returns {Array<string>}
 */
export function getConsentedAgentSourceNames(state: IReduxState): string[] {
    const { agents, consent } = state['features/voice-agents'];
    const sourceNames: string[] = [];

    for (const [ agentId, agent ] of Object.entries(agents)) {
        if (consent[agentId] && agent.sourceName) {
            sourceNames.push(agent.sourceName);
        }
    }

    return sourceNames;
}
