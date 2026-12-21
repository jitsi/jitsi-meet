import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { makeStyles } from 'tss-react/mui';

import { IReduxState } from '../../../../app/types';
import Dialog from '../../../../base/ui/components/web/Dialog';
import { joinWithAudioChoice, switchToPhoneAudio } from '../../../actions.web';
import { PhoneAudio, PrejoinAudio } from '../../../constants';
import { getDialOutNumber, isPrejoinCallMeAvailable, isPrejoinDialInAvailable } from '../../../functions.web';
import CountryPicker from '../country-picker/CountryPicker';

interface IProps {

    /**
     * Whether the user is joining with phone audio from the prejoin screen, rather than switching to it in the
     * meeting.
     */
    prejoin?: boolean;
}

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
 * Lets the user hear the meeting and talk by phone, by having the meeting call them or by dialing in: when joining from
 * the prejoin screen, or in the meeting once audio and video failed to connect on a network that blocks calls.
 *
 * @param {IProps} props - The props of the component.
 * @returns {ReactElement}
 */
const PhoneAudioDialog = ({ prejoin = false }: IProps) => {
    const { classes } = useStyles();
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const number = useSelector(getDialOutNumber);

    // The meeting offers this dialog only where it can call out, with dial-in to fall back to.
    const callMe = useSelector((state: IReduxState) => !prejoin || isPrejoinCallMeAvailable(state));
    const dialIn = useSelector((state: IReduxState) => !prejoin || isPrejoinDialInAvailable(state));
    const [ audio, setAudio ] = useState<PhoneAudio>(callMe ? PrejoinAudio.CALL_ME : PrejoinAudio.DIAL_IN);
    const missingNumber = audio === PrejoinAudio.CALL_ME && !number;
    const callMeOkKey = prejoin ? 'prejoin.joinAndCallMe' : 'prejoin.callMe';
    const dialInOkKey = prejoin ? 'prejoin.joinMeeting' : 'prejoin.phoneAudio.showNumber';

    const onCallMe = useCallback(() => setAudio(PrejoinAudio.CALL_ME), []);
    const onDialIn = useCallback(() => setAudio(PrejoinAudio.DIAL_IN), []);
    const onSubmit = useCallback(() => {
        missingNumber || dispatch(prejoin ? joinWithAudioChoice(audio) : switchToPhoneAudio(audio));
    }, [ audio, missingNumber, prejoin ]);

    return (
        <Dialog
            cancel = {{ translationKey: prejoin ? 'dialog.Cancel' : 'prejoin.phoneAudio.notNow' }}
            disableEnter = { missingNumber }
            ok = {{
                disabled: missingNumber,
                translationKey: audio === PrejoinAudio.CALL_ME ? callMeOkKey : dialInOkKey
            }}
            onSubmit = { onSubmit }
            titleKey = { prejoin ? 'prejoin.joinAudioByPhone' : 'prejoin.phoneAudio.switchTitle' }>
            <p className = { classes.description }>
                { t(prejoin ? 'prejoin.phoneAudio.joinDescription' : 'prejoin.phoneAudio.switchDescription') }
            </p>
            { callMe && dialIn && (
                <label className = { classes.option }>
                    <input
                        checked = { audio === PrejoinAudio.CALL_ME }
                        name = 'phone-audio'
                        onChange = { onCallMe }
                        type = 'radio' />
                    { t('prejoin.audioChoice.callMe') }
                </label>
            ) }
            { callMe && !dialIn && <span className = { classes.option }>{ t('prejoin.audioChoice.callMe') }</span> }
            { audio === PrejoinAudio.CALL_ME && (
                <div className = { classes.picker }>
                    <CountryPicker />
                </div>
            ) }
            { callMe && dialIn && (
                <label className = { classes.option }>
                    <input
                        checked = { audio === PrejoinAudio.DIAL_IN }
                        name = 'phone-audio'
                        onChange = { onDialIn }
                        type = 'radio' />
                    { t(prejoin ? 'prejoin.audioChoice.dialIn' : 'prejoin.phoneAudio.dialInOption') }
                </label>
            ) }
            { !callMe && <p className = { classes.description }>{ t('prejoin.audioChoice.dialInHint') }</p> }
        </Dialog>
    );
};

export default PhoneAudioDialog;
