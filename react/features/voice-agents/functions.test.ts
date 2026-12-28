import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';

import {
    getAllowedAgentIds,
    getConsentedAgentSourceNames,
    getNextVoiceAgentConsentRequest,
    getVoiceAgentAwaitingConsent,
    getVoiceAgentList,
    getVoiceAgentStatus,
    isSafeAgentId,
    isVoiceAgentBlockedByE2EE,
    isVoiceAgentConsentRequired,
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

vi.mock('../e2ee/functions', () => ({
    isE2EEOnInMeeting: isE2EEOnInMeetingMock
}));

vi.mock('../visitors/functions', () => ({
    iAmVisitor: iAmVisitorMock
}));

interface IAgent {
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
}

function makeState(overrides: IStateOverrides = {}): IReduxState {
    const {
        agents = {},
        consent = {},
        config = {},
        conference = {},
        isVisitor = false,
        dialogOpen = false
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
        'features/base/conference': conference,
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

    describe('getVoiceAgentList', () => {
        it('should sort by name, whatever the order in the metadata', () => {
            expect(getVoiceAgentList({
                'agent-1': { displayName: 'Notes' },
                'agent-2': { displayName: 'Gretchen' }
            })).toEqual([
                { id: 'agent-2', name: 'Gretchen' },
                { id: 'agent-1', name: 'Notes' }
            ]);
        });

        it('should keep the order of agents with the same name', () => {
            const ids = (agents: Record<string, { displayName: string; }>) =>
                getVoiceAgentList(agents).map(({ id }) => id);
            const first = { displayName: 'Assistant' };
            const second = { displayName: 'Assistant' };

            expect(ids({
                'agent-1': first,
                'agent-2': second
            })).toEqual([ 'agent-1', 'agent-2' ]);
            expect(ids({
                'agent-2': second,
                'agent-1': first // eslint-disable-line sort-keys
            })).toEqual([ 'agent-1', 'agent-2' ]);
        });

        it('should fall back to the id of an agent without a name', () => {
            expect(getVoiceAgentList({ 'agent-1': {} })).toEqual([ { id: 'agent-1', name: 'agent-1' } ]);
        });
    });

    describe('getVoiceAgentStatus', () => {
        const allowed = {
            agents: { 'agent-1': {} },
            consent: { 'agent-1': true }
        };

        it('should follow whether an allowed agent speaks', () => {
            expect(getVoiceAgentStatus(makeState(allowed), 'agent-1')).toBe('idle');
            expect(getVoiceAgentStatus(makeState(allowed), 'agent-1', true)).toBe('speaking');
        });

        it('should be not allowed when the agent was declined or not decided about', () => {
            const declined = makeState({
                ...allowed,
                consent: { 'agent-1': false }
            });
            const undecided = makeState({
                ...allowed,
                consent: {}
            });

            expect(getVoiceAgentStatus(declined, 'agent-1')).toBe('notAllowed');
            expect(getVoiceAgentStatus(undecided, 'agent-1')).toBe('notAllowed');
        });

        it('should be unavailable under E2EE, also for an allowed agent', () => {
            isE2EEOnInMeetingMock.mockReturnValue(true);

            expect(getVoiceAgentStatus(makeState(allowed), 'agent-1', true)).toBe('unavailable');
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
});
