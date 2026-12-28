// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import VoiceAgentContextMenu from './VoiceAgentContextMenu';

interface ISliderProps {
    onChange: (value: number) => void;
    onMutedChange: (muted: boolean) => void;
    value: number;
}

const slider = vi.hoisted(() => {
    return { props: {} as ISliderProps };
});

vi.mock('../../../base/avatar/components/Avatar', () => {
    return { default: () => null };
});
vi.mock('../../../base/ui/components/web/ContextMenu', () => {
    return { default: ({ children }: { children: React.ReactNode; }) => children };
});
vi.mock('../../../base/ui/components/web/ContextMenuItemGroup', () => {
    return { default: ({ children }: { children?: React.ReactNode; }) => children ?? null };
});
vi.mock('../../../filmstrip/actions.web', () => {
    return {
        setVolume: (participantId: string, volume: number) => {
            return {
                participantId,
                type: 'SET_VOLUME',
                volume
            };
        },
        setVolumeMuted: (participantId: string, muted: boolean) => {
            return {
                muted,
                participantId,
                type: 'SET_VOLUME_MUTED'
            };
        }
    };
});
vi.mock('../../../toolbox/functions.web', () => {
    return { showOverflowDrawer: () => false };
});
vi.mock('./VolumeSlider', () => {
    return {
        default: (props: ISliderProps) => {
            slider.props = props;

            return null;
        }
    };
});

describe('VoiceAgentContextMenu', () => {
    const onSelect = vi.fn();
    let actions: AnyAction[];
    let root: Root;

    /**
     * Renders the menu of agent-1.
     *
     * @param {Object} participantsVolume - The volumes set so far.
     * @returns {void}
     */
    function render(participantsVolume: Record<string, number>) {
        const store = createStore((state: object = { 'features/filmstrip': { participantsVolume } }, action) => {
            actions.push(action);

            return state;
        });

        actions = [];
        flushSync(() => {
            root.render(
                <Provider store = { store }>
                    <VoiceAgentContextMenu
                        agentId = 'agent-1'
                        onSelect = { onSelect } />
                </Provider>
            );
        });
    }

    beforeEach(() => {
        actions = [];
        root = createRoot(document.createElement('div'));
    });

    afterEach(() => {
        root.unmount();
    });

    it('shows the volume of the agent, full unless it was changed', () => {
        render({ 'agent-2': 0.2 });
        expect(slider.props.value).toBe(1);

        render({ 'agent-1': 0.4 });
        expect(slider.props.value).toBe(0.4);
    });

    it('changes the volume of the agent and mutes it', () => {
        render({});
        slider.props.onChange(0.3);
        slider.props.onMutedChange(true);

        expect(actions).toEqual([
            {
                participantId: 'agent-1',
                type: 'SET_VOLUME',
                volume: 0.3
            },
            {
                muted: true,
                participantId: 'agent-1',
                type: 'SET_VOLUME_MUTED'
            }
        ]);
    });
});
