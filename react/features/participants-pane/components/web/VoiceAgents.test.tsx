// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VOICE_AGENT_SPEAKING_HOLD_MS } from '../../../voice-agents/constants';

import VoiceAgents from './VoiceAgents';

const env = vi.hoisted(() => {
    return {
        e2ee: false,
        ios: false,
        overflowDrawer: false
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
vi.mock('../../../base/avatar/components/Avatar', () => {
    return {
        default: () => null
    };
});
vi.mock('../../../base/conference/functions', () => {
    return {
        getCurrentConference: () => undefined
    };
});
vi.mock('../../../base/dialog/functions', () => {
    return {
        isAnyDialogOpen: () => false
    };
});
vi.mock('../../../base/environment/utils', () => {
    return {
        isIosMobileBrowser: () => env.ios,
        isMobileBrowser: () => env.overflowDrawer
    };
});
vi.mock('../../../base/lib-jitsi-meet', () => {
    return {
        JitsiTrackEvents: {
            TRACK_AUDIO_LEVEL_CHANGED: 'track.audioLevelsChanged'
        }
    };
});
vi.mock('../../../base/participants/constants', () => {
    return {
        VOICE_AGENT_PARTICIPANT_ICON: () => null
    };
});
vi.mock('../../../base/tracks/functions.web', () => {
    return {
        getTrackByMediaTypeAndParticipant: (tracks: Array<{ participantId: string; }>, _type: string, id: string) =>
            tracks.find(({ participantId }) => participantId === id)
    };
});
vi.mock('../../../e2ee/functions', () => {
    return {
        isE2EEOnInMeeting: () => env.e2ee
    };
});
vi.mock('../../../toolbox/functions.web', () => {
    return {
        showOverflowDrawer: () => env.overflowDrawer
    };
});
vi.mock('../../../video-menu/components/web/VoiceAgentContextMenu', () => {
    return {
        default: ({ agentId, drawerParticipant, offsetTarget }: {
            agentId: string;
            drawerParticipant?: { participantID: string; } | null;
            offsetTarget?: HTMLElement | null;
        }) => (
            <span
                className = 'menu'
                data-agent = { agentId }
                data-drawer = { drawerParticipant?.participantID }
                data-target = { offsetTarget?.id } />
        )
    };
});
vi.mock('../../../visitors/functions', () => {
    return {
        iAmVisitor: () => false
    };
});
vi.mock('../../hooks.web', () => {
    return {
        useParticipantDrawer: () => {
            const [ participant, open ] = React.useState<object | null>(null);

            return [ participant, () => open(null), open ];
        }
    };
});

const ALLOWED = {
    agents: { 'agent-1': { displayName: 'Gretchen' } },
    consent: { 'agent-1': true }
};

describe('VoiceAgents', () => {
    let container: HTMLDivElement;
    let root: Root;
    let store: ReturnType<typeof createStore>;

    /**
     * Renders the section.
     *
     * @param {Object} voiceAgents - The state of the voice agents.
     * @param {Object} [state] - Other parts of the state.
     * @returns {void}
     */
    function render(voiceAgents: object, state: object = {}) {
        store = createStore((current: object = {
            'features/base/config': {},
            'features/base/tracks': [],
            'features/voice-agents': voiceAgents,
            ...state
        }, action: AnyAction) => action.type === 'SET_TEST' ? {
            ...current,
            ...action.state
        } : current);
        flushSync(() => {
            root.render(
                <Provider store = { store }>
                    <VoiceAgents />
                </Provider>
            );
        });
    }

    /**
     * Returns the rows shown.
     *
     * @returns {Array<HTMLElement>}
     */
    function rows() {
        return Array.from(container.querySelectorAll<HTMLElement>('[role="listitem"]'));
    }

    /**
     * Returns the button which opens the menu of the agent.
     *
     * @returns {HTMLElement|null}
     */
    function menuButton() {
        return container.querySelector<HTMLElement>('[data-testid="participant-more-options-agent-1"]');
    }

    beforeEach(() => {
        env.e2ee = false;
        env.ios = false;
        env.overflowDrawer = false;
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        vi.useRealTimers();
        root.unmount();
        container.remove();
    });

    it('renders nothing without agents', () => {
        render({
            agents: {},
            consent: {}
        });

        expect(container.innerHTML).toBe('');
    });

    it('lists the agents by name under a heading with their count', () => {
        render({
            agents: {
                'agent-1': { displayName: 'Notes' },
                'agent-2': { displayName: 'Gretchen' }
            },
            consent: {
                'agent-1': true,
                'agent-2': true
            }
        });

        expect(container.querySelector('[role="heading"]')?.textContent)
            .toBe('participantsPane.headings.voiceAgents 2');
        expect(rows().map(row => row.id)).toEqual([ 'participant-item-agent-2', 'participant-item-agent-1' ]);
    });

    it('lists an agent which was not allowed, without a menu', () => {
        render({
            ...ALLOWED,
            consent: { 'agent-1': false }
        });

        expect(rows()[0].textContent).toContain('voiceAgents.status.notAllowed');
        expect(menuButton()).toBeNull();
    });

    it('shows that the agent speaks while its track has audio, also in the gaps between words', async () => {
        const listeners = new Set<(level: number) => void>();
        const jitsiTrack = {
            off: (_event: string, listener: (level: number) => void) => listeners.delete(listener),
            on: (_event: string, listener: (level: number) => void) => listeners.add(listener)
        };

        render(ALLOWED, {
            'features/base/tracks': [ {
                jitsiTrack,
                participantId: 'agent-1'
            } ]
        });
        expect(rows()[0].textContent).toContain('voiceAgents.thumbnailTooltip');

        await vi.waitFor(() => expect(listeners.size).toBe(1));
        vi.useFakeTimers();
        const hear = (level: number, forMs: number) => flushSync(() => {
            listeners.forEach(listener => listener(level));
            vi.advanceTimersByTime(forMs);
        });

        hear(0.5, 200);
        hear(0, VOICE_AGENT_SPEAKING_HOLD_MS - 201);
        expect(rows()[0].textContent).toContain('voiceAgents.status.speaking');

        // Cut off in the middle of a word: no quiet level follows.
        hear(0.5, VOICE_AGENT_SPEAKING_HOLD_MS - 1);
        expect(rows()[0].textContent).toContain('voiceAgents.status.speaking');

        flushSync(() => {
            vi.advanceTimersByTime(1);
        });
        expect(rows()[0].textContent).toContain('voiceAgents.thumbnailTooltip');
    });

    it('opens the menu next to the row of the agent', () => {
        render(ALLOWED);
        flushSync(() => menuButton()?.click());

        const menu = container.querySelector<HTMLElement>('.menu');

        expect(menu?.dataset.agent).toBe('agent-1');
        expect(menu?.dataset.target).toBe('participant-item-agent-1');
    });

    it.each([
        [ 'menu', false ],
        [ 'drawer', true ]
    ])('closes the %s when encryption comes on and leaves it closed afterwards', async (_name, overflowDrawer) => {
        const setE2EE = async (on: boolean) => {
            env.e2ee = on;
            flushSync(() => {
                store.dispatch({
                    state: {},
                    type: 'SET_TEST'
                });
            });
            await new Promise(resolve => setTimeout(resolve));
        };

        env.overflowDrawer = overflowDrawer;
        render(ALLOWED);
        flushSync(() => (overflowDrawer ? rows()[0] : menuButton())?.click());
        expect(container.querySelector('.menu')?.getAttribute('data-agent')).toBe('agent-1');

        await setE2EE(true);
        expect(container.querySelector('.menu')).toBeNull();
        expect(rows()[0].textContent).toContain('voiceAgents.status.unavailable');

        await setE2EE(false);
        expect(container.querySelector('.menu')).toBeNull();
        expect(rows()[0].textContent).toContain('voiceAgents.thumbnailTooltip');
    });

    it('opens the menu from the row when menus open in a drawer', () => {
        env.overflowDrawer = true;
        render(ALLOWED);

        expect(menuButton()).toBeNull();
        flushSync(() => rows()[0].click());

        const menu = container.querySelector<HTMLElement>('.menu');

        expect(menu?.dataset.agent).toBe('agent-1');
        expect(menu?.dataset.drawer).toBe('agent-1');
    });

    it.each([
        [ 'on iOS, where the volume cannot be changed', true, {} ],
        [ 'when the meeting is joined without audio', false, { startSilent: true } ]
    ])('has no menu %s', (_name, ios, config) => {
        env.ios = ios;
        render(ALLOWED, { 'features/base/config': config });

        expect(rows()).toHaveLength(1);
        expect(menuButton()).toBeNull();
    });
});
