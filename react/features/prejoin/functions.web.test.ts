import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import PermissionBlockedDialog from '../device-permissions/components/web/PermissionBlockedDialog';

import { isDeviceStatusVisible } from './functions.web';

vi.mock('react-redux', () => ({ batch: (fn: () => void) => fn() }));
vi.mock('../base/conference/functions', () => ({}));
vi.mock('../base/config/functions.any', () => ({}));
vi.mock('../base/dialog/functions', () => ({
    isDialogOpen: (state: IReduxState, component: unknown) => state['features/base/dialog'].component === component
}));
vi.mock('../base/environment/environment', () => ({}));
vi.mock('../base/flags/functions', () => ({}));
vi.mock('../base/lib-jitsi-meet', () => ({ JitsiTrackErrors: {}, browser: {}, default: {} }));
vi.mock('../base/media/functions', () => ({
    isAudioMuted: () => false,
    isVideoMutedByUser: () => false
}));
vi.mock('../base/tracks/actions.any', () => ({}));
vi.mock('../device-permissions/components/web/PermissionBlockedDialog', () => ({ default: 'PermissionBlockedDialog' }));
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
