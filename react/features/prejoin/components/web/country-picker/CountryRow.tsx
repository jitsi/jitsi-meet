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
}

const useStyles = makeStyles()(theme => {
    return {
        container: {
            border: 0,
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

const CountryRow = ({ country, onEntryClick }: IProps) => {
    const { classes, cx } = useStyles();

    const _onClick = () => {
        onEntryClick(country);
    };

    return (
        <button
            className = { classes.container }
            // eslint-disable-next-line react/jsx-no-bind
            onClick = { _onClick }
            type = 'button'>
            <div className = { cx(classes.flag, 'iti-flag', country.code) } />
            <div className = { classes.text }>
                {`${country.name} (+${country.dialCode})`}
            </div>
        </button>
    );
};

export default CountryRow;
