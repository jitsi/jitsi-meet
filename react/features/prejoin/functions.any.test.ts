import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';

import { isDeviceStatusVisible } from './functions.any';

vi.mock('../base/conference/functions', () => ({}));
vi.mock('../base/config/functions.any', () => ({}));
vi.mock('../base/flags/functions', () => ({}));
vi.mock('../base/media/functions', () => ({
    isAudioMuted: () => false,
    isVideoMutedByUser: () => false
}));
vi.mock('../lobby/functions', () => ({}));

const stateWith = (deviceStatusType: string, disablePermissionPromptDialog?: boolean) => ({
    'features/base/config': { disablePermissionPromptDialog },
    'features/prejoin': { deviceStatusType }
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
});
