// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import MeetingParticipantItem from './MeetingParticipantItem';

vi.mock('../../../base/lib-jitsi-meet', () => {
    return {
        JitsiTrackEvents: {
            TRACK_AUDIO_LEVEL_CHANGED: 'track.audioLevelsChanged'
        }
    };
});
vi.mock('../../../base/participants/functions', () => {
    return {
        getLocalParticipant: () => ({ id: 'local' }),
        getParticipantByIdOrUndefined: () => ({ id: 'remote' }),
        getParticipantDisplayName: () => 'Remote',
        hasRaisedHand: () => false,
        isParticipantModerator: () => false,
        isVoiceAgentParticipant: () => false
    };
});
vi.mock('../../../base/tracks/functions.web', () => {
    return {
        getLocalAudioTrack: () => undefined,
        getTrackByMediaTypeAndParticipant: (tracks: object[]) => tracks[0],
        isParticipantAudioMuted: () => false,
        isParticipantVideoMuted: () => false
    };
});
vi.mock('../../../video-menu/functions.web', () => {
    return {
        hasVoiceAgentMenuItems: () => false
    };
});
vi.mock('../../functions', () => {
    return {
        getParticipantAudioMediaState: () => 'Unmuted',
        getParticipantVideoMediaState: () => 'Unmuted',
        getQuickActionButtonType: () => undefined,
        participantMatchesSearch: () => true
    };
});
vi.mock('./ParticipantActionEllipsis', () => {
    return {
        default: () => null
    };
});
vi.mock('./ParticipantQuickAction', () => {
    return {
        default: () => null
    };
});
vi.mock('./ParticipantItem', () => {
    return {
        default: ({ audioMediaState }: { audioMediaState: string; }) => (
            <span
                className = 'participant'
                data-audio = { audioMediaState } />
        )
    };
});

/**
 * Creates a fake audio track which keeps its audio level listeners.
 *
 * @returns {Object}
 */
function createJitsiTrack() {
    const listeners = new Set<Function>();

    return {
        emitAudioLevel: (level: number) => listeners.forEach(listener => listener(level)),
        listeners,
        off: vi.fn((_event: string, listener: Function) => listeners.delete(listener)),
        on: vi.fn((_event: string, listener: Function) => listeners.add(listener))
    };
}

describe('MeetingParticipantItem', () => {
    let container: HTMLDivElement;
    let root: Root;
    let store: ReturnType<typeof createStore>;

    /**
     * Returns the audio state shown for the participant.
     *
     * @returns {string | null}
     */
    function audioState() {
        return container.querySelector('.participant')?.getAttribute('data-audio') ?? null;
    }

    /**
     * Replaces the audio track of the participant.
     *
     * @param {Object} jitsiTrack - The new track.
     * @returns {void}
     */
    function setTrack(jitsiTrack: ReturnType<typeof createJitsiTrack>) {
        flushSync(() => {
            store.dispatch({
                jitsiTrack,
                type: 'SET_TRACK_TEST'
            });
        });
    }

    beforeEach(() => {
        store = createStore((state: { [key: string]: object; } = {
            'features/base/config': {},
            'features/base/tracks': [],
            'features/shared-video': {}
        }, action: AnyAction) => {
            if (action.type === 'SET_TRACK_TEST') {
                return {
                    ...state,
                    'features/base/tracks': [ { jitsiTrack: action.jitsiTrack } ]
                };
            }

            return state;
        });
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        root.unmount();
        container.remove();
    });

    /**
     * Renders the participant.
     *
     * @returns {void}
     */
    function render() {
        flushSync(() => {
            root.render(
                <Provider store = { store }>
                    <MeetingParticipantItem
                        participantActionEllipsisLabel = 'More'
                        participantID = 'remote'
                        searchString = ''
                        youText = 'you' />
                </Provider>
            );
        });
    }

    it('shows the participant as speaking while the track reports audio', () => {
        const track = createJitsiTrack();

        setTrack(track);
        render();
        flushSync(() => track.emitAudioLevel(0.5));

        expect(audioState()).toBe('DominantSpeaker');
    });

    it('stops showing the participant as speaking when the audio track changes', async () => {
        const oldTrack = createJitsiTrack();

        setTrack(oldTrack);
        render();
        flushSync(() => oldTrack.emitAudioLevel(0.5));
        setTrack(createJitsiTrack());

        await vi.waitFor(() => expect(audioState()).toBe('Unmuted'));
    });

    it('keeps showing the participant as speaking when only the redux track object changes', async () => {
        const track = createJitsiTrack();

        setTrack(track);
        render();
        flushSync(() => track.emitAudioLevel(0.5));
        setTrack(track);
        await new Promise(resolve => setTimeout(resolve, 0));

        expect(audioState()).toBe('DominantSpeaker');
        expect(track.on).toHaveBeenCalledTimes(1);
    });
});
