import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { IConfig } from '../base/config/configType';

import { getBreakoutRoomsConfig } from './functions';

// The real modules pull in lib-jitsi-meet, i18n and the legacy UI. getBreakoutRoomsConfig uses neither of them, and an
// empty mock fails only when a name of it is read, not when ./functions imports another one.
vi.mock('../base/conference/functions', () => ({}));
vi.mock('../base/participants/functions', () => ({}));

/**
 * Creates a redux state with the given config.
 *
 * @param {IConfig} config - The config.
 * @returns {IReduxState}
 */
function createState(config: IConfig): IReduxState {
    return { 'features/base/config': config } as unknown as IReduxState;
}

describe('getBreakoutRoomsConfig', () => {
    it('returns the same empty config on every call when breakoutRooms is not configured', () => {
        const first = getBreakoutRoomsConfig(createState({}));
        const second = getBreakoutRoomsConfig(createState({}));

        expect(first).toEqual({});
        expect(second).toBe(first);
        expect(Object.isFrozen(first)).toBe(true);
    });

    it('returns the configured breakoutRooms unchanged', () => {
        const breakoutRooms = {
            hideAddRoomButton: true,
            hideAutoAssignButton: false,
            hideJoinRoomButton: true
        };

        const config = getBreakoutRoomsConfig(createState({ breakoutRooms }));

        expect(config).toBe(breakoutRooms);
        expect(config).toEqual({
            hideAddRoomButton: true,
            hideAutoAssignButton: false,
            hideJoinRoomButton: true
        });
    });
});
