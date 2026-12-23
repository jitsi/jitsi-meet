import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { FakeParticipant, IParticipant } from '../base/participants/types';

import {
    getAllowedAgentIds,
    getConsentDescriptionKey,
    getConsentedAgentSourceNames,
    getNextVoiceAgentConsentRequest,
    getVoiceAgentAwaitingConsent,
    getVoiceAgentDisplayName,
    getVoiceAgentsToAskAgain,
    isSafeAgentId,
    isVoiceAgentBlockedByE2EE,
    isVoiceAgentConsentRequired,
    isVoiceAgentMessage,
    isVoiceAgentPresent,
    pickPresentAgents,
    sanitizeAgents,
    shouldAskForVoiceAgentConsent
} from './functions';
import { VoiceAgentState } from './types';

const { getCurrentConferenceMock } = vi.hoisted(() => ({
    getCurrentConferenceMock: vi.fn()
}));

const { isAnyDialogOpenMock } = vi.hoisted(() => ({
    isAnyDialogOpenMock: vi.fn()
}));

const { isE2EEOnInMeetingMock } = vi.hoisted(() => ({
    isE2EEOnInMeetingMock: vi.fn()
}));

const { iAmVisitorMock } = vi.hoisted(() => ({
    iAmVisitorMock: vi.fn()
}));

vi.mock('../base/conference/functions', () => ({
    getCurrentConference: getCurrentConferenceMock
}));

vi.mock('../base/dialog/functions', () => ({
    isAnyDialogOpen: isAnyDialogOpenMock
}));

vi.mock('../base/participants/functions', () => ({
    getParticipantById: (state: IReduxState, id: string) => state['features/base/participants'].remote.get(id),
    isVoiceAgentParticipant: (participant?: IParticipant) => participant?.fakeParticipant === FakeParticipant.Agent
}));

vi.mock('../e2ee/functions', () => ({
    isE2EEOnInMeeting: isE2EEOnInMeetingMock
}));

vi.mock('../visitors/functions', () => ({
    iAmVisitor: iAmVisitorMock
}));

interface IAgent {
    chat?: boolean;
    displayName?: string;
    sourceName?: string;
    state?: VoiceAgentState;
}

interface IStateOverrides {
    agents?: Record<string, IAgent>;
    conference?: { conference?: { isE2EEOnInMeeting?: () => boolean; }; };
    config?: { iAmRecorder?: boolean; voiceAgents?: { requireConsent?: boolean; }; };
    consent?: Record<string, boolean | undefined>;
    dialogOpen?: boolean;
    isVisitor?: boolean;
    metadata?: { agents?: Record<string, IAgent>; };
    participants?: IParticipant[];
}

function makeState(overrides: IStateOverrides = {}): IReduxState {
    const {
        agents = {},
        consent = {},
        config = {},
        conference = {},
        isVisitor = false,
        dialogOpen = false,
        metadata,
        participants = []
    } = overrides;

    return {
        'features/voice-agents': {
            agents,
            consent
        },
        'features/base/config': {
            voiceAgents: config.voiceAgents ?? {},
            iAmRecorder: config.iAmRecorder ?? false
        },
        'features/base/conference': { ...conference, metadata },
        'features/base/participants': { remote: new Map(participants.map(p => [ p.id, p ])) },
        'features/visitors': { isVisitor },
        'features/base/dialog': { isOpen: dialogOpen }
    } as unknown as IReduxState;
}

describe('Voice Agents Functions Unit Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // Default mock values
        isE2EEOnInMeetingMock.mockReturnValue(false);
        iAmVisitorMock.mockReturnValue(false);
        getCurrentConferenceMock.mockReturnValue({} as any);
        isAnyDialogOpenMock.mockReturnValue(false);
    });

    describe('isSafeAgentId', () => {
        it('returns true for valid agent id with prefix', () => {
            expect(isSafeAgentId('agent-1')).toBe(true);
            expect(isSafeAgentId('agent-abc')).toBe(true);
            expect(isSafeAgentId('agent-abc-123')).toBe(true);
        });

        it('returns false for id without prefix', () => {
            expect(isSafeAgentId('agent')).toBe(false);
            expect(isSafeAgentId('1')).toBe(false);
            expect(isSafeAgentId('')).toBe(false);
        });

        it('returns false for prototype pollution keys', () => {
            expect(isSafeAgentId('__proto__')).toBe(false);
            expect(isSafeAgentId('constructor')).toBe(false);
            expect(isSafeAgentId('prototype')).toBe(false);
        });

        it('returns true for prefix with unsafe substring (only exact matches checked)', () => {
            expect(isSafeAgentId('agent-__proto__')).toBe(true);
        });
    });

    describe('sanitizeAgents', () => {
        it('keeps valid agents', () => {
            const agents = {
                'agent-1': { sourceName: 'agent-1-a0', state: 'active' as VoiceAgentState },
                'agent-2': { sourceName: 'agent-2-a0', state: 'provisioning' as VoiceAgentState }
            };

            const result = sanitizeAgents(agents);

            expect(result).toEqual(agents);
        });

        it('removes unsafe keys', () => {
            const agents = {
                'agent-1': { sourceName: 'agent-1-a0' },
                ['__proto__']: { sourceName: 'invalid' },
                'constructor': { sourceName: 'invalid2' }
            };

            const result = sanitizeAgents(agents);

            expect(result).toEqual({ 'agent-1': { sourceName: 'agent-1-a0' } });
        });

        it('removes agents without prefix', () => {
            const agents = {
                'agent-1': { sourceName: 'agent-1-a0' },
                'invalid-agent': { sourceName: 'invalid-a0' }
            };

            const result = sanitizeAgents(agents);

            expect(result).toEqual({ 'agent-1': { sourceName: 'agent-1-a0' } });
        });

        it('returns empty object for empty input', () => {
            expect(sanitizeAgents({})).toEqual({});
        });
    });

    describe('isVoiceAgentPresent', () => {
        it('returns true when state is active', () => {
            expect(isVoiceAgentPresent({ state: 'active' })).toBe(true);
        });

        it('returns true when state is undefined (older deployments)', () => {
            expect(isVoiceAgentPresent({})).toBe(true);
            expect(isVoiceAgentPresent({ state: undefined })).toBe(true);
        });

        it('returns false for non-active states', () => {
            expect(isVoiceAgentPresent({ state: 'provisioning' })).toBe(false);
            expect(isVoiceAgentPresent({ state: 'connecting' })).toBe(false);
            expect(isVoiceAgentPresent({ state: 'failed' })).toBe(false);
            expect(isVoiceAgentPresent({ state: 'ended' })).toBe(false);
        });
    });

    describe('pickPresentAgents', () => {
        it('keeps only present agents', () => {
            const agents = {
                'agent-1': { state: 'active' as VoiceAgentState },
                'agent-2': { state: 'provisioning' as VoiceAgentState },
                'agent-3': { state: 'active' as VoiceAgentState }
            };

            const result = pickPresentAgents(agents);

            expect(result).toEqual({
                'agent-1': { state: 'active' },
                'agent-3': { state: 'active' }
            });
        });

        it('returns empty when no agents present', () => {
            const agents = {
                'agent-1': { state: 'provisioning' as VoiceAgentState },
                'agent-2': { state: 'failed' as VoiceAgentState }
            };

            expect(pickPresentAgents(agents)).toEqual({});
        });
    });

    describe('isVoiceAgentConsentRequired', () => {
        it('returns false when config undefined', () => {
            const state = makeState({ config: undefined });

            expect(isVoiceAgentConsentRequired(state)).toBe(false);
        });

        it('returns false when voiceAgents config not set', () => {
            const state = makeState({ config: {} });

            expect(isVoiceAgentConsentRequired(state)).toBe(false);
        });

        it('returns false when requireConsent is false', () => {
            const state = makeState({ config: { voiceAgents: { requireConsent: false } } });

            expect(isVoiceAgentConsentRequired(state)).toBe(false);
        });

        it('returns true when requireConsent is true', () => {
            const state = makeState({ config: { voiceAgents: { requireConsent: true } } });

            expect(isVoiceAgentConsentRequired(state)).toBe(true);
        });
    });

    describe('isVoiceAgentBlockedByE2EE', () => {
        it('returns true when E2EE is on', () => {
            const state = makeState();

            isE2EEOnInMeetingMock.mockReturnValue(true);
            expect(isVoiceAgentBlockedByE2EE(state)).toBe(true);
        });

        it('returns false when E2EE is off', () => {
            const state = makeState();

            isE2EEOnInMeetingMock.mockReturnValue(false);
            expect(isVoiceAgentBlockedByE2EE(state)).toBe(false);
        });
    });

    describe('shouldAskForVoiceAgentConsent', () => {
        it('returns false when consent not required', () => {
            const state = makeState({ config: { voiceAgents: { requireConsent: false } } });

            expect(shouldAskForVoiceAgentConsent(state)).toBe(false);
        });

        it('returns false when recorder', () => {
            const state = makeState({
                config: { voiceAgents: { requireConsent: true }, iAmRecorder: true }
            });

            expect(shouldAskForVoiceAgentConsent(state)).toBe(false);
        });

        it('returns false when visitor', () => {
            const state = makeState({
                config: { voiceAgents: { requireConsent: true } },
                isVisitor: true
            });

            iAmVisitorMock.mockReturnValue(true);
            expect(shouldAskForVoiceAgentConsent(state)).toBe(false);
        });

        it('returns true when consent required and not recorder/visitor', () => {
            const state = makeState({
                config: { voiceAgents: { requireConsent: true } }
            });

            iAmVisitorMock.mockReturnValue(false);
            expect(shouldAskForVoiceAgentConsent(state)).toBe(true);
        });
    });

    describe('getAllowedAgentIds', () => {
        it('returns empty array when no agents', () => {
            const state = makeState({ agents: {}, consent: {} });

            expect(getAllowedAgentIds(state)).toEqual([]);
        });

        it('returns only agents with consent true', () => {
            const state = makeState({
                agents: { 'agent-1': {}, 'agent-2': {}, 'agent-3': {} },
                consent: { 'agent-1': true, 'agent-2': false }
            });

            expect(getAllowedAgentIds(state)).toEqual([ 'agent-1' ]);
        });

        it('returns empty when no consent given', () => {
            const state = makeState({
                agents: { 'agent-1': {}, 'agent-2': {} },
                consent: { 'agent-1': false, 'agent-2': false }
            });

            expect(getAllowedAgentIds(state)).toEqual([]);
        });
    });

    describe('getConsentedAgentSourceNames', () => {
        it('returns empty array when no agents', () => {
            const state = makeState({ agents: {}, consent: {} });

            expect(getConsentedAgentSourceNames(state)).toEqual([]);
        });

        it('returns source names for consented agents', () => {
            const state = makeState({
                agents: {
                    'agent-1': { sourceName: 'agent-1-a0' },
                    'agent-2': { sourceName: 'agent-2-a0' }
                },
                consent: { 'agent-1': true, 'agent-2': true }
            });

            expect(getConsentedAgentSourceNames(state)).toEqual([ 'agent-1-a0', 'agent-2-a0' ]);
        });

        it('excludes agents without consent', () => {
            const state = makeState({
                agents: {
                    'agent-1': { sourceName: 'agent-1-a0' },
                    'agent-2': { sourceName: 'agent-2-a0' }
                },
                consent: { 'agent-1': true, 'agent-2': false }
            });

            expect(getConsentedAgentSourceNames(state)).toEqual([ 'agent-1-a0' ]);
        });

        it('excludes agents without sourceName', () => {
            const state = makeState({
                agents: { 'agent-1': { sourceName: 'agent-1-a0' }, 'agent-2': {} },
                consent: { 'agent-1': true, 'agent-2': true }
            });

            expect(getConsentedAgentSourceNames(state)).toEqual([ 'agent-1-a0' ]);
        });
    });

    describe('getVoiceAgentAwaitingConsent', () => {
        it('returns undefined when blocked by E2EE', () => {
            const state = makeState({ agents: { 'agent-1': {} }, consent: {} });

            isE2EEOnInMeetingMock.mockReturnValue(true);
            expect(getVoiceAgentAwaitingConsent(state)).toBeUndefined();
        });

        it('returns undefined when no agents', () => {
            const state = makeState({ agents: {}, consent: {} });

            expect(getVoiceAgentAwaitingConsent(state)).toBeUndefined();
        });

        it('returns undefined when all agents have consent', () => {
            const state = makeState({
                agents: { 'agent-1': {}, 'agent-2': {} },
                consent: { 'agent-1': true, 'agent-2': true }
            });

            expect(getVoiceAgentAwaitingConsent(state)).toBeUndefined();
        });

        it('returns first agent without consent', () => {
            const state = makeState({
                agents: { 'agent-1': {}, 'agent-2': {} },
                consent: { 'agent-1': true }
            });

            expect(getVoiceAgentAwaitingConsent(state)).toBe('agent-2');
        });

        it('returns agent with undefined consent', () => {
            const state = makeState({
                agents: { 'agent-1': {}, 'agent-2': {} },
                consent: { 'agent-1': true, 'agent-2': undefined }
            });

            expect(getVoiceAgentAwaitingConsent(state)).toBe('agent-2');
        });

        it('returns agent with declined consent (false)', () => {
            const state = makeState({
                agents: { 'agent-1': {}, 'agent-2': {} },
                consent: { 'agent-1': true, 'agent-2': false }
            });

            // getVoiceAgentAwaitingConsent should still return agent-2 because consent is not true
            expect(getVoiceAgentAwaitingConsent(state)).toBe('agent-2');
        });
    });

    describe('getNextVoiceAgentConsentRequest', () => {
        it('returns undefined when no conference', () => {
            const state = makeState({
                agents: { 'agent-1': {} },
                consent: { 'agent-1': undefined },
                config: { voiceAgents: { requireConsent: true } }
            });

            getCurrentConferenceMock.mockReturnValue(undefined);

            expect(getNextVoiceAgentConsentRequest(state)).toBeUndefined();
        });

        it('returns undefined when consent not required', () => {
            const state = makeState({
                agents: { 'agent-1': {} },
                consent: { 'agent-1': undefined },
                config: { voiceAgents: { requireConsent: false } }
            });

            expect(getNextVoiceAgentConsentRequest(state)).toBeUndefined();
        });

        it('returns undefined when E2EE is on', () => {
            const state = makeState({
                agents: { 'agent-1': {} },
                consent: { 'agent-1': undefined },
                config: { voiceAgents: { requireConsent: true } }
            });

            isE2EEOnInMeetingMock.mockReturnValue(true);

            expect(getNextVoiceAgentConsentRequest(state)).toBeUndefined();
        });

        it('returns undefined when dialog is open', () => {
            const state = makeState({
                agents: { 'agent-1': {} },
                consent: { 'agent-1': undefined },
                config: { voiceAgents: { requireConsent: true } },
                dialogOpen: true
            });

            isAnyDialogOpenMock.mockReturnValue(true);

            expect(getNextVoiceAgentConsentRequest(state)).toBeUndefined();
        });

        it('returns undefined when recorder', () => {
            const state = makeState({
                agents: { 'agent-1': {} },
                consent: { 'agent-1': undefined },
                config: { voiceAgents: { requireConsent: true }, iAmRecorder: true }
            });

            expect(getNextVoiceAgentConsentRequest(state)).toBeUndefined();
        });

        it('returns undefined when visitor', () => {
            const state = makeState({
                agents: { 'agent-1': {} },
                consent: { 'agent-1': undefined },
                config: { voiceAgents: { requireConsent: true } },
                isVisitor: true
            });

            iAmVisitorMock.mockReturnValue(true);

            expect(getNextVoiceAgentConsentRequest(state)).toBeUndefined();
        });

        it('returns agent with undefined consent', () => {
            const state = makeState({
                agents: { 'agent-1': {} },
                consent: { 'agent-1': undefined },
                config: { voiceAgents: { requireConsent: true } }
            });

            expect(getNextVoiceAgentConsentRequest(state)).toBe('agent-1');
        });

        it('returns first agent with undefined consent', () => {
            const state = makeState({
                agents: { 'agent-1': {}, 'agent-2': {}, 'agent-3': {} },
                consent: { 'agent-1': true, 'agent-2': undefined },
                config: { voiceAgents: { requireConsent: true } }
            });

            expect(getNextVoiceAgentConsentRequest(state)).toBe('agent-2');
        });

        it('returns undefined when all agents have consent', () => {
            const state = makeState({
                agents: { 'agent-1': {}, 'agent-2': {} },
                consent: { 'agent-1': true, 'agent-2': true },
                config: { voiceAgents: { requireConsent: true } }
            });

            expect(getNextVoiceAgentConsentRequest(state)).toBeUndefined();
        });

        it('returns undefined when agent declined consent (false)', () => {
            const state = makeState({
                agents: { 'agent-1': {} },
                consent: { 'agent-1': false },
                config: { voiceAgents: { requireConsent: true } }
            });

            // getNextVoiceAgentConsentRequest should skip agents with false consent
            expect(getNextVoiceAgentConsentRequest(state)).toBeUndefined();
        });
    });

    describe('getVoiceAgentsToAskAgain', () => {
        const config = { voiceAgents: { requireConsent: true } };

        it('returns an agent that was allowed when it did not read the chat', () => {
            const state = makeState({ agents: { 'agent-1': {} }, config, consent: { 'agent-1': true } });

            expect(getVoiceAgentsToAskAgain(state, { 'agent-1': { chat: true } })).toEqual([ 'agent-1' ]);
            expect(getVoiceAgentsToAskAgain(state, { 'agent-1': {} })).toEqual([]);
        });

        it('returns no agent that read the chat already when it was allowed', () => {
            const state = makeState({ agents: { 'agent-1': { chat: true } }, config, consent: { 'agent-1': true } });

            expect(getVoiceAgentsToAskAgain(state, { 'agent-1': { chat: true } })).toEqual([]);
        });

        it('returns no agent that was declined, not decided about or not known', () => {
            const state = makeState({ agents: { 'agent-1': {}, 'agent-2': {} }, config, consent: { 'agent-1': false } });

            expect(getVoiceAgentsToAskAgain(state, {
                'agent-1': { chat: true },
                'agent-2': { chat: true },
                'agent-3': { chat: true }
            })).toEqual([]);
        });

        it('returns no agent where participants are not asked', () => {
            const state = makeState({ agents: { 'agent-1': {} }, consent: { 'agent-1': true } });

            expect(getVoiceAgentsToAskAgain(state, { 'agent-1': { chat: true } })).toEqual([]);
        });
    });

    describe('getConsentDescriptionKey', () => {
        it.each([
            [ undefined, false, 'voiceAgents.consentDescription' ],
            [ {}, undefined, 'voiceAgents.consentDescription' ],
            [ { chat: false }, true, 'voiceAgents.consentDescriptionMuted' ],
            [ { chat: true }, false, 'voiceAgents.consentDescriptionChat' ],
            [ { chat: true }, true, 'voiceAgents.consentDescriptionChatMuted' ]
        ])('for the agent %j, muted: %s, is %s', (agent, forcedMute, key) => {
            expect(getConsentDescriptionKey(agent, forcedMute)).toBe(key);
        });
    });

    describe('getVoiceAgentDisplayName', () => {
        it('returns the name of an agent in any state', () => {
            const state = makeState({ metadata: { agents: {
                'agent-1': { displayName: 'Gretchen', state: 'active' },
                'agent-2': { displayName: 'Notes', state: 'connecting' }
            } } });

            expect(getVoiceAgentDisplayName(state, 'agent-1')).toBe('Gretchen');
            expect(getVoiceAgentDisplayName(state, 'agent-2')).toBe('Notes');
        });

        it('returns undefined for an id that no agent has', () => {
            const state = makeState({ metadata: { agents: { 'abc12345': { displayName: 'Not an agent' } } } });

            expect(getVoiceAgentDisplayName(state, 'agent-1')).toBeUndefined();
            expect(getVoiceAgentDisplayName(state, 'abc12345')).toBeUndefined();
            expect(getVoiceAgentDisplayName(state, 'constructor')).toBeUndefined();
            expect(getVoiceAgentDisplayName(state, undefined)).toBeUndefined();
            expect(getVoiceAgentDisplayName(makeState(), 'agent-1')).toBeUndefined();
        });
    });

    describe('isVoiceAgentMessage', () => {
        const metadata = { agents: { 'agent-1': { displayName: 'Gretchen' } } };

        it('recognizes an agent in the room, allowed or not', () => {
            const participants = [ { fakeParticipant: FakeParticipant.Agent, id: 'agent-1' } as IParticipant ];

            expect(isVoiceAgentMessage(makeState({ metadata }), 'agent-1')).toBe(true);
            expect(isVoiceAgentMessage(makeState({ metadata, participants }), 'agent-1')).toBe(true);
        });

        it('goes by what the server says about the author of a message from the history', () => {
            // The agent has left.
            expect(isVoiceAgentMessage(makeState(), 'agent-1', 'agent')).toBe(true);

            // Someone else had the id before the agent did.
            expect(isVoiceAgentMessage(makeState({ metadata }), 'agent-1', 'guest')).toBe(false);
        });

        it('does not take a participant for an agent', () => {
            const participants = [ { id: 'agent-1' } as IParticipant ];

            expect(isVoiceAgentMessage(makeState({ metadata, participants }), 'agent-1', 'agent')).toBe(false);
            expect(isVoiceAgentMessage(makeState({ metadata }), 'abc12345', 'agent')).toBe(false);
        });

        it('takes no message without a sender, or from an id nobody has, for one of an agent', () => {
            expect(isVoiceAgentMessage(makeState({ metadata }), undefined, 'agent')).toBe(false);
            expect(isVoiceAgentMessage(makeState({ metadata }), 'agent-2')).toBe(false);
        });
    });
});
