import { beforeEach, describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';

import ColorSchemeRegistry from './ColorSchemeRegistry';
import defaultScheme from './defaultScheme';
import { schemeColor } from './functions';

describe('ColorSchemeRegistry', () => {
    beforeEach(() => {
        ColorSchemeRegistry.clear();
    });

    it('resolves a component color from defaultScheme', () => {
        ColorSchemeRegistry.register('Toolbox', {
            backgroundColor: schemeColor('hangup')
        });

        expect(ColorSchemeRegistry.get({} as IReduxState, 'Toolbox')).toStrictEqual({
            backgroundColor: defaultScheme.Toolbox.hangup
        });
    });

    it('falls back to _defaultTheme when the component does not define the color', () => {
        ColorSchemeRegistry.register('Toolbox', {
            color: schemeColor('text')
        });

        expect(ColorSchemeRegistry.get({} as IReduxState, 'Toolbox')).toStrictEqual({
            color: defaultScheme._defaultTheme.text
        });
    });

    it('overrides default colors with features/base/color-scheme state', () => {
        ColorSchemeRegistry.register('Toolbox', {
            backgroundColor: schemeColor('hangup'),
            color: schemeColor('text')
        });

        const state = {
            'features/base/color-scheme': {
                _defaultTheme: {
                    text: 'rgb(1, 2, 3)'
                },
                Toolbox: {
                    hangup: 'rgb(9, 8, 7)'
                }
            }
        } as unknown as IReduxState;

        expect(ColorSchemeRegistry.get(state, 'Toolbox')).toStrictEqual({
            backgroundColor: 'rgb(9, 8, 7)',
            color: 'rgb(1, 2, 3)'
        });
    });

    it('resolves nested style objects and arrays while leaving plain values unchanged', () => {
        ColorSchemeRegistry.register('Toolbox', {
            nested: {
                backgroundColor: schemeColor('hangup'),
                padding: 8
            },
            list: [
                { color: schemeColor('text') },
                { opacity: 0.5 }
            ],
            plain: 'solid'
        });

        expect(ColorSchemeRegistry.get({} as IReduxState, 'Toolbox')).toStrictEqual({
            nested: {
                backgroundColor: defaultScheme.Toolbox.hangup,
                padding: 8
            },
            list: [
                { color: defaultScheme._defaultTheme.text },
                { opacity: 0.5 }
            ],
            plain: 'solid'
        });
    });

    it('caches the resolved style until clear() is called or the component is re-registered', () => {
        const overrideState = {
            'features/base/color-scheme': {
                Toolbox: {
                    hangup: 'rgb(10, 20, 30)'
                }
            }
        } as unknown as IReduxState;

        ColorSchemeRegistry.register('Toolbox', {
            backgroundColor: schemeColor('hangup')
        });

        const first = ColorSchemeRegistry.get({} as IReduxState, 'Toolbox');

        expect(ColorSchemeRegistry.get(overrideState, 'Toolbox')).toBe(first);

        ColorSchemeRegistry.clear();
        expect(ColorSchemeRegistry.get(overrideState, 'Toolbox')).toStrictEqual({
            backgroundColor: 'rgb(10, 20, 30)'
        });

        ColorSchemeRegistry.register('Toolbox', {
            backgroundColor: schemeColor('button')
        });
        expect(ColorSchemeRegistry.get({} as IReduxState, 'Toolbox')).toStrictEqual({
            backgroundColor: defaultScheme.Toolbox.button
        });
    });
});
