// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IParticipant } from '../../../base/participants/types';

import ParticipantContextMenu from './ParticipantContextMenu';

const { REMOTE_CONTROL_MENU_STATES, nullComponent } = vi.hoisted(() => {
    return {
        nullComponent: () => {
            return { default: () => null };
        },
        REMOTE_CONTROL_MENU_STATES: {
            NOT_STARTED: 1,
            REQUESTING: 2,
            STARTED: 3
        }
    };
});

vi.mock('../../../audio-translation/functions', () => {
    return { isAudioTranslationAvailable: () => false };
});
vi.mock('../../../av-moderation/constants', () => {
    return {
        MEDIA_TYPE: {
            AUDIO: 'audio',
            DESKTOP: 'desktop',
            VIDEO: 'video'
        }
    };
});
vi.mock('../../../av-moderation/functions', () => {
    return {
        isForceMuted: () => false,
        isSupported: () => () => false
    };
});
vi.mock('../../../base/avatar/components/Avatar', nullComponent);
vi.mock('../../../base/environment/utils', () => {
    return {
        isIosMobileBrowser: () => false,
        isMobileBrowser: () => false
    };
});
vi.mock('../../../base/participants/constants', () => {
    return { PARTICIPANT_ROLE: { MODERATOR: 'moderator' } };
});
vi.mock('../../../base/participants/functions', () => {
    return {
        getLocalParticipant: (state: any) => state.local,
        hasRaisedHand: () => false,
        isPrivateChatEnabled: () => false
    };
});
vi.mock('../../../base/tracks/functions.any', () => {
    return { isParticipantAudioMuted: () => false };
});
vi.mock('../../../base/ui/components/web/ContextMenu', () => {
    return { default: ({ children }: { children: React.ReactNode; }) => children };
});
vi.mock('../../../base/ui/components/web/ContextMenuItemGroup', () => {
    return { default: ({ children }: { children: React.ReactNode; }) => children };
});
vi.mock('../../../breakout-rooms/functions', () => {
    return {
        getBreakoutRooms: () => ({}),
        getCurrentRoomId: () => '',
        isInBreakoutRoom: () => false
    };
});
vi.mock('../../../e2ee/functions', () => {
    return { displayVerification: () => false };
});
vi.mock('../../../filmstrip/actions.web', () => {
    return {
        setVolume: () => ({ type: 'SET_VOLUME' }),
        setVolumeMuted: () => ({ type: 'SET_VOLUME_MUTED' })
    };
});
vi.mock('../../../filmstrip/functions.web', () => {
    return { isStageFilmstripAvailable: () => false };
});
vi.mock('../../../multi-screen/components/SendToSecondScreenButton', nullComponent);
vi.mock('../../../participants-pane/constants', () => {
    return { QUICK_ACTION_BUTTON: {} };
});
vi.mock('../../../participants-pane/functions', () => {
    return { getQuickActionButtonType: () => undefined };
});
vi.mock('../../../remote-control/actions', () => {
    return {
        requestRemoteControl: (participantId: string) => {
            return {
                participantId,
                type: 'REQUEST_REMOTE_CONTROL_TEST'
            };
        },
        stopController: () => {
            return { type: 'STOP_CONTROLLER_TEST' };
        }
    };
});
vi.mock('../../../toolbox/functions.web', () => {
    return {
        getParticipantMenuButtonsWithNotifyClick: () => undefined,
        showOverflowDrawer: () => false
    };
});
vi.mock('../../../toolbox/types', () => {
    return { NOTIFY_CLICK_MODE: { PREVENT_AND_NOTIFY: 'PREVENT_AND_NOTIFY' } };
});
vi.mock('./AskToUnmuteButton', nullComponent);
vi.mock('./ConnectionStatusButton', nullComponent);
vi.mock('./CustomOptionButton', nullComponent);
vi.mock('./DemoteToVisitorButton', nullComponent);
vi.mock('./GrantModeratorButton', nullComponent);
vi.mock('./KickButton', nullComponent);
vi.mock('./LowerHandButton', nullComponent);
vi.mock('./MuteButton', nullComponent);
vi.mock('./MuteDesktopButton', nullComponent);
vi.mock('./MuteEveryoneElseButton', nullComponent);
vi.mock('./MuteEveryoneElsesDesktopButton', nullComponent);
vi.mock('./MuteEveryoneElsesVideoButton', nullComponent);
vi.mock('./MuteVideoButton', nullComponent);
vi.mock('./PrivateMessageMenuButton', nullComponent);
vi.mock('./RemoteControlButton', () => {
    return {
        REMOTE_CONTROL_MENU_STATES,
        default: ({ onClick }: { onClick: () => void; }) => (
            <button
                className = 'remote-control'
                onClick = { onClick }
                type = 'button' />
        )
    };
});
vi.mock('./SendToRoomButton', nullComponent);
vi.mock('./TogglePinToStageButton', nullComponent);
vi.mock('./TranslateParticipantButton', nullComponent);
vi.mock('./VerifyParticipantButton', nullComponent);
vi.mock('./VolumeSlider', nullComponent);

const PARTICIPANT = { id: 'remote-1' } as IParticipant;

describe('ParticipantContextMenu', () => {
    let actions: AnyAction[];
    let container: HTMLDivElement;
    let root: Root;
    let store: ReturnType<typeof createStore>;

    /**
     * Renders the thumbnail menu with the given remote control state.
     *
     * @param {number} remoteControlState - The remote control state.
     * @returns {void}
     */
    function render(remoteControlState?: number) {
        flushSync(() => {
            root.render(
                <Provider store = { store }>
                    <ParticipantContextMenu
                        onSelect = { vi.fn() }
                        participant = { PARTICIPANT }
                        remoteControlState = { remoteControlState }
                        thumbnailMenu = { true } />
                </Provider>
            );
        });
    }

    const remoteControlButton = () => container.querySelector<HTMLButtonElement>('.remote-control');

    beforeEach(() => {
        actions = [];
        store = createStore((state = {
            'features/base/config': {},
            'features/filmstrip': { participantsVolume: {} },
            'features/visitors': { supported: false },
            local: {
                id: 'local',
                role: 'participant'
            }
        }, action: AnyAction) => {
            actions.push(action);

            return state;
        });
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        flushSync(() => root.unmount());
        container.remove();
    });

    it('keeps rendering when remote control becomes available and unavailable while the menu is open', () => {
        render(undefined);
        expect(remoteControlButton()).toBeNull();

        expect(() => render(REMOTE_CONTROL_MENU_STATES.NOT_STARTED)).not.toThrow();
        expect(remoteControlButton()).not.toBeNull();

        expect(() => render(undefined)).not.toThrow();
        expect(remoteControlButton()).toBeNull();
    });

    it('requests remote control of the participant', () => {
        render(REMOTE_CONTROL_MENU_STATES.NOT_STARTED);

        flushSync(() => remoteControlButton()?.click());

        expect(actions).toContainEqual({
            participantId: 'remote-1',
            type: 'REQUEST_REMOTE_CONTROL_TEST'
        });
    });

    it('stops remote control when it is started', () => {
        render(undefined);
        render(REMOTE_CONTROL_MENU_STATES.STARTED);

        flushSync(() => remoteControlButton()?.click());

        expect(actions).toContainEqual({ type: 'STOP_CONTROLLER_TEST' });
    });
});
