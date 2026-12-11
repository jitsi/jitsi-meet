import React from 'react';
import { Text } from 'react-native';

import { IReduxState } from '../../app/types';
import TranslationWithMarkup from '../i18n/components/TranslationWithMarkup';
import Link from '../react/components/native/Link';
import BaseTheme from '../ui/components/BaseTheme.native';

import { SECURITY_URL } from './contants';

/**
 * Gets the unsafe room text for the given context.
 *
 * @param {IReduxState} state - The redux state.
 * @param {Function} t - The translation function.
 * @param {'meeting'|'prejoin'|'welcome'} context - The given context of the warning.
 * @returns {Text}
 */
export default function getUnsafeRoomText(state: IReduxState, t: Function, context: 'meeting' | 'prejoin' | 'welcome') {
    const securityUrl = state['features/base/config'].legalUrls?.security ?? SECURITY_URL;
    const link = React.createElement(Link, {
        children: null,
        style: { color: BaseTheme.palette.action01 },
        url: securityUrl
    });

    return React.createElement(Text, null, React.createElement(TranslationWithMarkup, {
        components: [ link ],
        i18nKey: 'security.insecureRoomNameWarningWeb',
        values: { recommendAction: t(`security.unsafeRoomActions.${context}`) }
    }));
}
