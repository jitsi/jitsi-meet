// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, RootOptions, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IParticipant } from '../../../base/participants/types';

import ParticipantContextMenu from './ParticipantContextMenu';
import { REMOTE_CONTROL_MENU_STATES } from './RemoteControlButton';

const { nullComponent } = vi.hoisted(() => {
    return {
        nullComponent: () => {
            return { default: () => null };
        }
    };
});

vi.mock('../../../analytics/functions', () => {
    return { sendAnalytics: vi.fn() };
});
vi.mock('../../../av-moderation/functions', () => {
    return {
        isForceMuted: () => false,
        isSupported: () => () => false
    };
});
vi.mock('../../../base/i18n/functions', () => {
    return {
        translate: (C: React.ComponentType<any>) => (props: any) => <C { ...{ ...props, t: (key: string) => key } } />
    };
});
vi.mock('../../../base/lib-jitsi-meet', () => {
    return {};
});
vi.mock('../../../base/participants/functions', () => {
    return {
        getLocalParticipant: () => undefined,
        hasRaisedHand: () => false,
        isPrivateChatEnabled: () => false
    };
});
vi.mock('../../../base/tracks/functions.any', () => {
    return { isParticipantAudioMuted: () => false };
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
vi.mock('../../../filmstrip/functions.web', () => {
    return { isStageFilmstripAvailable: () => false };
});
vi.mock('../../../multi-screen/components/SendToSecondScreenButton', nullComponent);
vi.mock('../../../participants-pane/functions', () => {
    return { getQuickActionButtonType: () => undefined };
});
vi.mock('../../../remote-control/actions', () => {
    return {
        requestRemoteControl: vi.fn(),
        stopController: vi.fn()
    };
});
vi.mock('../../../toolbox/functions.web', () => {
    return {
        getParticipantMenuButtonsWithNotifyClick: () => undefined,
        showOverflowDrawer: () => false
    };
});
vi.mock('./AskToUnmuteButton', nullComponent);
vi.mock('./ConnectionStatusButton', nullComponent);
vi.mock('./DemoteToVisitorButton', nullComponent);
vi.mock('./LowerHandButton', nullComponent);
vi.mock('./MuteButton', nullComponent);
vi.mock('./MuteDesktopButton', nullComponent);
vi.mock('./MuteEveryoneElseButton', nullComponent);
vi.mock('./MuteEveryoneElsesDesktopButton', nullComponent);
vi.mock('./MuteEveryoneElsesVideoButton', nullComponent);
vi.mock('./MuteVideoButton', nullComponent);
vi.mock('./PrivateMessageMenuButton', nullComponent);
vi.mock('./SendToRoomButton', nullComponent);

const PARTICIPANT = { id: 'remote-1' } as IParticipant;

describe('ParticipantContextMenu', () => {
    let container: HTMLDivElement;
    let errors: unknown[];
    let root: Root;

    const store = createStore(() => {
        return {
            'features/base/config': {},
            'features/filmstrip': { participantsVolume: {} },
            'features/visitors': { supported: false }
        };
    });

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

    const hasRemoteControlButton = () => Boolean(container.textContent?.includes('videothumbnail.remoteControl'));

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        errors = [];
        root = createRoot(container, {
            onUncaughtError: (error: unknown) => errors.push(error)
        } as RootOptions);
    });

    afterEach(() => {
        flushSync(() => root.unmount());
        container.remove();
    });

    it('keeps rendering when remote control becomes available and unavailable while the menu is open', () => {
        render(undefined);
        expect(hasRemoteControlButton()).toBe(false);

        render(REMOTE_CONTROL_MENU_STATES.NOT_STARTED);
        expect(errors).toEqual([]);
        expect(hasRemoteControlButton()).toBe(true);

        render(undefined);
        expect(errors).toEqual([]);
        expect(hasRemoteControlButton()).toBe(false);
    });
});
