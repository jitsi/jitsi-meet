// @vitest-environment happy-dom

import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';

import { PrejoinAudio } from './constants';
import {
    getPreCallTestDescriptionKey,
    getPrejoinAudioChoice,
    isPhoneAudioActive,
    isPrejoinAudioChoiceEnabled,
    isPrejoinCallMeAvailable,
    isPrejoinComputerAudioOff,
    isPrejoinDialInAvailable,
    isPrejoinPhoneAudioAvailable
} from './functions.web';

vi.mock('./actions.web', () => ({ setPrejoinDeviceErrors: vi.fn() }));
vi.mock('../base/conference/functions', () => ({}));
vi.mock('../base/config/functions.any', () => ({
    getDialOutStatusUrl: (state: IReduxState) => state['features/base/config'].guestDialOutStatusUrl,
    getDialOutUrl: (state: IReduxState) => state['features/base/config'].guestDialOutUrl
}));
vi.mock('../base/flags/functions', () => ({}));
vi.mock('../base/jwt/functions', () => ({
    isJwtFeatureEnabled: (state: { outboundCall?: boolean; }, feature: string, ifNotInFeatures: boolean) =>
        feature === 'outbound-call' ? state.outboundCall ?? ifNotInFeatures : false
}));
vi.mock('../base/lib-jitsi-meet', () => ({}));
vi.mock('../base/media/functions', () => ({}));
vi.mock('../base/tracks/actions.any', () => ({ trackAdded: vi.fn() }));
vi.mock('../invite/functions', () => ({
    isDialInEnabled: () => true,
    shouldDisplayDialIn: (dialIn: { available?: boolean; }) => Boolean(dialIn.available)
}));
vi.mock('../lobby/functions', () => ({}));

interface IOptions {
    audioChoice?: PrejoinAudio;
    chosenByUser?: boolean;
    dialIn?: boolean;
    guestDialOut?: boolean;
    network?: 'blocked' | 'ok' | 'udpBlocked';
    outboundCall?: boolean;
    prejoinConfig?: object;
    showPrejoin?: boolean;
}

const RESULTS = {
    blocked: { connected: false, durationMs: 10000 },
    ok: { connected: true, durationMs: 300, relayProtocol: 'udp' },
    udpBlocked: { connected: true, durationMs: 400, relayProtocol: 'tcp' }
};

const stateWith = ({
    audioChoice = PrejoinAudio.COMPUTER,
    chosenByUser = false,
    dialIn = true,
    guestDialOut = false,
    network = 'blocked',
    outboundCall,
    prejoinConfig = {},
    showPrejoin = true
}: IOptions = {}) => {
    return {
        'features/base/config': {
            guestDialOutStatusUrl: guestDialOut ? 'https://example.com/status' : undefined,
            guestDialOutUrl: guestDialOut ? 'https://example.com/call' : undefined,
            prejoinConfig: { enabled: true, ...prejoinConfig }
        },
        'features/base/premeeting': {
            preCallTestState: { result: RESULTS[network], status: 'FINISHED' }
        },
        'features/invite': { available: dialIn },
        'features/prejoin': { audioChoice, audioChosenByUser: chosenByUser, showPrejoin },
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

    it('keeps the description off the prejoin screen, e.g. in the lobby', () => {
        expect(getPreCallTestDescriptionKey(stateWith({ showPrejoin: false })))
            .toBe('prejoin.connection.blocked.description');
    });

    it.each([
        [ 'phone audio picked by the app', { audioChoice: PrejoinAudio.CALL_ME, guestDialOut: true },
            'descriptionPhonePicked' ],
        [ 'phone audio picked by the user', { audioChoice: PrejoinAudio.DIAL_IN, chosenByUser: true },
            'descriptionPhone' ],
        [ 'computer audio', { audioChoice: PrejoinAudio.COMPUTER, chosenByUser: true }, 'descriptionComputer' ],
        [ 'no audio', { audioChoice: PrejoinAudio.NONE, chosenByUser: true }, 'descriptionNone' ]
    ])('follows the choice on a blocked network: %s', (_, options, key) => {
        expect(getPreCallTestDescriptionKey(stateWith(options))).toBe(`prejoin.connection.blocked.${key}`);
    });

    it('points to phone audio when only TCP works', () => {
        expect(getPreCallTestDescriptionKey(stateWith({ network: 'udpBlocked' })))
            .toBe('prejoin.connection.udpBlocked.descriptionPhone');
    });

    it('has nothing to describe when UDP works', () => {
        expect(getPreCallTestDescriptionKey(stateWith({ network: 'ok' }))).toBeUndefined();
    });
});

describe('phone audio options', () => {
    it('offers Call me through the guest dial-out service, even without dial-in', () => {
        expect(isPrejoinCallMeAvailable(stateWith({ dialIn: false, guestDialOut: true }))).toBe(true);
    });

    it('offers Call me from the meeting only to a token that allows it, with dial-in to fall back to', () => {
        expect(isPrejoinCallMeAvailable(stateWith())).toBe(false);
        expect(isPrejoinCallMeAvailable(stateWith({ outboundCall: true }))).toBe(true);
        expect(isPrejoinCallMeAvailable(stateWith({ dialIn: false, outboundCall: true }))).toBe(false);
    });

    it('offers no phone audio where the deployment has no dial-in or guest dial-out', () => {
        expect(isPrejoinPhoneAudioAvailable(stateWith({ dialIn: false, outboundCall: true }))).toBe(false);
    });

    it('offers no phone audio when the config hides joining by phone', () => {
        const state = stateWith({ guestDialOut: true, prejoinConfig: { hideExtraJoinButtons: [ 'by-phone' ] } });

        expect(isPrejoinCallMeAvailable(state)).toBe(false);
        expect(isPrejoinDialInAvailable(state)).toBe(false);
    });
});

describe('audio choice switch', () => {
    it('is on by default', () => {
        expect(isPrejoinAudioChoiceEnabled(stateWith())).toBe(true);
    });

    it.each([ PrejoinAudio.CALL_ME, PrejoinAudio.DIAL_IN, PrejoinAudio.NONE ])(
        'reports computer audio while the choice is disabled, whatever is stored (%s)', audioChoice => {
            const state = stateWith({ audioChoice, prejoinConfig: { disableAudioChoice: true } });

            expect(getPrejoinAudioChoice(state)).toBe(PrejoinAudio.COMPUTER);
            expect(isPrejoinComputerAudioOff(state)).toBe(false);
        });

    it.each([
        [ PrejoinAudio.COMPUTER, true, false ],
        [ PrejoinAudio.DIAL_IN, true, true ],
        [ PrejoinAudio.NONE, true, true ],
        [ PrejoinAudio.NONE, false, false ]
    ])('computer audio is off for %s on the prejoin screen: %s → %s', (audioChoice, showPrejoin, off) => {
        expect(isPrejoinComputerAudioOff(stateWith({ audioChoice, showPrejoin }))).toBe(off);
    });
});

describe('isPhoneAudioActive', () => {
    it('is false without the prejoin state, as on mobile', () => {
        expect(isPhoneAudioActive({} as IReduxState)).toBe(false);
    });

    it('follows the prejoin state', () => {
        expect(isPhoneAudioActive({ 'features/prejoin': { phoneAudioActive: true } } as unknown as IReduxState))
            .toBe(true);
    });
});
