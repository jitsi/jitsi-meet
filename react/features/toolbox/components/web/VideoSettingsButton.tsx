import React, { Component } from 'react';
import { WithTranslation } from 'react-i18next';
import { connect } from 'react-redux';

import { IReduxState } from '../../../app/types';
import { isMobileBrowser } from '../../../base/environment/utils';
import { translate } from '../../../base/i18n/functions';
import { IconArrowUp } from '../../../base/icons/svg';
import { IGUMPendingState } from '../../../base/media/types';
import ToolboxButtonWithIcon from '../../../base/toolbox/components/web/ToolboxButtonWithIcon';
import { getLocalJitsiVideoTrack } from '../../../base/tracks/functions.web';
import { openSettingsDialog, toggleVideoSettings } from '../../../settings/actions.web';
import VideoSettingsPopup from '../../../settings/components/web/video/VideoSettingsPopup';
import { SETTINGS_TABS } from '../../../settings/constants';
import { getVideoSettingsVisibility, isSettingEnabled } from '../../../settings/functions.web';
import { isVideoSettingsButtonDisabled } from '../../functions.web';

import VideoMuteButton from './VideoMuteButton';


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
     * Indicates whether video permissions have been granted or denied.
     */
    hasPermissions: boolean;

    /**
     * Whether there is a video track or not.
     */
    hasVideoTrack: boolean;

    /**
     * If the button should be disabled.
     */
    isDisabled: boolean;

    /**
     * Whether the shortcut opens the Video tab in a dialog on mobile web.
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
     * Opens the Video tab in the settings dialog.
     */
    onOpenVideoSettings: Function;

    /**
     * Click handler for the small icon. Opens video options.
     */
    onVideoOptionsClick: Function;

    /**
     * Flag controlling the visibility of the button.
     * VideoSettings popup is disabled on mobile browsers and the shortcut
     * opens the settings dialog instead.
     */
    visible: boolean;
}

/**
 * Button used for video & video settings.
 *
 * @returns {ReactElement}
 */
class VideoSettingsButton extends Component<IProps> {
    /**
     * Initializes a new {@code VideoSettingsButton} instance.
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
     * @param {MouseEvent} e - Mousw event.
     * @returns {void}
     */
    _onClick(e?: React.MouseEvent) {
        const { isMobile, isOpen, onVideoOptionsClick, onOpenVideoSettings } = this.props;

        if (isMobile) {
            onOpenVideoSettings();

            return;
        }

        if (isOpen) {
            e?.stopPropagation();
        }
        onVideoOptionsClick();
    }

    /**
     * Implements React's {@link Component#render}.
     *
     * @inheritdoc
     */
    override render() {
        const {
            gumPending,
            hasPermissions,
            hasVideoTrack,
            isDisabled,
            isMobile,
            t,
            visible,
            isOpen,
            buttonKey,
            notifyMode
        } = this.props;
        const videoMuteButton = (
            <VideoMuteButton
                buttonKey = { buttonKey }
                notifyMode = { notifyMode } />
        );

        if (!visible) {
            return videoMuteButton;
        }

        const settingsDisabled = isDisabled || gumPending !== IGUMPendingState.NONE
            || (!isMobile && ((!hasPermissions || isDisabled) && !hasVideoTrack));
        const settingsButton = (
            <ToolboxButtonWithIcon
                ariaControls = { isMobile ? undefined : 'video-settings-dialog' }
                ariaExpanded = { isMobile ? undefined : isOpen }
                ariaHasPopup = { isMobile ? 'dialog' : true }
                ariaLabel = { t('toolbar.videoSettings') }
                buttonKey = { buttonKey }
                icon = { IconArrowUp }
                iconDisabled = { settingsDisabled }
                iconId = 'video-settings-button'
                iconTooltip = { t('toolbar.videoSettings') }
                notifyMode = { notifyMode }
                onIconClick = { this._onClick }
                onIconKeyDown = { isMobile ? undefined : this._onEscClick }>
                { videoMuteButton }
            </ToolboxButtonWithIcon>
        );

        return isMobile ? settingsButton : <VideoSettingsPopup>{ settingsButton }</VideoSettingsPopup>;
    }
}

/**
 * Function that maps parts of Redux state tree into component props.
 *
 * @param {Object} state - Redux state.
 * @returns {Object}
 */
function mapStateToProps(state: IReduxState) {
    const { permissions = { video: false } } = state['features/base/devices'];
    const { isNarrowLayout } = state['features/base/responsive-ui'];
    const { gumPending } = state['features/base/media'].video;
    const isMobile = isMobileBrowser();

    return {
        gumPending,
        hasPermissions: permissions.video,
        hasVideoTrack: Boolean(getLocalJitsiVideoTrack(state)),
        isDisabled: isVideoSettingsButtonDisabled(state),
        isMobile,
        isOpen: Boolean(getVideoSettingsVisibility(state)),
        visible: isMobile ? isSettingEnabled('devices') : !isNarrowLayout
    };
}

const mapDispatchToProps = {
    onVideoOptionsClick: toggleVideoSettings,
    onOpenVideoSettings: () => openSettingsDialog(SETTINGS_TABS.VIDEO)
};

export default translate(connect(
    mapStateToProps,
    mapDispatchToProps
)(VideoSettingsButton));
