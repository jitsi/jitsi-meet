import { describe, expect, it } from 'vitest';

import { NATIVE_VOLUME_SLIDER_SCALE } from './constants';
import { sliderPositionToVolume, volumeToSliderPosition } from './functions.native';

describe('native volume slider conversion', () => {
    it('maps the lower half of the slider to a gain below one', () => {
        expect(sliderPositionToVolume(0)).toBe(0);
        expect(sliderPositionToVolume(5)).toBe(0.5);
        expect(sliderPositionToVolume(10)).toBe(1);
    });

    it('maps the upper half of the slider to a boosted gain', () => {
        expect(sliderPositionToVolume(11)).toBe(2);
        expect(sliderPositionToVolume(NATIVE_VOLUME_SLIDER_SCALE)).toBe(10);
    });

    it('is the exact inverse for every slider position', () => {
        for (let position = 0; position <= NATIVE_VOLUME_SLIDER_SCALE; position++) {
            expect(volumeToSliderPosition(sliderPositionToVolume(position))).toBeCloseTo(position, 10);
        }
    });

    it('keeps silent and normal volume where they were set', () => {
        expect(volumeToSliderPosition(0)).toBe(0);
        expect(volumeToSliderPosition(1)).toBe(10);
        expect(volumeToSliderPosition(6)).toBe(15);
    });

    it('handles fractional slider positions', () => {
        expect(volumeToSliderPosition(sliderPositionToVolume(7.3))).toBeCloseTo(7.3, 10);
        expect(volumeToSliderPosition(sliderPositionToVolume(12.6))).toBeCloseTo(12.6, 10);
    });

    it('clamps gains outside the slider range', () => {
        expect(volumeToSliderPosition(-1)).toBe(0);
        expect(volumeToSliderPosition(50)).toBe(NATIVE_VOLUME_SLIDER_SCALE);
    });
});
