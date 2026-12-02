// @vitest-environment happy-dom

import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';

import { PrejoinAudio } from './constants';
import { getPreCallTestDescriptionKey, isPrejoinCallMeAvailable, isPrejoinDialInAvailable } from './functions.web';

vi.mock('./actions.web', () => ({ setPrejoinDeviceErrors: vi.fn() }));
vi.mock('../base/conference/functions', () => ({}));
vi.mock('../base/config/functions.any', () => ({
    getDialOutStatusUrl: (state: IReduxState) => state['features/base/config'].guestDialOutStatusUrl,
    getDialOutUrl: (state: IReduxState) => state['features/base/config'].guestDialOutUrl
}));
vi.mock('../base/flags/functions', () => ({}));
vi.mock('../base/media/functions', () => ({}));
vi.mock('../base/tracks/actions.any', () => ({ trackAdded: vi.fn() }));
vi.mock('../lobby/functions', () => ({}));
vi.mock('../base/jwt/functions', () => ({
    isJwtFeatureEnabled: (state: { outboundCall?: boolean; }) => Boolean(state.outboundCall)
}));
vi.mock('../invite/functions', () => ({
    isDialInEnabled: (state: { dialIn?: boolean; }) => Boolean(state.dialIn)
}));

interface IOptions {
    audioChoice?: PrejoinAudio;
    chosenByUser?: boolean;
    dialIn?: boolean;
    guestDialOut?: boolean;
    outboundCall?: boolean;
    prejoinConfig?: object;
    relayProtocol?: string;
}

const stateWith = ({
    audioChoice = PrejoinAudio.COMPUTER,
    chosenByUser = false,
    dialIn = true,
    guestDialOut = false,
    outboundCall = false,
    prejoinConfig = {},
    relayProtocol
}: IOptions = {}) => {
    return {
        'features/base/config': {
            guestDialOutStatusUrl: guestDialOut ? 'https://example.com/status' : undefined,
            guestDialOutUrl: guestDialOut ? 'https://example.com/call' : undefined,
            prejoinConfig: { enabled: true, ...prejoinConfig }
        },
        'features/base/premeeting': {
            preCallTestState: {
                result: { connected: Boolean(relayProtocol), durationMs: 10000, relayProtocol },
                status: 'finished'
            }
        },
        'features/prejoin': { audioChoice, audioChosenByUser: chosenByUser, showPrejoin: true },
        dialIn,
        outboundCall
    } as unknown as IReduxState;
};

describe('getPreCallTestDescriptionKey', () => {
    it('keeps the description when the audio choice is off', () => {
        expect(getPreCallTestDescriptionKey(stateWith({ prejoinConfig: { disableAudioChoice: true } })))
            .toBe('prejoin.connection.blocked.description');
    });

    it('keeps the description when phone audio is not offered', () => {
        expect(getPreCallTestDescriptionKey(stateWith({ dialIn: false })))
            .toBe('prejoin.connection.blocked.description');
    });

    it.each([
        [ 'phone audio picked by the app', { audioChoice: PrejoinAudio.CALL_ME }, 'descriptionPhonePicked' ],
        [ 'phone audio picked by the user', { audioChoice: PrejoinAudio.DIAL_IN, chosenByUser: true },
            'descriptionPhone' ],
        [ 'computer audio', { audioChoice: PrejoinAudio.COMPUTER, chosenByUser: true }, 'descriptionComputer' ],
        [ 'no audio', { audioChoice: PrejoinAudio.NONE, chosenByUser: true }, 'descriptionNone' ]
    ])('follows the choice on a blocked network: %s', (_, options, key) => {
        expect(getPreCallTestDescriptionKey(stateWith(options))).toBe(`prejoin.connection.blocked.${key}`);
    });

    it('points to phone audio when only TCP works', () => {
        expect(getPreCallTestDescriptionKey(stateWith({ relayProtocol: 'tcp' })))
            .toBe('prejoin.connection.udpBlocked.descriptionPhone');
    });

    it('has nothing to describe when UDP works', () => {
        expect(getPreCallTestDescriptionKey(stateWith({ relayProtocol: 'udp' }))).toBeUndefined();
    });
});

describe('phone audio options', () => {
    it('offers Call me through the guest dial-out service or a token that allows outbound calls', () => {
        expect(isPrejoinCallMeAvailable(stateWith())).toBe(false);
        expect(isPrejoinCallMeAvailable(stateWith({ guestDialOut: true }))).toBe(true);
        expect(isPrejoinCallMeAvailable(stateWith({ outboundCall: true }))).toBe(true);
    });

    it('offers no phone audio when the config hides joining by phone', () => {
        const state = stateWith({ guestDialOut: true, prejoinConfig: { hideExtraJoinButtons: [ 'by-phone' ] } });

        expect(isPrejoinCallMeAvailable(state)).toBe(false);
        expect(isPrejoinDialInAvailable(state)).toBe(false);
    });
});
