/* eslint-disable react/no-multi-comp */
import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TextStyle, TouchableOpacity, View, ViewStyle } from 'react-native';
import { useSelector } from 'react-redux';

import { getQuickReactions } from '../../functions';

import styles from './styles';

interface IProps {
    onSelect: (emoji: string) => void;
}

interface IItemProps {
    emoji: string;
    label: string;
    onSelect: (emoji: string) => void;
}

/**
 * One quick reaction button.
 *
 * @returns {JSX.Element}
 */
const EmojiItem = ({ emoji, label, onSelect }: IItemProps) => {
    const onPress = useCallback(() => onSelect(emoji), [ emoji, onSelect ]);

    return (
        <TouchableOpacity
            accessibilityLabel = { label }
            accessibilityRole = 'button'
            onPress = { onPress }
            style = { styles.emojiSelectorItem as ViewStyle }>
            <Text style = { styles.emojiSelectorEmoji as TextStyle }>{ emoji }</Text>
        </TouchableOpacity>
    );
};

/**
 * The row of quick reactions, the same set as the web EmojiSelector.
 *
 * @returns {JSX.Element}
 */
const EmojiSelector = ({ onSelect }: IProps) => {
    const { t } = useTranslation();
    const quickReactions = useSelector(getQuickReactions);

    return (
        <View style = { styles.emojiSelector as ViewStyle }>
            { quickReactions.map(({ emoji, labelKey }) => (
                <EmojiItem
                    emoji = { emoji }
                    key = { emoji }
                    label = { labelKey ? t(labelKey) : emoji }
                    onSelect = { onSelect } />
            )) }
        </View>
    );
};

export default EmojiSelector;
