import React from 'react';
import { makeStyles } from 'tss-react/mui';

import Icon from '../../../../base/icons/components/Icon';
import { IconArrowDown } from '../../../../base/icons/svg';

interface IProps {

    /**
     * Country object of the entry.
     */
    country: { code: string; dialCode: string; name: string; };

    /**
     * Whether the country dropdown is open.
     */
    expanded: boolean;

    /**
     * Click handler for the selector.
     */
    onClick: () => void;
}

const useStyles = makeStyles()(theme => {
    return {
        container: {
            border: 0,
            font: 'inherit',
            textAlign: 'left',
            padding: '8px 10px',
            display: 'flex',
            alignItems: 'center',
            cursor: 'pointer',
            backgroundColor: theme.palette.prejoinCountryPickerBackground,
            borderRight: `1px solid ${theme.palette.prejoinCountryPickerBorder}`,
            color: theme.palette.prejoinCountryPickerText,
            ...theme.typography.bodyShortRegular,
            position: 'relative',
            width: '88px',
            borderTopLeftRadius: theme.shape.borderRadius,
            borderBottomLeftRadius: theme.shape.borderRadius
        },

        text: {
            flexGrow: 1
        },

        flag: {
            marginRight: theme.spacing(2)
        }
    };
});

/**
 * This component displays the country selector with the flag.
 *
 * @returns {ReactElement}
 */
function CountrySelector({ country: { code, dialCode }, expanded, onClick }: IProps) {
    const { classes, cx } = useStyles();

    return (
        <button
            aria-expanded = { expanded }
            aria-haspopup = { true }
            className = { classes.container }
            onClick = { onClick }
            type = 'button'>
            <div className = { cx(classes.flag, 'iti-flag', code) } />
            <span className = { classes.text }>{`+${dialCode}`}</span>
            <Icon
                size = { 16 }
                src = { IconArrowDown } />
        </button>
    );
}

export default CountrySelector;
