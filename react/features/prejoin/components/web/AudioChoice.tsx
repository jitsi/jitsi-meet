import React from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { makeStyles } from 'tss-react/mui';

import { IReduxState } from '../../../app/types';
import { PRE_CALL_TEST_PROBLEM } from '../../../base/premeeting/constants';
import { getPreCallTestProblem } from '../../../base/premeeting/functions';
import { setPrejoinAudioChoice } from '../../actions.web';
import { PrejoinAudio } from '../../constants';
import {
    getPrejoinAudioChoice,
    isPrejoinCallMeAvailable,
    isPrejoinDialInAvailable,
    isPrejoinNoAudioAvailable
} from '../../functions.web';

import CountryPicker from './country-picker/CountryPicker';

interface IProps {

    /**
     * Joins the meeting, when Enter is pressed in the phone number.
     */
    onSubmit: Function;
}

const useStyles = makeStyles()(theme => {
    return {
        badge: {
            ...theme.typography.labelBold,
            backgroundColor: theme.palette.prejoinDeviceStatusOk,
            borderRadius: '12px',
            color: theme.palette.prejoinDeviceStatusText,
            padding: '2px 8px'
        },
        choice: {
            border: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: theme.spacing(2),
            margin: `0 0 ${theme.spacing(3)}`,
            minWidth: 0,
            padding: 0
        },
        hint: {
            ...theme.typography.labelRegular,
            color: theme.palette.text02
        },
        legend: {
            ...theme.typography.labelBold,
            color: theme.palette.prejoinTitleText,
            marginBottom: theme.spacing(2),
            padding: 0
        },
        option: {
            border: `1px solid ${theme.palette.prejoinCountryPickerBorder}`,
            borderRadius: theme.shape.borderRadius,
            color: theme.palette.prejoinTitleText,
            display: 'flex',
            flexDirection: 'column'
        },
        optionLabel: {
            ...theme.typography.bodyShortBold,
            alignItems: 'center',
            cursor: 'pointer',
            display: 'flex',
            flexWrap: 'wrap',
            gap: theme.spacing(2),
            padding: '10px 12px'
        },
        phoneOptions: {
            display: 'flex',
            flexDirection: 'column',
            gap: theme.spacing(2),
            padding: '0 12px 12px 36px'
        },
        radio: {
            accentColor: theme.palette.prejoinActionButtonPrimary,
            margin: 0
        },
        selected: {
            borderColor: theme.palette.prejoinActionButtonPrimary
        },
        subOption: {
            ...theme.typography.bodyShortRegular,
            alignItems: 'center',
            cursor: 'pointer',
            display: 'flex',
            gap: theme.spacing(2)
        }
    };
});

/**
 * Lets the user choose where the meeting's audio comes from: the computer, the phone or none.
 *
 * @param {IProps} props - The props of the component.
 * @returns {ReactElement | null}
 */
const AudioChoice = ({ onSubmit }: IProps) => {
    const { classes, cx } = useStyles();
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const choice = useSelector(getPrejoinAudioChoice);
    const chosenByUser = useSelector((state: IReduxState) => Boolean(state['features/prejoin'].audioChosenByUser));
    const joining = useSelector((state: IReduxState) => Boolean(state['features/prejoin'].joiningInProgress));
    const callMe = useSelector(isPrejoinCallMeAvailable);
    const dialIn = useSelector(isPrejoinDialInAvailable);
    const noAudio = useSelector(isPrejoinNoAudioAvailable);
    const problem = useSelector(getPreCallTestProblem);
    const phone = choice === PrejoinAudio.CALL_ME || choice === PrejoinAudio.DIAL_IN;
    const pick = (value: PrejoinAudio) => () => dispatch(setPrejoinAudioChoice(value, true));
    const radio = (name: string, value: PrejoinAudio, checked = choice === value) => (
        <input
            checked = { checked }
            className = { classes.radio }
            name = { name }
            onChange = { pick(value) }
            type = 'radio' />
    );

    return (
        <fieldset
            className = { classes.choice }
            disabled = { joining }>
            <legend className = { classes.legend }>{ t('prejoin.audioChoice.legend') }</legend>
            <div className = { cx(classes.option, choice === PrejoinAudio.COMPUTER && classes.selected) }>
                <label className = { classes.optionLabel }>
                    { radio('prejoin-audio', PrejoinAudio.COMPUTER) }
                    { t('prejoin.audioChoice.computer') }
                </label>
            </div>
            { (callMe || dialIn) && (
                <div className = { cx(classes.option, phone && classes.selected) }>
                    <label className = { classes.optionLabel }>
                        { radio('prejoin-audio', callMe ? PrejoinAudio.CALL_ME : PrejoinAudio.DIAL_IN, phone) }
                        { t('prejoin.audioChoice.phone') }
                        { problem === PRE_CALL_TEST_PROBLEM.BLOCKED && (
                            <span className = { classes.badge }>{ t('prejoin.audioChoice.recommended') }</span>
                        ) }
                        { problem === PRE_CALL_TEST_PROBLEM.UDP_BLOCKED && (
                            <span className = { classes.hint }>{ t('prejoin.audioChoice.moreReliable') }</span>
                        ) }
                    </label>
                    { phone && (
                        <div className = { classes.phoneOptions }>
                            { callMe && dialIn && (
                                <label className = { classes.subOption }>
                                    { radio('prejoin-phone-audio', PrejoinAudio.CALL_ME) }
                                    { t('prejoin.audioChoice.callMe') }
                                </label>
                            ) }
                            { !dialIn && <span className = { classes.hint }>{ t('prejoin.audioChoice.callMe') }</span> }
                            { choice === PrejoinAudio.CALL_ME && (
                                <CountryPicker
                                    autoFocus = { chosenByUser }
                                    onSubmit = { onSubmit } />
                            ) }
                            { callMe && dialIn && (
                                <label className = { classes.subOption }>
                                    { radio('prejoin-phone-audio', PrejoinAudio.DIAL_IN) }
                                    { t('prejoin.audioChoice.dialIn') }
                                </label>
                            ) }
                            { !callMe && <span className = { classes.hint }>{ t('prejoin.audioChoice.dialInHint') }</span> }
                        </div>
                    ) }
                </div>
            ) }
            { noAudio && (
                <div className = { cx(classes.option, choice === PrejoinAudio.NONE && classes.selected) }>
                    <label className = { classes.optionLabel }>
                        { radio('prejoin-audio', PrejoinAudio.NONE) }
                        { t('prejoin.audioChoice.none') }
                    </label>
                </div>
            ) }
        </fieldset>
    );
};

export default AudioChoice;
