import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { TextProps } from 'react-native';
import { expect, it, vi } from 'vitest';

import { IReduxState } from '../../app/types';
import { REACT_I18NEXT_OPTIONS } from '../i18n/constants';
import i18n from '../i18n/i18next';

import getUnsafeRoomText from './getUnsafeRoomText.native';

vi.mock('react-native', () => ({
    Text: ({ accessibilityRole, children }: TextProps) =>
        React.createElement(accessibilityRole === 'link' ? 'a' : 'span', null, children)
}));
vi.mock('../ui/components/BaseTheme.native', () => ({
    default: { palette: { action01: 'blue' } }
}));
vi.mock('../i18n/i18next', async () => {
    const { default: i18next } = await import('i18next');

    return { default: i18next.createInstance() };
});

it('keeps the native link and punctuation where the translation places them', async () => {
    await i18n.init({
        lng: 'en',
        react: REACT_I18NEXT_OPTIONS,
        resources: {
            en: {
                translation: {
                    security: {
                        insecureRoomNameWarningWeb: '<0>Meeting safety</0>: {{recommendAction}}!',
                        unsafeRoomActions: { welcome: 'Choose a different name' }
                    }
                }
            }
        }
    });

    const state = { 'features/base/config': {} } as IReduxState;
    const warning = getUnsafeRoomText(state, i18n.t.bind(i18n), 'welcome');

    expect(renderToStaticMarkup(warning)).toBe('<span><a>Meeting safety</a>: Choose a different name!</span>');
});
