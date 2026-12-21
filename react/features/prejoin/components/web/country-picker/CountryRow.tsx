import React from 'react';
import { makeStyles } from 'tss-react/mui';


interface IProps {

    /**
     * Country of the entry.
     */
    country: { code: string; dialCode: string; name: string; };

    /**
     * Entry click handler.
     */
    onEntryClick: Function;

    /**
     * Whether this is the country the picker currently holds.
     */
    selected: boolean;

    /**
     * Tab index of the row. Only the active row of the listbox is in the tab order.
     */
    tabIndex: number;
}

const useStyles = makeStyles()(theme => {
    return {
        container: {
            border: 0,
            borderRadius: 0,
            font: 'inherit',
            textAlign: 'left',
            width: '100%',
            cursor: 'pointer',
            display: 'flex',
            padding: '10px',
            alignItems: 'center',
            backgroundColor: theme.palette.prejoinCountryRowBackground,

            '&:hover': {
                backgroundColor: theme.palette.prejoinCountryRowHover
            }
        },

        flag: {
            marginRight: theme.spacing(2)
        },

        text: {
            color: theme.palette.prejoinCountryPickerText,
            ...theme.typography.bodyShortRegular,
            flexGrow: 1,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
        }
    };
});

const CountryRow = ({ country, onEntryClick, selected, tabIndex }: IProps) => {
    const { classes, cx } = useStyles();

    const _onClick = () => {
        onEntryClick(country);
    };

    return (
        <button
            aria-selected = { selected }
            className = { classes.container }
            // eslint-disable-next-line react/jsx-no-bind
            onClick = { _onClick }
            role = 'option'
            tabIndex = { tabIndex }
            type = 'button'>
            <span className = { cx(classes.flag, 'iti-flag', country.code) } />
            <span className = { classes.text }>
                {`${country.name} (+${country.dialCode})`}
            </span>
        </button>
    );
};

export default CountryRow;
