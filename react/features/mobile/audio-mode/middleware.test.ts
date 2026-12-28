import { NativeModules } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { APP_WILL_MOUNT, APP_WILL_UNMOUNT } from '../../base/app/actionTypes';
import { CONFERENCE_FAILED, CONFERENCE_JOINED, CONFERENCE_LEFT } from '../../base/conference/actionTypes';
import { SET_CONFIG } from '../../base/config/actionTypes';
import { AUDIO_FOCUS_DISABLED } from '../../base/flags/constants';
import MiddlewareRegistry from '../../base/redux/MiddlewareRegistry';

import { _SET_AUDIOMODE_DEVICES, _SET_AUDIOMODE_SUBSCRIPTIONS } from './actionTypes';
import logger from './logger';
import './middleware';

const { addListener } = vi.hoisted(() => {
    return { addListener: vi.fn() };
});

vi.mock('react-native', () => ({
    NativeEventEmitter: class {
        addListener = addListener;
    },
    NativeModules: {
        AudioMode: {
            DEFAULT: 'default',
            DEVICE_CHANGE_EVENT: 'device-change',
            IN_CALL: 'in-call',
            setDisabled: vi.fn(),
            setMode: vi.fn()
        }
    }
}));
vi.mock('../../base/redux/MiddlewareRegistry', () => ({ default: { register: vi.fn() } }));
vi.mock('../../base/conference/functions', () => ({
    getCurrentConference: (state: any) => state['features/base/conference'].conference
}));
vi.mock('./logger', () => ({ default: { error: vi.fn() } }));

const { AudioMode } = NativeModules;
const middleware = vi.mocked(MiddlewareRegistry.register).mock.lastCall?.[0] as Function;

const createState = ({ conference, flags = {}, href, subscriptions }: {
    conference?: object;
    flags?: object;
    href?: string;
    subscriptions?: object[];
} = {}) => {
    return {
        'features/base/conference': { conference },
        'features/base/connection': { locationURL: href ? new URL(href) : undefined },
        'features/base/flags': flags,
        'features/mobile/audio-mode': { subscriptions }
    };
};

const run = (action: object, before = createState(), after = before) => {
    let state = before;
    const dispatch = vi.fn();
    const next = vi.fn(a => {
        state = after;

        return a;
    });

    expect(middleware({
        dispatch,
        getState: () => state
    })(next)(action)).toBe(action);
    expect(next).toHaveBeenCalledExactlyOnceWith(action);

    return dispatch;
};

describe('mobile/audio-mode/middleware', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        AudioMode.setMode.mockResolvedValue(undefined);
    });

    describe('audio mode', () => {
        const inConference = createState({ conference: {} });
        const idle = createState();

        it('uses the state after the action was reduced', () => {
            run({ type: CONFERENCE_JOINED }, idle, inConference);
            expect(AudioMode.setMode).toHaveBeenLastCalledWith('in-call');

            run({ type: CONFERENCE_LEFT }, inConference, idle);
            expect(AudioMode.setMode).toHaveBeenLastCalledWith('default');
            expect(AudioMode.setMode).toHaveBeenCalledTimes(2);
        });

        it.each([ APP_WILL_MOUNT, CONFERENCE_FAILED ])('is set to the default without a conference on %s', type => {
            run({ type });

            expect(AudioMode.setMode).toHaveBeenCalledExactlyOnceWith('default');
        });

        it('is not touched when the audio focus is disabled', () => {
            run({ type: CONFERENCE_JOINED }, createState({
                conference: {},
                flags: { [AUDIO_FOCUS_DISABLED]: true }
            }));

            expect(AudioMode.setMode).not.toHaveBeenCalled();
        });

        it('logs a failure of the native module', async () => {
            AudioMode.setMode.mockRejectedValue(new Error('no focus'));
            run({ type: CONFERENCE_JOINED }, inConference);

            await vi.waitFor(() => expect(logger.error).toHaveBeenCalledTimes(1));
        });
    });

    describe('SET_CONFIG', () => {
        it.each([
            [ true, true ],
            [ false, false ],
            [ undefined, false ]
        ])('maps startSilent %j to disabled %s in a meeting', (startSilent, expected) => {
            run({
                config: { startSilent },
                type: SET_CONFIG
            }, createState({ href: 'https://meet.example.com/room' }));

            expect(AudioMode.setDisabled).toHaveBeenCalledExactlyOnceWith(expected);
        });

        it.each([ undefined, 'https://meet.example.com/' ])('keeps the current value for the location %j', href => {
            run({
                config: { startSilent: true },
                type: SET_CONFIG
            }, createState({ href }));

            expect(AudioMode.setDisabled).not.toHaveBeenCalled();
        });

        it('supports native modules without setDisabled', () => {
            const { setDisabled } = AudioMode;

            AudioMode.setDisabled = undefined;

            try {
                expect(() => run({
                    config: { startSilent: true },
                    type: SET_CONFIG
                }, createState({ href: 'https://meet.example.com/room' }))).not.toThrow();
            } finally {
                AudioMode.setDisabled = setDisabled;
            }
        });
    });

    describe('subscriptions', () => {
        it('stores the device listener and forwards the devices to the store', () => {
            const subscription = {};

            addListener.mockReturnValue(subscription);

            const dispatch = run({ type: APP_WILL_MOUNT });

            expect(dispatch).toHaveBeenCalledExactlyOnceWith({
                subscriptions: [ subscription ],
                type: _SET_AUDIOMODE_SUBSCRIPTIONS
            });

            const [ event, listener, context ] = addListener.mock.calls[0];
            const devices = [ { type: 'SPEAKER' } ];

            expect(event).toBe('device-change');
            listener.call(context, devices);
            expect(dispatch).toHaveBeenLastCalledWith({
                devices,
                type: _SET_AUDIOMODE_DEVICES
            });
        });

        it('clears the subscriptions when the app unmounts', () => {
            expect(run({ type: APP_WILL_UNMOUNT })).toHaveBeenCalledExactlyOnceWith({
                subscriptions: undefined,
                type: _SET_AUDIOMODE_SUBSCRIPTIONS
            });
            expect(AudioMode.setMode).not.toHaveBeenCalled();
        });

        it('removes the previous subscriptions and not the new ones', () => {
            const previous = [ { remove: vi.fn() }, { remove: vi.fn() } ];
            const subscriptions = [ { remove: vi.fn() } ];

            run({
                subscriptions,
                type: _SET_AUDIOMODE_SUBSCRIPTIONS
            }, createState({ subscriptions: previous }), createState({ subscriptions }));

            previous.forEach(({ remove }) => expect(remove).toHaveBeenCalledTimes(1));
            expect(subscriptions[0].remove).not.toHaveBeenCalled();
        });
    });
});
