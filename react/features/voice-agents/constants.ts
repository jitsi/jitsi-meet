import { VoiceAgentStatus } from './types';

/**
 * How long an agent is shown as speaking after its last sound: the status is text, which would flicker between words.
 */
export const VOICE_AGENT_SPEAKING_HOLD_MS = 1000;

/**
 * The translation key of the text shown for each agent status.
 */
export const VOICE_AGENT_STATUS_LABELS: Record<VoiceAgentStatus, string> = {
    idle: 'voiceAgents.thumbnailTooltip',
    notAllowed: 'voiceAgents.status.notAllowed',
    speaking: 'voiceAgents.status.speaking',
    unavailable: 'voiceAgents.status.unavailable'
};
