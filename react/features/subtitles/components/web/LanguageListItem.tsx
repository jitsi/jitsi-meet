import React, { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { makeStyles } from 'tss-react/mui';

import Icon from '../../../base/icons/components/Icon';
import { IconCheck } from '../../../base/icons/svg';
import { onActivationKey } from '../../../base/ui/functions.web';

interface ILanguageListItemProps {

    /**
     * Language string.
     */
    lang: string;

    /**
     * Callback for language selection.
     */
    onLanguageSelected: (lang: string) => void;

    /**
     * If language item is selected or not.
     */
    selected?: boolean;
    tabIndex: number;
}

const useStyles = makeStyles()(theme => {
    return {
        itemContainer: {
            display: 'flex',
            color: theme.palette.dialogSecondaryText,
            alignItems: 'center',
            fontSize: '0.875rem',
            cursor: 'pointer',
            padding: '5px 0',
            '&:hover, &:focus-visible': {
                backgroundColor: theme.palette.languageSelectorHover
            }
        },
        iconWrapper: {
            margin: '4px 10px',
            width: '22px',
            height: '22px'
        },
        activeItemContainer: {
            fontWeight: 700
        }
    };
});

/**
 * Component that renders the language list item.
 *
 * @returns {React$Element<any>}
 */

const LanguageListItem = ({
    lang,
    selected,
    onLanguageSelected,
    tabIndex
}: ILanguageListItemProps) => {
    const { classes: styles } = useStyles();
    const { t } = useTranslation();
    const onLanguageSelectedWrapper = useCallback(() => onLanguageSelected(lang), [ lang, onLanguageSelected ]);
    const onKeyDown = useMemo(() => onActivationKey(onLanguageSelectedWrapper), [ onLanguageSelectedWrapper ]);

    return (
        <div
            aria-checked = { Boolean(selected) }
            className = { `${styles.itemContainer} ${selected ? styles.activeItemContainer : ''}` }
            onClick = { onLanguageSelectedWrapper }
            onKeyDown = { onKeyDown }
            role = 'menuitemradio'
            tabIndex = { tabIndex }>
            <span className = { styles.iconWrapper }>{ selected
                && <Icon src = { IconCheck } /> }</span>
            { t(lang) }
        </div>
    );
};

export default LanguageListItem;
