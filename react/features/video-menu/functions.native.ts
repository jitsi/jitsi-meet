import { NATIVE_VOLUME_SLIDER_SCALE } from './constants';

const SLIDER_UNITY_POSITION = 10;
const SLIDER_BOOST_OFFSET = 9;

/**
 * Converts a native volume slider position to a playout gain.
 *
 * @param {number} position - The slider position, 0 to {@code NATIVE_VOLUME_SLIDER_SCALE}.
 * @returns {number}
 */
export function sliderPositionToVolume(position: number): number {
    return position <= SLIDER_UNITY_POSITION
        ? position / SLIDER_UNITY_POSITION
        : position - SLIDER_BOOST_OFFSET;
}

/**
 * Converts a playout gain back to the native volume slider position that produces it.
 *
 * @param {number} volume - The playout gain.
 * @returns {number}
 */
export function volumeToSliderPosition(volume: number): number {
    const position = volume <= 1
        ? volume * SLIDER_UNITY_POSITION
        : volume + SLIDER_BOOST_OFFSET;

    return Math.min(Math.max(position, 0), NATIVE_VOLUME_SLIDER_SCALE);
}
