import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';

import { isDeviceStatusVisible } from './functions.any';

vi.mock('../base/conference/functions', () => ({}));
vi.mock('../base/config/functions.any', () => ({}));
vi.mock('../base/environment/environment', () => ({}));
vi.mock('../base/flags/functions', () => ({}));
vi.mock('../base/lib-jitsi-meet', () => ({ JitsiTrackErrors: {}, browser: {}, default: {} }));
vi.mock('../base/media/functions', () => ({
    isAudioMuted: () => false,
    isVideoMutedByUser: () => false
}));
vi.mock('../lobby/functions', () => ({}));

const stateWith = (deviceStatusType: string, disablePermissionPromptDialog?: boolean) => ({
    'features/base/config': { disablePermissionPromptDialog },
    'features/base/devices': {},
    'features/prejoin': { deviceStatusType }
}) as unknown as IReduxState;

const deniedState = ({ config = {}, denied = [ 'audio', 'video' ], text = 'prejoin.errorNoPermissions' }: {
    config?: object; denied?: string[]; text?: string; }) => ({
    'features/base/config': config,
    'features/base/devices': {
        permissionStatus: Object.fromEntries(denied.map(kind => [ kind, { reason: 'browser', state: 'denied' } ]))
    },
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
            'features/prejoin': { deviceStatusType: 'warning' }
        } as unknown as IReduxState)).toBe(false);
    });

    it.each([
        [ 'both devices', {} ],
        [ 'the camera', { denied: [ 'video' ], text: 'prejoin.errorNoCameraPermission' } ],
        [ 'the microphone', { denied: [ 'audio' ], text: 'prejoin.errorNoMicPermission' } ]
    ])('hides the warning about blocked access to %s that the guidance dialog explains', (_, options) => {
        expect(isDeviceStatusVisible(deniedState(options))).toBe(false);
    });

    it.each([
        [ 'the guidance dialog is turned off', { config: { disablePermissionGuidanceDialog: true } } ],
        [ 'the permission status is unknown', { denied: [] } ],
        [ 'the dialog explains only one of the devices', { denied: [ 'video' ] } ],
        [ 'the permission dialog is turned off', { config: { disablePermissionPromptDialog: true } } ],
        [ 'the warning is about something else', { text: 'deviceError.cameraError' } ]
    ])('shows the warning about blocked access when %s', (_, options) => {
        expect(isDeviceStatusVisible(deniedState(options))).toBe(true);
    });
});
