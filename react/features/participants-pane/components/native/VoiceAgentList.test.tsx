// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import VoiceAgentList from './VoiceAgentList';

const env = vi.hoisted(() => {
    return {
        dominantSpeaker: undefined as string | undefined,
        labels: [] as string[],
        texts: [] as React.ReactNode[]
    };
});

vi.mock('react-i18next', () => {
    return {
        useTranslation: () => {
            return {
                t: (key: string, params?: { count: number; }) => params ? `${key} ${params.count}` : key
            };
        }
    };
});

// Render the components without React Native: keep the texts and labels, which is all the tests need.
vi.mock('react-native', () => {
    return {
        Text: ({ children }: { children: React.ReactNode; }) => {
            env.texts.push(children);

            return null;
        },
        View: ({ accessibilityLabel, children }: { accessibilityLabel?: string; children: React.ReactNode; }) => {
            accessibilityLabel && env.labels.push(accessibilityLabel);

            return children;
        }
    };
});
vi.mock('react-native-paper', () => {
    return { Text: () => null };
});
vi.mock('../../../base/avatar/components/Avatar', () => {
    return { default: () => null };
});
vi.mock('../../../base/conference/functions', () => {
    return { getCurrentConference: () => undefined };
});
vi.mock('../../../base/dialog/functions', () => {
    return { isAnyDialogOpen: () => false };
});
vi.mock('../../../base/participants/constants', () => {
    return { VOICE_AGENT_PARTICIPANT_ICON: () => null };
});
vi.mock('../../../base/participants/functions', () => {
    return { getDominantSpeakerParticipant: () => env.dominantSpeaker ? { id: env.dominantSpeaker } : undefined };
});
vi.mock('../../../e2ee/functions', () => {
    return { isE2EEOnInMeeting: () => false };
});
vi.mock('../../../visitors/functions', () => {
    return { iAmVisitor: () => false };
});
vi.mock('./styles', () => {
    return { default: {} };
});

describe('VoiceAgentList (native)', () => {
    let root: Root;

    /**
     * Renders the section.
     *
     * @param {Object} voiceAgents - The state of the voice agents.
     * @returns {void}
     */
    function render(voiceAgents: object) {
        flushSync(() => {
            root.render(
                <Provider store = { createStore(() => ({ 'features/voice-agents': voiceAgents })) }>
                    <VoiceAgentList />
                </Provider>
            );
        });
    }

    beforeEach(() => {
        env.dominantSpeaker = undefined;
        env.labels = [];
        env.texts = [];
        root = createRoot(document.createElement('div'));
    });

    afterEach(() => {
        root.unmount();
    });

    it('renders nothing without agents', () => {
        render({
            agents: {},
            consent: {}
        });

        expect(env.labels).toEqual([]);
        expect(env.texts).toEqual([]);
    });

    it('lists every agent, also one which was not allowed', () => {
        render({
            agents: {
                'agent-1': { displayName: 'Notes' },
                'agent-2': { displayName: 'Gretchen' }
            },
            consent: {
                'agent-1': false,
                'agent-2': true
            }
        });

        expect(env.texts[0]).toBe('participantsPane.headings.voiceAgents 2');
        expect(env.labels).toEqual([
            'Gretchen, voiceAgents.thumbnailTooltip',
            'Notes, voiceAgents.status.notAllowed'
        ]);
    });

    it('calls the dominant speaker the active speaker and does not claim that it is speaking', () => {
        env.dominantSpeaker = 'agent-1';

        render({
            agents: { 'agent-1': { displayName: 'Gretchen' } },
            consent: { 'agent-1': true }
        });

        expect(env.labels).toEqual([ 'Gretchen, participantsPane.indicators.audioDominantSpeaker' ]);
    });
});
