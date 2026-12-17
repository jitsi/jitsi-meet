// @vitest-environment happy-dom

import { Reducer } from 'redux';
import { describe, expect, it, vi } from 'vitest';

const { mockBrowser, mockJitsiMeetJS } = vi.hoisted(() => {
    const browser = {
        isChrome: vi.fn(() => false),
        isChromiumBased: vi.fn(() => false),
        isElectron: vi.fn(() => false),
        isFirefox: vi.fn(() => false),
        isSafari: vi.fn(() => false),
        isWebKitBased: vi.fn(() => false),
        isWebView: vi.fn(() => false),
        isReactNative: vi.fn(() => false)
    };

    return {
        mockBrowser: browser,
        mockJitsiMeetJS: {
            analytics: {},
            util: { browser },
            errors: {
                conference: {},
                connection: {},
                track: {}
            }
        }
    };
});

vi.mock('../base/i18n/languageDetector.web', () => ({}));
vi.mock('../base/i18n/i18next', () => ({}));
vi.mock('../base/i18n/dateUtil', () => ({}));

vi.mock('../base/lib-jitsi-meet/_', () => ({
    default: mockJitsiMeetJS
}));

vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiTrackErrors: mockJitsiMeetJS.errors.track,
    JitsiConferenceErrors: mockJitsiMeetJS.errors.conference,
    JitsiConnectionErrors: mockJitsiMeetJS.errors.connection,
    browser: mockBrowser,
    default: mockJitsiMeetJS
}));

vi.mock('../base/conference/functions', () => ({
    getCurrentConference: vi.fn()
}));
vi.mock('../base/dialog/functions', () => ({
    isAnyDialogOpen: vi.fn()
}));
vi.mock('../e2ee/functions', () => ({
    isE2EEOnInMeeting: vi.fn()
}));
vi.mock('../visitors/functions', () => ({
    iAmVisitor: vi.fn()
}));

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { SET_VOICE_AGENTS as _SET_VOICE_AGENTS, SET_VOICE_AGENT_CONSENT as _SET_VOICE_AGENT_CONSENT, SET_VOICE_AGENT_CONSENT_MUTE as _SET_VOICE_AGENT_CONSENT_MUTE } from './actionTypes';
import { isSafeAgentId as _isSafeAgentId, sanitizeAgents as _sanitizeAgents } from './functions';
import { VoiceAgentState, IVoiceAgent as _IVoiceAgent } from './types';
import './reducer';

type IVoiceAgentsState = IReduxState['features/voice-agents'];

describe('Voice Agents Reducer Unit Tests', () => {
    const reducer: Reducer<IVoiceAgentsState> = ReducerRegistry._elements['features/voice-agents'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({
            agents: {},
            consent: {}
        });
        expect(reducer(Object.freeze(initial), { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    describe('SET_VOICE_AGENTS', () => {
        it('sets agents and preserves consent for known agents', () => {
            const agents = {
                'agent-1': { sourceName: 'agent-1-a0', state: 'active' as VoiceAgentState },
                'agent-2': { sourceName: 'agent-2-a0', state: 'provisioning' as VoiceAgentState }
            };
            const initialConsent = { 'agent-1': true, 'agent-2': false, 'stale-agent': true };

            const initial: IVoiceAgentsState = Object.freeze({
                agents: {},
                consent: initialConsent
            });

            const state = reducer(initial, { type: 'SET_VOICE_AGENTS', agents });

            expect(state.agents).toEqual(agents);
            expect(state.consent).toEqual({ 'agent-1': true, 'agent-2': false });
        });

        it('sanitizes agents by removing unsafe keys', () => {
            const agents = {
                'agent-1': { sourceName: 'agent-1-a0' },
                '__proto__': { sourceName: 'evil' },
                'constructor': { sourceName: 'evil2' }
            };

            const initial: IVoiceAgentsState = Object.freeze({
                agents: {},
                consent: {}
            });

            const state = reducer(initial, { type: 'SET_VOICE_AGENTS', agents });

            expect(state.agents).toEqual({ 'agent-1': { sourceName: 'agent-1-a0' } });
        });

        it('handles empty agents object', () => {
            const state = reducer(undefined, { type: 'SET_VOICE_AGENTS', agents: {} });

            expect(state.agents).toEqual({});
            expect(state.consent).toEqual({});
        });

        it('handles undefined agents', () => {
            const state = reducer(undefined, { type: 'SET_VOICE_AGENTS', agents: undefined });

            expect(state.agents).toEqual({});
        });

        it('returns new state with same content when agents unchanged', () => {
            const agents = { 'agent-1': { sourceName: 'agent-1-a0', state: 'active' as VoiceAgentState } };
            const initial: IVoiceAgentsState = Object.freeze({ agents, consent: { 'agent-1': true } });

            const state = reducer(initial, { type: 'SET_VOICE_AGENTS', agents });

            expect(state).toStrictEqual(initial);
        });
    });

    describe('SET_VOICE_AGENT_CONSENT', () => {
        it('sets consent for known agent to true', () => {
            const initial: IVoiceAgentsState = Object.freeze({
                agents: { 'agent-1': { sourceName: 'agent-1-a0' } },
                consent: {}
            });

            const state = reducer(initial, { type: 'SET_VOICE_AGENT_CONSENT', agentId: 'agent-1', allowed: true });

            expect(state.consent['agent-1']).toBe(true);
        });

        it('sets consent for known agent to false', () => {
            const initial: IVoiceAgentsState = Object.freeze({
                agents: { 'agent-1': { sourceName: 'agent-1-a0' } },
                consent: { 'agent-1': true }
            });

            const state = reducer(initial, { type: 'SET_VOICE_AGENT_CONSENT', agentId: 'agent-1', allowed: false });

            expect(state.consent['agent-1']).toBe(false);
        });

        it('does not modify consent for unknown agent', () => {
            const initial: IVoiceAgentsState = Object.freeze({
                agents: { 'agent-1': { sourceName: 'agent-1-a0' } },
                consent: {}
            });

            const state = reducer(initial, { type: 'SET_VOICE_AGENT_CONSENT', agentId: 'unknown-agent', allowed: true });

            expect(state.consent).toEqual({});
        });

        it('does not modify consent for unsafe agent id', () => {
            const initial: IVoiceAgentsState = Object.freeze({
                agents: { 'agent-1': { sourceName: 'agent-1-a0' } },
                consent: {}
            });

            const state = reducer(initial, { type: 'SET_VOICE_AGENT_CONSENT', agentId: '__proto__', allowed: true });

            expect(state.consent).toEqual({});
        });

        it('preserves other consent entries', () => {
            const initial: IVoiceAgentsState = Object.freeze({
                agents: { 'agent-1': { sourceName: 'agent-1-a0' }, 'agent-2': { sourceName: 'agent-2-a0' } },
                consent: { 'agent-1': true, 'agent-2': false }
            });

            const state = reducer(initial, { type: 'SET_VOICE_AGENT_CONSENT', agentId: 'agent-1', allowed: false });

            expect(state.consent['agent-1']).toBe(false);
            expect(state.consent['agent-2']).toBe(false);
        });

        it('returns new state with same content when consent already set to same value', () => {
            const initial: IVoiceAgentsState = Object.freeze({
                agents: { 'agent-1': { sourceName: 'agent-1-a0' } },
                consent: { 'agent-1': true }
            });

            const state = reducer(initial, { type: 'SET_VOICE_AGENT_CONSENT', agentId: 'agent-1', allowed: true });

            expect(state).toStrictEqual(initial);
        });
    });

    describe('SET_VOICE_AGENT_CONSENT_MUTE', () => {
        it('sets consentMute with agentId, audioWasMuted, and tookBlock', () => {
            const mute = { agentId: 'agent-1', audioWasMuted: true, tookBlock: true };

            const state = reducer(undefined, { type: 'SET_VOICE_AGENT_CONSENT_MUTE', consentMute: mute });

            expect(state.consentMute).toEqual(mute);
        });

        it('replaces existing consentMute', () => {
            const initial: IVoiceAgentsState = Object.freeze({
                agents: {},
                consent: {},
                consentMute: { agentId: 'agent-1', audioWasMuted: false, tookBlock: false }
            });

            const mute = { agentId: 'agent-2', audioWasMuted: true, tookBlock: true };
            const state = reducer(initial, { type: 'SET_VOICE_AGENT_CONSENT_MUTE', consentMute: mute });

            expect(state.consentMute).toEqual(mute);
        });

        it('clears consentMute when undefined is passed', () => {
            const initial: IVoiceAgentsState = Object.freeze({
                agents: {},
                consent: {},
                consentMute: { agentId: 'agent-1', audioWasMuted: true, tookBlock: true }
            });

            const state = reducer(initial, { type: 'SET_VOICE_AGENT_CONSENT_MUTE', consentMute: undefined });

            expect(state.consentMute).toBeUndefined();
        });

        it('returns new state with same content when same mute state passed', () => {
            const mute = { agentId: 'agent-1', audioWasMuted: true, tookBlock: true };
            const initial: IVoiceAgentsState = Object.freeze({
                agents: {},
                consent: {},
                consentMute: mute
            });

            const state = reducer(initial, { type: 'SET_VOICE_AGENT_CONSENT_MUTE', consentMute: mute });

            expect(state).toStrictEqual(initial);
        });
    });

    describe('pruning on SET_VOICE_AGENTS', () => {
        it('removes consent for agents no longer present', () => {
            const initial: IVoiceAgentsState = Object.freeze({
                agents: { 'agent-1': { sourceName: 'agent-1-a0' } },
                consent: { 'agent-1': true, 'stale-agent': true }
            });

            const state = reducer(initial, {
                type: 'SET_VOICE_AGENTS',
                agents: { 'agent-1': { sourceName: 'agent-1-a0' } }
            });

            expect(state.consent).toEqual({ 'agent-1': true });
        });

        it('clears all consent when all agents removed', () => {
            const initial: IVoiceAgentsState = Object.freeze({
                agents: { 'agent-1': { sourceName: 'agent-1-a0' } },
                consent: { 'agent-1': true }
            });

            const state = reducer(initial, { type: 'SET_VOICE_AGENTS', agents: {} });

            expect(state.consent).toEqual({});
        });
    });
});
