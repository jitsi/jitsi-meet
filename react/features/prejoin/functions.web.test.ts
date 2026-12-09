import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import PermissionBlockedDialog from '../device-permissions/components/web/PermissionBlockedDialog';

import { PrejoinAudio } from './constants';
import {
    getPreCallTestDescriptionKey,
    getPrejoinAudioChoice,
    isDeviceStatusVisible,
    isPhoneAudioActive,
    isPrejoinAudioChoiceEnabled,
    isPrejoinCallMeAvailable,
    isPrejoinComputerAudioOff,
    isPrejoinDialInAvailable,
    isPrejoinPhoneAudioAvailable,
    isPrejoinPhoneAudioConfigured
} from './functions.web';

vi.mock('react-redux', () => ({ batch: (fn: () => void) => fn() }));
vi.mock('../base/conference/functions', () => ({}));
vi.mock('../base/config/functions.any', () => ({
    getDialOutStatusUrl: (state: IReduxState) => state['features/base/config'].guestDialOutStatusUrl,
    getDialOutUrl: (state: IReduxState) => state['features/base/config'].guestDialOutUrl
}));
vi.mock('../base/dialog/functions', () => ({
    isDialogOpen: (state: IReduxState, component: unknown) => state['features/base/dialog'].component === component
}));
vi.mock('../base/environment/environment', () => ({}));
vi.mock('../base/flags/functions', () => ({}));
vi.mock('../base/jwt/functions', () => ({
    isJwtFeatureEnabled: (state: { outboundCall?: boolean; }, feature: string, ifNotInFeatures: boolean) =>
        feature === 'outbound-call' ? state.outboundCall ?? ifNotInFeatures : false
}));
vi.mock('../base/lib-jitsi-meet', () => ({ JitsiTrackErrors: {}, browser: {}, default: {} }));
vi.mock('../base/media/functions', () => ({
    isAudioMuted: () => false,
    isVideoMutedByUser: () => false
}));
vi.mock('../base/tracks/actions.any', () => ({}));
vi.mock('../device-permissions/components/web/PermissionBlockedDialog', () => ({ default: 'PermissionBlockedDialog' }));
vi.mock('../invite/functions', () => ({
    isDialInEnabled: (state: { dialInConfigured?: boolean; }) => state.dialInConfigured ?? true,
    shouldDisplayDialIn: (dialIn: { available?: boolean; }) => Boolean(dialIn.available)
}));
vi.mock('../lobby/functions', () => ({}));
vi.mock('./actions.web', () => ({}));

const stateWith = (deviceStatusType: string, disablePermissionPromptDialog?: boolean) => ({
    'features/base/config': { disablePermissionPromptDialog },
    'features/base/dialog': {},
    'features/prejoin': { deviceStatusType }
}) as unknown as IReduxState;

const guidance = (kinds: string[]) => ({
    component: PermissionBlockedDialog,
    componentProps: { kinds }
});

const blockedState = ({ config = {}, dialog = guidance([ 'audio', 'video' ]), text = 'prejoin.errorNoPermissions' }: {
    config?: object; dialog?: object; text?: string; }) => ({
    'features/base/config': config,
    'features/base/dialog': dialog,
    'features/prejoin': { deviceStatusText: text, deviceStatusType: 'warning' }
}) as unknown as IReduxState;

describe('isDeviceStatusVisible', () => {
    it.each([
        [ 'pending', false ],
        [ 'ok', false ],
        [ 'warning', true ]
    ])('with the permission dialog, a %s status is visible: %s', (type, visible) => {
        expect(isDeviceStatusVisible(stateWith(type))).toBe(visible);
    });

    it.each([ 'pending', 'ok', 'warning' ])('without the permission dialog, shows a %s status', type => {
        expect(isDeviceStatusVisible(stateWith(type, true))).toBe(true);
    });

    it.each([
        [ 'startSilent', { startSilent: true } ],
        [ 'disableInitialGUM before any track', { disableInitialGUM: true } ]
    ])('hides a warning with %s', (_, config) => {
        expect(isDeviceStatusVisible({
            'features/base/config': config,
            'features/base/dialog': {},
            'features/prejoin': { deviceStatusType: 'warning' }
        } as unknown as IReduxState)).toBe(false);
    });

    it.each([
        [ 'both devices', {} ],
        [ 'the camera', { dialog: guidance([ 'video' ]), text: 'prejoin.errorNoCameraPermission' } ],
        [ 'the microphone', { dialog: guidance([ 'audio' ]), text: 'prejoin.errorNoMicPermission' } ],
        [ 'the camera, in the dialog about both', { text: 'prejoin.errorNoCameraPermission' } ]
    ])('hides the warning about blocked access to %s while the guidance dialog explains it', (_, options) => {
        expect(isDeviceStatusVisible(blockedState(options))).toBe(false);
    });

    it.each([
        [ 'the guidance dialog is closed', { dialog: {} } ],
        [ 'another dialog is open', {
            dialog: {
                component: 'PermissionPromptDialog',
                componentProps: { kinds: [ 'audio', 'video' ] }
            }
        } ],
        [ 'the dialog explains only one of the devices', { dialog: guidance([ 'video' ]) } ],
        [ 'the permission dialog is turned off', { config: { disablePermissionPromptDialog: true } } ],
        [ 'the warning is about something else', { text: 'deviceError.cameraError' } ]
    ])('shows the warning about blocked access when %s', (_, options) => {
        expect(isDeviceStatusVisible(blockedState(options))).toBe(true);
    });
});

interface IOptions {
    audioChoice?: PrejoinAudio;
    dialIn?: boolean;
    dialInConfigured?: boolean;
    guestDialOut?: boolean;
    knocking?: boolean;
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

const prejoinState = ({
    audioChoice = PrejoinAudio.COMPUTER,
    dialIn = true,
    dialInConfigured,
    guestDialOut = false,
    knocking = false,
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
        'features/lobby': { knocking },
        'features/prejoin': { audioChoice, showPrejoin },
        dialInConfigured,
        outboundCall
    } as unknown as IReduxState;
};

describe('getPreCallTestDescriptionKey', () => {
    it('keeps the description when the audio choice is off', () => {
        expect(getPreCallTestDescriptionKey(prejoinState({ prejoinConfig: { disableAudioChoice: true } })))
            .toBe('prejoin.connection.blocked.description');
    });

    it('keeps the description when phone audio is not offered', () => {
        expect(getPreCallTestDescriptionKey(prejoinState({ dialIn: false })))
            .toBe('prejoin.connection.blocked.description');
    });

    it('keeps the description off the prejoin screen, e.g. in the meeting', () => {
        expect(getPreCallTestDescriptionKey(prejoinState({ showPrejoin: false })))
            .toBe('prejoin.connection.blocked.description');
    });

    it('keeps the description while knocking in the lobby, as the user has already joined with their audio', () => {
        expect(getPreCallTestDescriptionKey(prejoinState({ knocking: true })))
            .toBe('prejoin.connection.blocked.description');
    });

    it('points to phone audio when calls are blocked', () => {
        expect(getPreCallTestDescriptionKey(prejoinState()))
            .toBe('prejoin.connection.blocked.descriptionComputer');
    });

    it('keeps the description when only TCP works, as computer audio still connects', () => {
        expect(getPreCallTestDescriptionKey(prejoinState({ network: 'udpBlocked' })))
            .toBe('prejoin.connection.udpBlocked.description');
    });

    it('has nothing to describe when UDP works', () => {
        expect(getPreCallTestDescriptionKey(prejoinState({ network: 'ok' }))).toBeUndefined();
    });
});

describe('phone audio options', () => {
    it('offers Call me through the guest dial-out service, even without dial-in', () => {
        expect(isPrejoinCallMeAvailable(prejoinState({ dialIn: false, guestDialOut: true }))).toBe(true);
    });

    it('offers Call me from the meeting only to a token that allows it, with dial-in to fall back to', () => {
        expect(isPrejoinCallMeAvailable(prejoinState())).toBe(false);
        expect(isPrejoinCallMeAvailable(prejoinState({ outboundCall: true }))).toBe(true);
        expect(isPrejoinCallMeAvailable(prejoinState({ dialIn: false, outboundCall: true }))).toBe(false);
    });

    it('offers no phone audio where the deployment has no dial-in or guest dial-out', () => {
        expect(isPrejoinPhoneAudioAvailable(prejoinState({ dialIn: false, outboundCall: true }))).toBe(false);
    });

    it('offers no phone audio with the audio choice disabled', () => {
        expect(isPrejoinPhoneAudioAvailable(prejoinState({ guestDialOut: true, prejoinConfig: { disableAudioChoice: true } })))
            .toBe(false);
    });

    it('offers no phone audio when the config hides joining by phone', () => {
        const state = prejoinState({ guestDialOut: true, prejoinConfig: { hideExtraJoinButtons: [ 'by-phone' ] } });

        expect(isPrejoinCallMeAvailable(state)).toBe(false);
        expect(isPrejoinDialInAvailable(state)).toBe(false);
    });
});

describe('isPrejoinPhoneAudioConfigured', () => {
    it('is set for dial-in before its numbers arrive, unlike the phone audio offered', () => {
        const state = prejoinState({ dialIn: false });

        expect(isPrejoinPhoneAudioAvailable(state)).toBe(false);
        expect(isPrejoinPhoneAudioConfigured(state)).toBe(true);
    });

    it('is set for the guest dial-out service alone', () => {
        expect(isPrejoinPhoneAudioConfigured(prejoinState({ dialInConfigured: false, guestDialOut: true }))).toBe(true);
    });

    it.each([
        [ 'the audio choice disabled', { prejoinConfig: { disableAudioChoice: true } } ],
        [ 'joining by phone hidden', { prejoinConfig: { hideExtraJoinButtons: [ 'by-phone' ] } } ],
        [ 'neither dial-in nor guest dial-out', { dialInConfigured: false } ]
    ])('is not set with %s', (_, options) => {
        expect(isPrejoinPhoneAudioConfigured(prejoinState(options))).toBe(false);
    });
});

describe('audio choice switch', () => {
    it('is on by default', () => {
        expect(isPrejoinAudioChoiceEnabled(prejoinState())).toBe(true);
    });

    it.each([ PrejoinAudio.CALL_ME, PrejoinAudio.DIAL_IN, PrejoinAudio.NONE ])(
        'reports computer audio while the choice is disabled, whatever is stored (%s)', audioChoice => {
            const state = prejoinState({ audioChoice, prejoinConfig: { disableAudioChoice: true } });

            expect(getPrejoinAudioChoice(state)).toBe(PrejoinAudio.COMPUTER);
            expect(isPrejoinComputerAudioOff(state)).toBe(false);
        });

    it.each([
        [ PrejoinAudio.COMPUTER, true, false ],
        [ PrejoinAudio.DIAL_IN, true, true ],
        [ PrejoinAudio.NONE, true, true ],
        [ PrejoinAudio.NONE, false, false ]
    ])('computer audio is off for %s on the prejoin screen: %s → %s', (audioChoice, showPrejoin, off) => {
        expect(isPrejoinComputerAudioOff(prejoinState({ audioChoice, showPrejoin }))).toBe(off);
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
