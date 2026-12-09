import i18next from 'i18next';
import { AnyAction, createStore } from 'redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import mainBundle from '../../../lang/main.json';
import { CONFERENCE_JOINED } from '../base/conference/actionTypes';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';

import './middleware';

const mocks = vi.hoisted(() => {
    return {
        getActiveAudioDevice: vi.fn(),
        showNotification: vi.fn()
    };
});

// Keep the import graph away from the devices, the sounds and the UI, which need a running app.
vi.mock('../base/devices/actions', () => ({ setAudioInputDevice: vi.fn() }));
vi.mock('../base/devices/functions', () => ({ formatDeviceLabel: (label: string) => label }));
vi.mock('../base/lib-jitsi-meet', () => {
    return {
        JitsiConferenceEvents: {
            AUDIO_INPUT_STATE_CHANGE: 'conference.audio_input_state_changed',
            NO_AUDIO_INPUT: 'conference.no_audio_input'
        },
        default: { getActiveAudioDevice: mocks.getActiveAudioDevice }
    };
});
vi.mock('../base/settings/actions', () => ({ updateSettings: vi.fn() }));
vi.mock('../base/sounds/actions', () => {
    return {
        playSound: () => ({ type: 'PLAY_SOUND' }),
        registerSound: () => ({ type: 'REGISTER_SOUND' }),
        unregisterSound: () => ({ type: 'UNREGISTER_SOUND' })
    };
});
vi.mock('../notifications/actions', () => {
    return {
        hideNotification: () => ({ type: 'HIDE_NOTIFICATION' }),
        showNotification: (props: object) => {
            mocks.showNotification(props);

            return { type: 'SHOW_NOTIFICATION', uid: 'uid' };
        }
    };
});
vi.mock('../notifications/constants', () => ({ NOTIFICATION_TIMEOUT_TYPE: { LONG: 'long' } }));
vi.mock('./actions', () => ({ setNoAudioSignalNotificationUid: () => ({ type: 'SET_UID' }) }));
vi.mock('./components/DialInLink', () => ({ default: () => null }));
vi.mock('./sounds', () => ({ NO_AUDIO_SIGNAL_SOUND_FILE: 'sound.mp3' }));

const NO_AUDIO_INPUT = 'conference.no_audio_input';

/**
 * Joins a conference and lets it report that the microphone sends no audio.
 *
 * @returns {Promise<void>}
 */
async function reportNoAudioInput() {
    const listeners = new Map<string, Function>();
    const conference = { on: (event: string, listener: Function) => listeners.set(event, listener) };
    const state = {
        'features/base/no-src-data': {},
        'features/no-audio-signal': {}
    };
    const store = createStore((s: typeof state = state, _action: AnyAction) => s, MiddlewareRegistry.applyMiddleware());

    store.dispatch({ conference, type: CONFERENCE_JOINED });
    await listeners.get(NO_AUDIO_INPUT)?.();
}

describe('no audio signal notification', () => {
    const i18n = i18next.createInstance();

    beforeEach(async () => {
        mocks.showNotification.mockReset();
        await i18n.init({
            defaultNS: 'main',
            interpolation: { escapeValue: false },
            lng: 'en',
            resources: { en: { main: mainBundle } }
        });
    });

    it('offers to switch to the detected microphone with a translated action', async () => {
        mocks.getActiveAudioDevice.mockResolvedValue({ deviceId: 'jabra', deviceLabel: 'Jabra Evolve: 75' });

        await reportNoAudioInput();

        const [ props ] = mocks.showNotification.mock.calls[0];
        const actions = props.customActionNameKey.map((key: string, index: number) =>
            i18n.t(key, props.customActionArguments?.[index]));

        expect(props.descriptionKey).toBe('toolbar.noAudioSignalDescSuggestion');
        expect(props.customActionNameKey).toEqual([ 'toolbar.noAudioSignalSwitchTo' ]);

        // The device label, which can contain the separators of i18next keys, is a value and not part of a key.
        expect(actions).toEqual([ 'Switch to Jabra Evolve: 75' ]);
    });

    it('offers no action when no other microphone was detected', async () => {
        mocks.getActiveAudioDevice.mockResolvedValue({ deviceId: '', deviceLabel: '' });

        await reportNoAudioInput();

        const [ props ] = mocks.showNotification.mock.calls[0];

        expect(props.descriptionKey).toBe('toolbar.noAudioSignalDesc');
        expect(props.customActionNameKey).toBeUndefined();
        expect(props.customActionArguments).toBeUndefined();
    });
});
