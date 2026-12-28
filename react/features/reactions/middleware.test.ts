import { AnyAction, createStore } from 'redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';

import { displayReactionSoundsNotification } from './actions.any';
import { MUTE_REACTIONS_COMMAND } from './constants';
import './middleware';

const { showNotification } = vi.hoisted(() => {
    return { showNotification: vi.fn() };
});

vi.mock('../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../base/conference/actions', () => ({
    setStartReactionsMuted: (muted: boolean, updateBackend = false) => {
        return {
            type: 'SET_START_REACTIONS_MUTED',
            muted,
            updateBackend
        };
    }
}));
vi.mock('../base/participants/functions', () => ({ isLocalParticipantModerator: () => true }));
vi.mock('../base/sounds/actions', () => ({}));
vi.mock('../base/sounds/functions.any', () => ({ getDisabledSounds: () => [] }));
vi.mock('../notifications/actions', () => ({ showNotification }));
vi.mock('./actions', () => ({}));
vi.mock('./functions.any', () => ({}));

describe('the notification about the reaction sounds', () => {
    const sendCommand = vi.fn();
    let actions: AnyAction[];

    /**
     * Shows the notification and presses one of its buttons.
     *
     * @param {string} nameKey - The translation key of the button.
     * @returns {void}
     */
    function press(nameKey: string) {
        const state = {
            'features/base/conference': { conference: { sendCommand } },
            'features/base/config': {},
            'features/base/settings': {}
        };
        const store = createStore((_: any, action: AnyAction) => {
            actions.push(action);

            return state;
        }, MiddlewareRegistry.applyMiddleware() as any);

        store.dispatch(displayReactionSoundsNotification() as AnyAction);

        const { customActionHandler, customActionNameKey } = showNotification.mock.lastCall?.[0];

        customActionHandler[customActionNameKey.indexOf(nameKey)]();
    }

    beforeEach(() => {
        actions = [];
        vi.clearAllMocks();
        showNotification.mockReturnValue({ type: 'SHOW_NOTIFICATION' });
    });

    it('disables the sounds of every participant', () => {
        press('notify.reactionSoundsForAll');

        expect(sendCommand).toHaveBeenCalledExactlyOnceWith(
            MUTE_REACTIONS_COMMAND, { attributes: { startReactionsMuted: true } });
        expect(actions).toContainEqual(expect.objectContaining({ settings: { soundsReactions: false } }));
    });

    it('disables only the local sounds', () => {
        press('notify.reactionSounds');

        expect(sendCommand).not.toHaveBeenCalled();
        expect(actions).toContainEqual(expect.objectContaining({ settings: { soundsReactions: false } }));
    });
});
