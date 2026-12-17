import { IStore } from '../../app/types';
import { NoiseSuppressionEffect } from '../../stream-effects/noise-suppression/NoiseSuppressionEffect';
import { createVirtualBackgroundEffect } from '../../stream-effects/virtual-background';
import { backgroundEffectFailed } from '../../virtual-background/actions';
import { MEDIA_TYPE } from '../media/constants';

import { getLocalJitsiVideoTrack } from './functions.any';
import logger from './logger';

/**
 * Loads the enabled stream effects.
 *
 * @param {Object} store - The Redux store.
 * @param {string[]} [devices] - The track types being created; omitted means audio and video. The background effect
 * is only built for a camera ('video') track.
 * @returns {Promise} - A Promise which resolves when all effects are created.
 */
export default function loadEffects(store: IStore, devices?: string[]): Promise<any> {
    const start = window.performance.now();
    const state = store.getState();
    const virtualBackground = state['features/virtual-background'];
    const noiseSuppression = state['features/noise-suppression'];
    const { noiseSuppression: nsOptions } = state['features/base/config'];

    // Only camera tracks use the background effect; building it first costs Safari the click that started a share.
    const needsBackground = !devices || devices.includes(MEDIA_TYPE.VIDEO);

    const backgroundPromise = virtualBackground.backgroundEffectEnabled && needsBackground
        ? createVirtualBackgroundEffect(virtualBackground)
            .then(effect => {
                if (!effect) {
                    throw new Error('The background effect could not be created');
                }

                effect.onInferenceFailure = () => {
                    const track = getLocalJitsiVideoTrack(store.getState());

                    // A stale effect no longer on the local video track has already gone passthrough.
                    if (track?._streamEffect === effect) {
                        store.dispatch(backgroundEffectFailed(track));
                    }
                };

                return effect;
            })
            .catch((error: Error) => {
                logger.error('Failed to obtain the background effect instance with error: ', error);

                // Leave the state alone while the camera track still runs an effect (e.g. a settings preview failed).
                if (!getLocalJitsiVideoTrack(store.getState())?._streamEffect) {
                    store.dispatch(backgroundEffectFailed(undefined, 'effect creation failed'));
                }

                return undefined;
            })
        : Promise.resolve();

    const noiseSuppressionPromise = noiseSuppression?.enabled
        ? Promise.resolve(new NoiseSuppressionEffect(nsOptions))
        : Promise.resolve();

    return Promise.all([ backgroundPromise, noiseSuppressionPromise ]).then(effectsArray => {
        const end = window.performance.now();

        logger.debug(`(TIME) loadEffects() start=${start}, end=${end}, time=${end - start}`);

        return effectsArray;
    });
}
