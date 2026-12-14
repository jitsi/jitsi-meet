import React, { Component } from 'react';
import { WithTranslation } from 'react-i18next';
import { connect } from 'react-redux';

import { IReduxState } from '../../../app/types';
import { isMobileBrowser } from '../../../base/environment/utils';
import { translate } from '../../../base/i18n/functions';
import { IconArrowUp } from '../../../base/icons/svg';
import JitsiMeetJS from '../../../base/lib-jitsi-meet/_';
import { IGUMPendingState } from '../../../base/media/types';
import ToolboxButtonWithIcon from '../../../base/toolbox/components/web/ToolboxButtonWithIcon';
import { openSettingsDialog, toggleAudioSettings } from '../../../settings/actions.web';
import AudioSettingsPopup from '../../../settings/components/web/audio/AudioSettingsPopup';
import { SETTINGS_TABS } from '../../../settings/constants';
import { getAudioSettingsVisibility, isSettingEnabled } from '../../../settings/functions.web';
import { isAudioSettingsButtonDisabled } from '../../functions.web';

import AudioMuteButton from './AudioMuteButton';

interface IProps extends WithTranslation {

    /**
     * The button's key.
     */
    buttonKey?: string;

    /**
     * The gumPending state from redux.
     */
    gumPending: IGUMPendingState;

    /**
     * External handler for click action.
     */
    handleClick: Function;

    /**
     * Indicates whether audio permissions have been granted or denied.
     */
    hasPermissions: boolean;

    /**
     * If the button should be disabled.
     */
    isDisabled: boolean;

    /**
     * Whether the shortcut opens the Audio tab in a dialog on mobile web.
     */
    isMobile: boolean;

    /**
     * Defines is popup is open.
     */
    isOpen: boolean;

    /**
     * Notify mode for `toolbarButtonClicked` event -
     * whether to only notify or to also prevent button click routine.
     */
    notifyMode?: string;

    /**
     * Click handler for the small icon. Opens audio options.
     */
    onAudioOptionsClick: Function;

    /**
     * Opens the Audio tab in the settings dialog.
     */
    onOpenAudioSettings: Function;

    /**
     * Flag controlling the visibility of the button.
     */
    visible: boolean;
}

/**
 * Button used for audio & audio settings.
 *
 * @returns {ReactElement}
 */
class AudioSettingsButton extends Component<IProps> {
    /**
     * Initializes a new {@code AudioSettingsButton} instance.
     *
     * @inheritdoc
     */
    constructor(props: IProps) {
        super(props);

        this._onEscClick = this._onEscClick.bind(this);
        this._onClick = this._onClick.bind(this);
    }

    /**
     * Click handler for the more actions entries.
     *
     * @param {KeyboardEvent} event - Esc key click to close the popup.
     * @returns {void}
     */
    _onEscClick(event: React.KeyboardEvent) {
        if (event.key === 'Escape' && this.props.isOpen) {
            event.preventDefault();
            event.stopPropagation();
            this._onClick();
        }
    }

    /**
     * Click handler for the more actions entries.
     *
     * @param {MouseEvent} e - Mouse event.
     * @returns {void}
     */
    _onClick(e?: React.MouseEvent) {
        const { isMobile, isOpen, onAudioOptionsClick, onOpenAudioSettings } = this.props;

        if (isMobile) {
            onOpenAudioSettings();

            return;
        }

        if (isOpen) {
            e?.stopPropagation();
        }
        onAudioOptionsClick();
    }

    /**
     * Implements React's {@link Component#render}.
     *
     * @inheritdoc
     */
    override render() {
        const { gumPending, hasPermissions, isDisabled, isMobile, visible, isOpen, buttonKey, notifyMode, t } = this.props;
        const muteButton = (
            <AudioMuteButton
                buttonKey = { buttonKey }
                notifyMode = { notifyMode } />
        );

        if (!visible) {
            return muteButton;
        }

        const settingsDisabled = isDisabled || gumPending !== IGUMPendingState.NONE
            || (!isMobile && (!hasPermissions || !JitsiMeetJS.mediaDevices.isMultipleAudioInputSupported()));
        const settingsButton = (
            <ToolboxButtonWithIcon
                ariaControls = { isMobile ? undefined : 'audio-settings-dialog' }
                ariaExpanded = { isMobile ? undefined : isOpen }
                ariaHasPopup = { isMobile ? undefined : true }
                ariaLabel = { t('toolbar.audioSettings') }
                buttonKey = { buttonKey }
                icon = { IconArrowUp }
                iconDisabled = { settingsDisabled }
                iconId = 'audio-settings-button'
                iconTooltip = { t('toolbar.audioSettings') }
                notifyMode = { notifyMode }
                onIconClick = { this._onClick }
                onIconKeyDown = { isMobile ? undefined : this._onEscClick }>
                { muteButton }
            </ToolboxButtonWithIcon>
        );

        return isMobile ? settingsButton : <AudioSettingsPopup>{ settingsButton }</AudioSettingsPopup>;
    }
}

/**
 * Function that maps parts of Redux state tree into component props.
 *
 * @param {Object} state - Redux state.
 * @returns {Object}
 */
function mapStateToProps(state: IReduxState) {
    const { permissions = { audio: false } } = state['features/base/devices'];
    const { isNarrowLayout } = state['features/base/responsive-ui'];
    const { gumPending } = state['features/base/media'].audio;
    const isMobile = isMobileBrowser();

    return {
        gumPending,
        hasPermissions: permissions.audio,
        isDisabled: Boolean(isAudioSettingsButtonDisabled(state)),
        isMobile,
        isOpen: Boolean(getAudioSettingsVisibility(state)),
        visible: isMobile ? isSettingEnabled('devices') : !isNarrowLayout
    };
}

const mapDispatchToProps = {
    onAudioOptionsClick: toggleAudioSettings,
    onOpenAudioSettings: () => openSettingsDialog(SETTINGS_TABS.AUDIO)
};

export default translate(connect(
    mapStateToProps,
    mapDispatchToProps
)(AudioSettingsButton));
