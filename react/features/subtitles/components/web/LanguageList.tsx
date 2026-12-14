import React, { useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { makeStyles } from 'tss-react/mui';

import LanguageListItem from './LanguageListItem';

interface ILanguageListProps {
    items: Array<ILanguageItem>;
    onLanguageSelected: (lang: string) => void;
    selectedLanguage: string;
}

const useStyles = makeStyles()(() => {
    return {
        itemsContainer: {
            display: 'flex',
            flexFlow: 'column'
        }
    };
});


interface ILanguageItem {
    id: string;
    lang: string;
    selected: boolean;
}

/**
 * Component that renders the security options dialog.
 *
 * @returns {React$Element<any>}
 */
const LanguageList = ({
    items,
    onLanguageSelected
}: ILanguageListProps) => {
    const { classes: styles } = useStyles();
    const { t } = useTranslation();
    const listRef = useRef<HTMLDivElement>(null);
    const focusedIndex = Math.max(items.findIndex(item => item.selected), 0);

    const onKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
        const options = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
        const current = options.indexOf(e.target as HTMLElement);
        let next: number | undefined;

        if (e.key === 'ArrowDown') {
            next = (current + 1) % options.length;
        } else if (e.key === 'ArrowUp') {
            next = (current - 1 + options.length) % options.length;
        } else if (e.key === 'Home') {
            next = 0;
        } else if (e.key === 'End') {
            next = options.length - 1;
        }

        if (next !== undefined && options.length) {
            e.preventDefault();
            options[next].focus();
        }
    }, []);

    const listItems = items.map((item, index) => (
        <LanguageListItem
            key = { item.id }
            lang = { item.lang }
            onLanguageSelected = { onLanguageSelected }
            selected = { item.selected }
            tabIndex = { index === focusedIndex ? 0 : -1 } />
    ));

    return (
        <div
            aria-label = { t('transcribing.subtitles') }
            className = { styles.itemsContainer }
            onKeyDown = { onKeyDown }
            ref = { listRef }
            role = 'menu'>
            {listItems}
        </div>
    );
};

export default LanguageList;
