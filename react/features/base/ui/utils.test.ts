import { describe, expect, it } from 'vitest';

import * as jitsiTokens from './jitsiTokens.json';
import * as tokens from './tokens.json';
import { createColorTokens, createTypographyTokens } from './utils';

describe('base/ui utils', () => {
    describe('createColorTokens', () => {
        it('resolves tokens from tokens.json and jitsiTokens.json', () => {
            const colorMap = {
                primary: 'action01',
                surface: 'surface01'
            };

            expect(createColorTokens(colorMap)).toStrictEqual({
                primary: tokens.action01,
                surface: jitsiTokens.surface01
            });
        });

        it('propagates customTokens overrides through chained semantic references', () => {
            const colorMap = {
                baseBtn: 'action01',
                primaryBtn: 'baseBtn'
            };

            expect(createColorTokens(colorMap, { action01: '#123456' })).toStrictEqual({
                baseBtn: '#123456',
                primaryBtn: '#123456'
            });
        });

        it('keeps direct hex, rgb values, and unknown token names unchanged', () => {
            const colorMap = {
                hexColor: '#ABCDEF',
                rgbColor: 'rgba(1, 2, 3, 0.5)',
                unknownToken: 'nonExistentToken'
            };

            expect(createColorTokens(colorMap)).toStrictEqual({
                hexColor: '#ABCDEF',
                rgbColor: 'rgba(1, 2, 3, 0.5)',
                unknownToken: 'nonExistentToken'
            });
        });

        it('terminates safely on cyclic token references via the depth limit', () => {
            const colorMap = {
                loopA: 'loopB',
                loopB: 'loopA'
            };

            const resolved = createColorTokens(colorMap);

            expect(typeof resolved.loopA).toBe('string');
            expect(typeof resolved.loopB).toBe('string');
        });
    });

    describe('createTypographyTokens', () => {
        it('resolves named typography tokens and preserves inline definitions and unknown strings', () => {
            const inlineStyle = {
                fontFamily: 'CustomSans',
                fontSize: '1.25rem'
            };
            const typography = {
                body: 'body01',
                custom: inlineStyle,
                unknown: 'missingTypographyToken'
            };

            expect(createTypographyTokens(typography)).toStrictEqual({
                body: tokens.body01,
                custom: inlineStyle,
                unknown: 'missingTypographyToken'
            });
        });
    });
});
