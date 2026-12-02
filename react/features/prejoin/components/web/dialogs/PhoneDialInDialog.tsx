import React, { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { makeStyles } from 'tss-react/mui';

import Dialog from '../../../../base/ui/components/web/Dialog';
import { updateDialInNumbers } from '../../../../invite/actions.web';
import { getConferenceId, getDefaultDialInNumber } from '../../../../invite/functions';
import { openDialInPage } from '../../../actions.web';

const useStyles = makeStyles()(theme => {
    return {
        description: {
            ...theme.typography.bodyShortRegular,
            margin: `0 0 ${theme.spacing(3)}`
        },
        label: {
            ...theme.typography.labelRegular,
            color: theme.palette.text02
        },
        link: {
            ...theme.typography.bodyShortBold,
            background: 'none',
            border: 0,
            color: theme.palette.link01,
            cursor: 'pointer',
            marginTop: theme.spacing(2),
            padding: 0
        },
        row: {
            display: 'flex',
            flexDirection: 'column',
            gap: theme.spacing(1),
            marginBottom: theme.spacing(3)
        },
        value: {
            ...theme.typography.bodyShortBoldLarge
        }
    };
});

/**
 * Shows the number and PIN to dial into the meeting, after joining with the phone audio chosen on the prejoin screen.
 *
 * @returns {ReactElement}
 */
const PhoneDialInDialog = () => {
    const { classes } = useStyles();
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const number = useSelector(getDefaultDialInNumber);
    const pin = useSelector(getConferenceId);

    useEffect(() => {
        dispatch(updateDialInNumbers());
    }, []);

    const onOtherNumbers = useCallback(() => dispatch(openDialInPage()), []);

    return (
        <Dialog
            cancel = {{ hidden: true }}
            ok = {{ translationKey: 'prejoin.phoneAudio.dialedIn' }}
            titleKey = 'prejoin.phoneAudio.dialInTitle'>
            <p className = { classes.description }>{ t('prejoin.phoneAudio.dialInDescription') }</p>
            <div className = { classes.row }>
                <span className = { classes.label }>{ t('prejoin.phoneAudio.number') }</span>
                <span className = { classes.value }>{ number }</span>
            </div>
            <div className = { classes.row }>
                <span className = { classes.label }>{ t('prejoin.phoneAudio.pin') }</span>
                <span className = { classes.value }>{ pin ? `${pin} #` : '' }</span>
            </div>
            <button
                className = { classes.link }
                onClick = { onOtherNumbers }
                type = 'button'>
                { t('prejoin.viewAllNumbers') }
            </button>
        </Dialog>
    );
};

export default PhoneDialInDialog;
