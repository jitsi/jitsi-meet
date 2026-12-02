import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { makeStyles } from 'tss-react/mui';

import { hideDialog } from '../../../../base/dialog/actions';
import Dialog from '../../../../base/ui/components/web/Dialog';
import { switchToPhoneAudio } from '../../../actions.web';
import { PrejoinAudio } from '../../../constants';
import { getDialOutNumber } from '../../../functions';
import CountryPicker from '../country-picker/CountryPicker';

const useStyles = makeStyles()(theme => {
    return {
        description: {
            ...theme.typography.bodyShortRegular,
            margin: `0 0 ${theme.spacing(3)}`
        },
        option: {
            ...theme.typography.bodyShortRegular,
            alignItems: 'center',
            cursor: 'pointer',
            display: 'flex',
            gap: theme.spacing(2),
            marginBottom: theme.spacing(2)
        },
        picker: {
            margin: `0 0 ${theme.spacing(3)} 24px`
        }
    };
});

/**
 * Lets the user switch the meeting's audio to their phone, by having the meeting call them or by dialing in, after
 * the pre-call test found calls blocked once they joined.
 *
 * @returns {ReactElement}
 */
const PhoneAudioDialog = () => {
    const { classes } = useStyles();
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const number = useSelector(getDialOutNumber);
    const [ audio, setAudio ] = useState(PrejoinAudio.CALL_ME);
    const missingNumber = audio === PrejoinAudio.CALL_ME && !number;

    const onCallMe = useCallback(() => setAudio(PrejoinAudio.CALL_ME), []);
    const onDialIn = useCallback(() => setAudio(PrejoinAudio.DIAL_IN), []);
    const onSubmit = useCallback(() => {
        missingNumber || dispatch(switchToPhoneAudio(audio));
    }, [ audio, missingNumber ]);

    // Enter in the number doesn't go through the dialog's submit, which closes it.
    const onNumberEnter = useCallback(() => {
        if (!missingNumber) {
            dispatch(hideDialog());
            dispatch(switchToPhoneAudio(audio));
        }
    }, [ audio, missingNumber ]);

    return (
        <Dialog
            cancel = {{ translationKey: 'prejoin.phoneAudio.notNow' }}
            ok = {{
                disabled: missingNumber,
                translationKey: audio === PrejoinAudio.CALL_ME ? 'prejoin.callMe' : 'prejoin.phoneAudio.showNumber'
            }}
            onSubmit = { onSubmit }
            titleKey = 'prejoin.phoneAudio.switchTitle'>
            <p className = { classes.description }>{ t('prejoin.phoneAudio.switchDescription') }</p>
            <label className = { classes.option }>
                <input
                    checked = { audio === PrejoinAudio.CALL_ME }
                    name = 'phone-audio'
                    onChange = { onCallMe }
                    type = 'radio' />
                { t('prejoin.audioChoice.callMe') }
            </label>
            { audio === PrejoinAudio.CALL_ME && (
                <div className = { classes.picker }>
                    <CountryPicker onSubmit = { onNumberEnter } />
                </div>
            ) }
            <label className = { classes.option }>
                <input
                    checked = { audio === PrejoinAudio.DIAL_IN }
                    name = 'phone-audio'
                    onChange = { onDialIn }
                    type = 'radio' />
                { t('prejoin.phoneAudio.dialInOption') }
            </label>
        </Dialog>
    );
};

export default PhoneAudioDialog;
