import React from 'react';
import { Text, TextStyle, TouchableOpacity, ViewStyle } from 'react-native';

import Icon from '../../../base/icons/components/Icon';
import { IconArrowDown } from '../../../base/icons/svg';
import BaseTheme from '../../../base/ui/components/BaseTheme.native';

import styles from './styles';

interface IProps {
    onPress: () => void;
    text: string;
}

/**
 * Renders a shortcut to the first unread chat message.
 *
 * @param {IProps} props - The button props.
 * @returns {React.ReactElement}
 */
export default function NewMessagesButton({ onPress, text }: IProps) {
    return (
        <TouchableOpacity
            accessibilityLabel = { text }
            accessibilityRole = 'button'
            onPress = { onPress }
            style = { styles.newMessagesButton as ViewStyle }>
            <Icon
                color = { BaseTheme.palette.icon04 }
                size = { 20 }
                src = { IconArrowDown } />
            <Text style = { styles.newMessagesButtonText as TextStyle }>
                { text }
            </Text>
        </TouchableOpacity>
    );
}
