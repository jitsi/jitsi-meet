import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { makeStyles } from 'tss-react/mui';

import { countries } from '../../../utils';

import CountryRow from './CountryRow';

interface IProps {

    /**
     * Whether the focus has settled inside the popover and the active row may take it.
     */
    focusActive?: boolean;

    /**
     * Click handler for a single entry.
     */
    onEntryClick: Function;

    /**
     * Code of the country the picker currently holds.
     */
    selectedCode?: string;
}

const useStyles = makeStyles()(theme => {
    return {
        container: {
            height: '190px',
            width: '343px',
            overflowY: 'auto',
            backgroundColor: theme.palette.prejoinCountryPickerBackground
        }
    };
});

/**
 * This component displays the dropdown for the country picker.
 *
 * @returns {ReactElement}
 */
function CountryDropdown({ focusActive, onEntryClick, selectedCode }: IProps) {
    const { classes } = useStyles();
    const { t } = useTranslation();
    const containerRef = useRef<HTMLDivElement>(null);
    const selectedIndex = countries.findIndex(({ code }) => code === selectedCode);
    const [ activeIndex, setActiveIndex ] = useState(selectedIndex === -1 ? 0 : selectedIndex);

    const focusRow = useCallback((index: number) => {
        const row = containerRef.current?.children[index] as HTMLElement | undefined;

        row?.focus({ preventScroll: true });
        row?.scrollIntoView({ block: 'nearest' });
    }, []);

    useEffect(() => {
        if (focusActive) {
            focusRow(activeIndex);
        }
    }, [ focusActive ]);

    const onKeyDown = useCallback((e: React.KeyboardEvent) => {
        const last = countries.length - 1;
        let next;

        switch (e.key) {
        case 'ArrowDown':
            next = Math.min(activeIndex + 1, last);
            break;
        case 'ArrowUp':
            next = Math.max(activeIndex - 1, 0);
            break;
        case 'Home':
            next = 0;
            break;
        case 'End':
            next = last;
            break;
        default:
            return;
        }

        e.preventDefault();
        setActiveIndex(next);
        focusRow(next);
    }, [ activeIndex, focusRow ]);

    return (
        <div
            aria-label = { t('prejoin.countryList') }
            className = { classes.container }
            // eslint-disable-next-line react/jsx-no-bind
            onKeyDown = { onKeyDown }
            ref = { containerRef }
            role = 'listbox'>
            {countries.map((country, index) => (
                <CountryRow
                    country = { country }
                    key = { `${country.code}` }
                    onEntryClick = { onEntryClick }
                    selected = { country.code === selectedCode }
                    tabIndex = { index === activeIndex ? 0 : -1 } />
            ))}
        </div>
    );
}

export default CountryDropdown;
