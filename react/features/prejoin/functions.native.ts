import { IReduxState } from '../app/types';

export * from './functions.any';

/**
 * Selector for determining if the device status strip is visible or not, it shows only on web.
 *
 * @param {IReduxState} _state - The state of the app.
 * @returns {boolean}
 */
export function isDeviceStatusVisible(_state: IReduxState): boolean {
    return false;
}
