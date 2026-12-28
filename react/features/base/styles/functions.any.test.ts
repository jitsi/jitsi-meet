import { describe, expect, it } from 'vitest';

import {
    StyleType,
    combineStyles,
    createStyleSheet,
    getRGBAFormat,
    styleTypeToObject
} from './functions.any';

describe('base/styles/functions.any', () => {
    describe('styleTypeToObject', () => {
        it('returns an empty object for a missing style', () => {
            expect(styleTypeToObject(undefined as unknown as StyleType)).toStrictEqual({});
        });

        it('returns a plain style by reference', () => {
            const style = { color: 'red' };

            expect(styleTypeToObject(style)).toBe(style);
        });

        it('flattens nested arrays with the last value winning, without mutating the input', () => {
            const first = Object.freeze({
                color: 'red',
                margin: 1
            });
            const nested = Object.freeze({ color: 'blue' });
            const last = Object.freeze({ margin: 0 });

            expect(styleTypeToObject([ first, [ nested, undefined as any ], last ] as StyleType[])).toStrictEqual({
                color: 'blue',
                margin: 0
            });
        });
    });

    describe('combineStyles', () => {
        const a = Object.freeze({ color: 'red' });
        const b = Object.freeze({ color: 'blue' });
        const c = Object.freeze({ margin: 1 });

        it('keeps the order of objects and arrays', () => {
            expect(combineStyles(a, b)).toStrictEqual([ a, b ]);
            expect(combineStyles([ a, b ], c)).toStrictEqual([ a, b, c ]);
            expect(combineStyles(a, [ b, c ])).toStrictEqual([ a, b, c ]);
        });

        it('skips missing styles', () => {
            const missing = undefined as unknown as StyleType;

            expect(combineStyles(missing, b)).toStrictEqual([ b ]);
            expect(combineStyles(a, missing)).toStrictEqual([ a ]);
            expect(combineStyles(missing, missing)).toStrictEqual([]);
        });

        it('returns a new array', () => {
            const styles = [ a ];

            expect(combineStyles(styles, b)).not.toBe(styles);
            expect(styles).toStrictEqual([ a ]);
        });
    });

    describe('createStyleSheet', () => {
        it('merges the overrides per style and ignores unknown ones', () => {
            const styles = Object.freeze({
                button: Object.freeze({
                    color: 'red',
                    margin: 1
                }),
                label: Object.freeze({ color: 'black' })
            });
            const overrides = Object.freeze({
                button: Object.freeze({ color: 'blue' }),
                unknown: Object.freeze({ color: 'white' })
            });

            expect(createStyleSheet(styles, overrides)).toStrictEqual({
                button: {
                    color: 'blue',
                    margin: 1
                },
                label: { color: 'black' }
            });
        });

        it('converts numeric sizes and drops the ones which are not numbers', () => {
            const styles = Object.freeze({
                box: Object.freeze({
                    height: '20',
                    minWidth: '50%',
                    width: '100%'
                }),
                zero: Object.freeze({
                    height: 0,
                    width: 10
                })
            });

            expect(createStyleSheet(styles)).toStrictEqual({
                box: {
                    height: 20,
                    minWidth: '50%'
                },
                zero: {
                    height: 0,
                    width: 10
                }
            });
        });
    });

    describe('getRGBAFormat', () => {
        it.each([
            [ '#1a2B3c', 0.5, '#1a2B3c80' ],
            [ '#1a2B3c', 0, '#1a2B3c00' ],
            [ '#1a2B3c', 1, '#1a2B3cff' ],
            [ '#1a2B3c', 0.01, '#1a2B3c03' ],
            [ '#aBc', 1, '#aaBBccff' ],
            [ 'rgb(1, 20,255)', 0.5, 'rgba(1, 20, 255, 0.5)' ]
        ])('applies the alpha to %s with %d', (color, alpha, expected) => {
            expect(getRGBAFormat(color, alpha)).toBe(expected);
        });

        it.each([ 'white', '#12345', '#ggg', 'rgba(1, 2, 3, 0.1)' ])('returns %s unchanged', color => {
            expect(getRGBAFormat(color, 0.5)).toBe(color);
        });
    });
});
