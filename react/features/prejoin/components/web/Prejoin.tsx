/* eslint-disable react/jsx-no-bind */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { connect, useDispatch, useSelector } from 'react-redux';
import { makeStyles } from 'tss-react/mui';

import { IReduxState } from '../../../app/types';
import Avatar from '../../../base/avatar/components/Avatar';
import { isNameReadOnly } from '../../../base/config/functions.web';
import { openDialog } from '../../../base/dialog/actions';
import { isAnyDialogOpen } from '../../../base/dialog/functions';
import { IconArrowDown, IconArrowUp, IconPhoneRinging, IconVolumeOff } from '../../../base/icons/svg';
import { isVideoMutedByUser } from '../../../base/media/functions';
import { getLocalParticipant } from '../../../base/participants/functions';
import Popover from '../../../base/popover/components/Popover.web';
import ActionButton from '../../../base/premeeting/components/web/ActionButton';
import ConnectionStatus from '../../../base/premeeting/components/web/ConnectionStatus';
import PreMeetingScreen from '../../../base/premeeting/components/web/PreMeetingScreen';
import { PRE_CALL_TEST_PROBLEM } from '../../../base/premeeting/constants';
import { getPreCallTestProblem, isPreCallTestEnabled } from '../../../base/premeeting/functions';
import { updateSettings } from '../../../base/settings/actions';
import { getDisplayName } from '../../../base/settings/functions.web';
import { getLocalJitsiVideoTrack } from '../../../base/tracks/functions.web';
import ContextMenu from '../../../base/ui/components/web/ContextMenu';
import ContextMenuItem from '../../../base/ui/components/web/ContextMenuItem';
import Input from '../../../base/ui/components/web/Input';
import isInsecureRoomName from '../../../base/util/isInsecureRoomName';
import AudioTest from '../../../device-selection/components/AudioTest.web';
import { shouldShowAudioTestOnPrejoin } from '../../../device-selection/functions.web';
import { openDisplayNamePrompt } from '../../../display-name/actions';
import { updateDialInNumbers } from '../../../invite/actions.web';
import { isUnsafeRoomWarningEnabled } from '../../../prejoin/functions';
import { showOverflowDrawer } from '../../../toolbox/functions.web';
import {
    joinConference as joinConferenceAction,
    joinConferenceWithoutAudio as joinConferenceWithoutAudioAction,
    joinWithAudioChoice,
    setJoinByPhoneDialogVisiblity as setJoinByPhoneDialogVisiblityAction
} from '../../actions.web';
import { PrejoinAudio } from '../../constants';
import {
    getDeviceStatusType,
    getPrejoinAudioChoice,
    isDeviceStatusVisible,
    isDisplayNameRequired,
    isJoinByPhoneButtonVisible,
    isJoinByPhoneDialogVisible,
    isPrejoinAudioChoiceEnabled,
    isPrejoinComputerAudioOff,
    isPrejoinDisplayNameVisible,
    isPrejoinPhoneAudioAvailable,
    isPrejoinPhoneAudioConfigured
} from '../../functions';
import logger from '../../logger';
import { hasDisplayName } from '../../utils';

import JoinByPhoneDialog from './dialogs/JoinByPhoneDialog';
import PhoneAudioDialog from './dialogs/PhoneAudioDialog';

interface IProps {

    /**
     * The audio the user is joining with. With Call me, the guest dial-out dialog calls as soon as it opens.
     */
    audioChoice: PrejoinAudio;

    /**
     * Whether the config lets the prejoin screen offer phone audio, once it turns out to be available.
     */
    audioChoiceEnabled: boolean;

    /**
     * Whether to show the pre-call test result above Join, where the Join options don't cover it when they open by
     * themselves.
     */
    connectionStatusInContent: boolean;

    /**
     * Flag signaling if the device status is visible or not.
     */
    deviceStatusVisible: boolean;

    /**
     * Whether a dialog, e.g. the display name prompt, is open.
     */
    dialogOpen: boolean;

    /**
     * Whether a display name is required to join.
     */
    displayNameRequired: boolean;

    /**
     * If join by phone button should be visible.
     */
    hasJoinByPhoneButton: boolean;

    /**
     * Flag signaling if the display name is visible or not.
     */
    isDisplayNameVisible: boolean;

    /**
     * Joins the current meeting.
     */
    joinConference: Function;

    /**
     * Joins the current meeting without audio.
     */
    joinConferenceWithoutAudio: Function;

    /**
     * Whether conference join is in progress.
     */
    joiningInProgress?: boolean;

    /**
     * The name of the user that is about to join.
     */
    name: string;

    /**
     * Local participant id.
     */
    participantId?: string;

    /**
     * Whether "Join with phone audio" opens the phone audio dialog first, rather than the join by phone dialog.
     */
    phoneAudio: boolean;

    /**
     * Whether phone audio is recommended, as calls are blocked.
     */
    phoneRecommended: boolean;

    /**
     * The prejoin config.
     */
    prejoinConfig?: any;

    /**
     * Whether the name input should be read only or not.
     */
    readOnlyName: boolean;

    /**
     * Sets visibility of the 'JoinByPhoneDialog'.
     */
    setJoinByPhoneDialogVisiblity: Function;

    /**
     * Whether to offer the audio test in the camera preview.
     */
    showAudioTest: boolean;

    /**
     * Flag signaling the visibility of camera preview.
     */
    showCameraPreview: boolean;

    /**
     * If 'JoinByPhoneDialog' is visible or not.
     */
    showDialog: boolean;

    /**
     * If the recording warning is visible or not.
     */
    showRecordingWarning: boolean;

    /**
     * If should show unsafe room warning when joining.
     */
    showUnsafeRoomWarning: boolean;

    /**
     * Whether the user has approved to join a room with unsafe name.
     */
    unsafeRoomConsent?: boolean;

    /**
     * Updates settings.
     */
    updateSettings: Function;

    /**
     * The JitsiLocalTrack to display.
     */
    videoTrack?: Object;
}

const useStyles = makeStyles()(theme => {
    return {
        inputContainer: {
            width: '100%'
        },

        input: {
            width: '100%',
            marginBottom: theme.spacing(3),

            '& input': {
                textAlign: 'center'
            }
        },

        avatarContainer: {
            display: 'flex',
            alignItems: 'center',
            flexDirection: 'column'
        },

        avatar: {
            margin: `${theme.spacing(2)} auto ${theme.spacing(3)}`
        },

        avatarName: {
            ...theme.typography.bodyShortBoldLarge,
            color: theme.palette.prejoinTitleText,
            marginBottom: theme.spacing(5),
            textAlign: 'center'
        },

        error: {
            backgroundColor: theme.palette.prejoinActionButtonDanger,
            color: theme.palette.prejoinActionButtonPrimaryText,
            borderRadius: theme.shape.borderRadius,
            width: '100%',
            ...theme.typography.labelRegular,
            boxSizing: 'border-box',
            padding: theme.spacing(1),
            textAlign: 'center',
            marginTop: `-${theme.spacing(2)}`,
            marginBottom: theme.spacing(3)
        },

        dropdownContainer: {
            position: 'relative',
            width: '100%'
        },

        dropdownButtons: {
            margin: 0,
            position: 'relative',
            right: 'auto',
            top: `-${theme.spacing(3)}`,
            width: '300px'
        },

        badge: {
            ...theme.typography.labelBold,
            backgroundColor: theme.palette.action01,
            borderRadius: '12px',
            color: theme.palette.uiBackground,
            padding: '2px 8px'
        },

        badgeDisabled: {
            backgroundColor: theme.palette.disabled01,
            color: theme.palette.text03
        },

        badgeRow: {
            flexBasis: '100%',

            // Lines up with the label, past ContextMenuItem's 20px icon and its margin.
            paddingLeft: `calc(20px + ${theme.spacing(3)})`
        },

        connectionStatus: {
            '&:not(:empty)': {
                marginBottom: theme.spacing(3)
            }
        },

        // A long label, e.g. translated, wraps next to the icon.
        optionText: {
            flex: '1 1 0',

            '& > span': {
                whiteSpace: 'normal'
            }
        },

        recommendedOption: {
            flexWrap: 'wrap',
            rowGap: theme.spacing(1)
        }
    };
});

const Prejoin = ({
    audioChoice,
    audioChoiceEnabled,
    connectionStatusInContent,
    deviceStatusVisible,
    dialogOpen,
    displayNameRequired,
    hasJoinByPhoneButton,
    isDisplayNameVisible,
    joinConference,
    joinConferenceWithoutAudio,
    joiningInProgress,
    name,
    participantId,
    phoneAudio,
    phoneRecommended,
    prejoinConfig,
    readOnlyName,
    setJoinByPhoneDialogVisiblity,
    showAudioTest,
    showCameraPreview,
    showDialog,
    showRecordingWarning,
    showUnsafeRoomWarning,
    unsafeRoomConsent,
    updateSettings: dispatchUpdateSettings,
    videoTrack
}: IProps) => {
    const showErrorOnJoin = displayNameRequired && !hasDisplayName(name);
    const showDisplayNameField = useMemo(
        () => isDisplayNameVisible && !readOnlyName,
        [ isDisplayNameVisible, readOnlyName ]);
    const showErrorOnField = useMemo(
        () => showDisplayNameField && showErrorOnJoin,
        [ showDisplayNameField, showErrorOnJoin ]);
    const [ showJoinByPhoneButtons, setShowJoinByPhoneButtons ] = useState(false);

    // The Join options open by themselves once, when calls turn out to be blocked, without taking the focus from
    // e.g. the name being typed.
    const [ openedByItself, setOpenedByItself ] = useState(false);
    const autoOpened = useRef(false);
    const { classes, cx } = useStyles();
    const overflowDrawer = useSelector(showOverflowDrawer);
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const join = phoneAudio ? () => dispatch(joinWithAudioChoice(PrejoinAudio.COMPUTER)) : joinConference;
    const joinWithoutAudio = phoneAudio
        ? () => dispatch(joinWithAudioChoice(PrejoinAudio.NONE)) : joinConferenceWithoutAudio;
    const joinDisabled = joiningInProgress
        || (showUnsafeRoomWarning && !unsafeRoomConsent)
        || showErrorOnField;

    useEffect(() => {
        // Whether the deployment really offers dial-in is only known once the numbers are fetched.
        audioChoiceEnabled && dispatch(updateDialInNumbers());
    }, [ audioChoiceEnabled ]);

    // Not over a dialog, nor once it closes: the click closing it would close the options too. Nor as a drawer,
    // which takes the focus and covers the screen.
    useEffect(() => {
        if (phoneRecommended && !autoOpened.current && !joiningInProgress && !showDialog && !dialogOpen
                && !overflowDrawer) {
            logger.info('Calls are blocked, opening the join options with phone audio first.');
            autoOpened.current = true;
            setOpenedByItself(true);
            setShowJoinByPhoneButtons(true);
        }
    }, [ phoneRecommended ]);

    /**
     * Handler for the join button.
     *
     * @param {Object} e - The synthetic event.
     * @returns {void}
     */
    const onJoinButtonClick = () => {
        if (showErrorOnJoin) {
            dispatch(openDisplayNamePrompt({
                onPostSubmit: join,
                validateInput: hasDisplayName
            }));

            return;
        }

        logger.info('Prejoin join button clicked.');

        join();
    };

    /**
     * Closes the dropdown.
     *
     * @returns {void}
     */
    const onDropdownClose = () => {
        setShowJoinByPhoneButtons(false);
        setOpenedByItself(false);
    };

    /**
     * Keeps the join options open on a click on a disabled one.
     *
     * @param {Object} e - The click event.
     * @returns {void}
     */
    const onOptionsMenuClick = (e?: React.MouseEvent) => {
        joinDisabled && e?.stopPropagation();
    };

    /**
     * Displays the join by phone buttons dropdown.
     *
     * @param {Object} e - The synthetic event.
     * @returns {void}
     */
    const onOptionsClick = (e?: React.KeyboardEvent | React.MouseEvent | undefined) => {
        e?.stopPropagation();

        setOpenedByItself(false);
        setShowJoinByPhoneButtons(show => !show);
    };

    /**
     * Sets the guest participant name.
     *
     * @param {string} displayName - Participant name.
     * @returns {void}
     */
    const setName = (displayName: string) => {
        dispatchUpdateSettings({
            displayName
        });
    };

    /**
     * Closes the join by phone dialog.
     *
     * @returns {undefined}
     */
    const closeDialog = () => {
        setJoinByPhoneDialogVisiblity(false);
    };

    /**
     * Displays the dialog for joining a meeting by phone.
     *
     * @returns {undefined}
     */
    const doShowDialog = () => {
        if (phoneAudio) {
            dispatch(openDialog('PhoneAudioDialog', PhoneAudioDialog, { prejoin: true }));
        } else {
            setJoinByPhoneDialogVisiblity(true);
        }
        onDropdownClose();
    };

    /**
     * Gets the list of extra join buttons.
     *
     * @returns {Array<Object>} - The list of extra buttons.
     */
    const getExtraJoinButtons = () => {
        const noAudio = {
            key: 'no-audio',
            testId: 'prejoin.joinWithoutAudio',
            icon: IconVolumeOff,
            label: t('prejoin.joinWithoutAudio'),
            onClick: () => {
                logger.info('Prejoin join conference without audio pressed.');
                joinWithoutAudio();
            }
        };

        const byPhone = {
            key: 'by-phone',
            testId: 'prejoin.joinByPhone',
            icon: IconPhoneRinging,
            label: t('prejoin.joinAudioByPhone'),
            onClick: doShowDialog
        };

        return phoneRecommended ? [ byPhone, noAudio ] : [ noAudio, byPhone ];
    };

    /**
     * Handle keydown on input.
     *
     * @param {KeyboardEvent} e - Keyboard event.
     * @returns {void}
     */
    const onInputKeyDown = (e: React.KeyboardEvent) => {
        if (e.nativeEvent.isComposing || e.keyCode === 229) {
            return;
        }

        if (e.key === 'Enter' && !e.repeat) {
            logger.info('Dispatching join conference on Enter key press from the prejoin screen.');
            join();
        }
    };

    let extraButtonsToRender = getExtraJoinButtons().filter(val =>
        !(prejoinConfig?.hideExtraJoinButtons || []).includes(val.key)
    );

    if (!hasJoinByPhoneButton && !phoneAudio) {
        extraButtonsToRender = extraButtonsToRender.filter((btn: any) => btn.key !== 'by-phone');
    }
    const hasExtraJoinButtons = Boolean(extraButtonsToRender.length);

    return (
        <PreMeetingScreen
            connectionStatusInContent = { connectionStatusInContent }
            previewContent = { showAudioTest && <AudioTest inline = { true } /> }
            showDeviceStatus = { deviceStatusVisible }
            showRecordingWarning = { showRecordingWarning }
            showUnsafeRoomWarning = { showUnsafeRoomWarning }
            title = { t('prejoin.joinMeeting') }
            videoMuted = { !showCameraPreview }
            videoTrack = { videoTrack }>
            <div
                className = { classes.inputContainer }
                data-testid = 'prejoin.screen'>
                {showDisplayNameField ? (<Input
                    accessibilityLabel = { t('dialog.enterDisplayName') }
                    autoComplete = { 'name' }
                    autoFocus = { true }
                    className = { classes.input }
                    describedBy = { showErrorOnField ? 'prejoin-error-missing-name' : undefined }
                    error = { showErrorOnField }
                    id = 'premeeting-name-input'
                    onChange = { setName }
                    onKeyDown = { joinDisabled ? undefined : onInputKeyDown }
                    placeholder = { t('dialog.enterDisplayName') }
                    readOnly = { readOnlyName }
                    required = { displayNameRequired }
                    value = { name } />
                ) : (
                    <div className = { classes.avatarContainer }>
                        <Avatar
                            className = { classes.avatar }
                            displayName = { name }
                            participantId = { participantId }
                            size = { 72 } />
                        {isDisplayNameVisible && <div className = { classes.avatarName }>{name}</div>}
                    </div>
                )}

                {showErrorOnField && <div
                    className = { classes.error }
                    data-testid = 'prejoin.errorMessage'>
                    <p
                        aria-live = 'polite'
                        id = 'prejoin-error-missing-name' >
                        {t('prejoin.errorMissingName')}
                    </p>
                </div>}

                {connectionStatusInContent && <div className = { classes.connectionStatus }>
                    <ConnectionStatus />
                </div>}

                <div className = { classes.dropdownContainer }>
                    <Popover
                        content = { hasExtraJoinButtons && (
                            <ContextMenu
                                className = { classes.dropdownButtons }
                                hidden = { false }
                                inDrawer = { true }
                                onClick = { onOptionsMenuClick }>
                                {extraButtonsToRender.map(({ icon, key, label, onClick, testId }) => {
                                    const recommended = key === 'by-phone' && phoneRecommended;

                                    return (
                                        <ContextMenuItem
                                            className = { recommended ? classes.recommendedOption : undefined }
                                            disabled = { joinDisabled }
                                            icon = { icon }
                                            key = { key }
                                            onClick = { onClick }
                                            testId = { testId }
                                            text = { label }
                                            textClassName = { classes.optionText }>
                                            {recommended && (
                                                <span className = { classes.badgeRow }>
                                                    <span
                                                        className = { cx(classes.badge,
                                                            joinDisabled && classes.badgeDisabled) }>
                                                        { t('prejoin.audioChoice.recommended') }
                                                    </span>
                                                </span>
                                            )}
                                        </ContextMenuItem>
                                    );
                                })}
                            </ContextMenu>
                        ) }
                        headingLabel = { t('prejoin.joinOptions') }
                        noFocusLock = { openedByItself }
                        onPopoverClose = { onDropdownClose }
                        position = 'bottom'
                        trigger = 'click'
                        visible = { showJoinByPhoneButtons }>
                        <ActionButton
                            OptionsIcon = { showJoinByPhoneButtons ? IconArrowUp : IconArrowDown }
                            ariaDropDownLabel = { t('prejoin.joinOptions') }
                            ariaExpanded = { showJoinByPhoneButtons }
                            ariaLabel = { t('prejoin.joinMeeting') }
                            disabled = { joinDisabled }
                            hasOptions = { hasExtraJoinButtons }
                            onClick = { onJoinButtonClick }
                            onOptionsClick = { onOptionsClick }
                            testId = 'prejoin.joinMeeting'
                            type = 'primary'>
                            {t('prejoin.joinMeeting')}
                        </ActionButton>
                    </Popover>
                </div>
            </div>
            {/* The watermark is above this screen, so the dialog has to be rendered outside of it to cover it. */}
            {showDialog && createPortal(
                <JoinByPhoneDialog
                    callOnOpen = { audioChoice === PrejoinAudio.CALL_ME }
                    joinConferenceWithoutAudio = { joinConferenceWithoutAudio }
                    onClose = { closeDialog } />,
                document.body
            )}
        </PreMeetingScreen>
    );
};


/**
 * Maps (parts of) the redux state to the React {@code Component} props.
 *
 * @param {Object} state - The redux state.
 * @returns {Object}
 */
function mapStateToProps(state: IReduxState) {
    const { id: participantId } = getLocalParticipant(state) ?? {};
    const { joiningInProgress } = state['features/prejoin'];
    const { room } = state['features/base/conference'];
    const { unsafeRoomConsent } = state['features/base/premeeting'];
    const config = state['features/base/config'];
    const { showPrejoinWarning: showRecordingWarning } = config.recordings ?? {};
    const phoneAudio = isPrejoinPhoneAudioAvailable(state);

    // Only when calls are blocked: over TURN/TCP, computer audio still connects.
    const phoneRecommended = phoneAudio && getPreCallTestProblem(state) === PRE_CALL_TEST_PROBLEM.BLOCKED;

    return {
        audioChoice: getPrejoinAudioChoice(state),
        audioChoiceEnabled: isPrejoinAudioChoiceEnabled(state),

        // From the config only, as ConnectionStatus runs the pre-call test when it mounts.
        connectionStatusInContent: isPreCallTestEnabled(state) && isPrejoinPhoneAudioConfigured(state),

        // "Your devices are working" gives way to the warning, which points to phone audio.
        deviceStatusVisible: isDeviceStatusVisible(state) && !(phoneRecommended && getDeviceStatusType(state) === 'ok'),
        dialogOpen: isAnyDialogOpen(state),
        displayNameRequired: isDisplayNameRequired(state),
        hasJoinByPhoneButton: isJoinByPhoneButtonVisible(state),
        isDisplayNameVisible: isPrejoinDisplayNameVisible(state),
        joiningInProgress,
        name: getDisplayName(state),
        participantId,
        phoneAudio,
        phoneRecommended,
        prejoinConfig: state['features/base/config'].prejoinConfig,
        readOnlyName: isNameReadOnly(state),
        showAudioTest: shouldShowAudioTestOnPrejoin(state) && !isPrejoinComputerAudioOff(state),
        showCameraPreview: !isVideoMutedByUser(state),
        showDialog: isJoinByPhoneDialogVisible(state),
        showRecordingWarning: Boolean(showRecordingWarning),
        showUnsafeRoomWarning: isInsecureRoomName(room) && isUnsafeRoomWarningEnabled(state),
        unsafeRoomConsent,
        videoTrack: getLocalJitsiVideoTrack(state)
    };
}

const mapDispatchToProps = {
    joinConferenceWithoutAudio: joinConferenceWithoutAudioAction,
    joinConference: joinConferenceAction,
    setJoinByPhoneDialogVisiblity: setJoinByPhoneDialogVisiblityAction,
    updateSettings
};

export default connect(mapStateToProps, mapDispatchToProps)(Prejoin);
