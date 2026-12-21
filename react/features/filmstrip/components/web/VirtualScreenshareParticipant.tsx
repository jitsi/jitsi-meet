import React, { RefObject, TouchEventHandler } from 'react';
import { useSelector } from 'react-redux';
import { useStyles } from 'tss-react/mui';

import VideoTrack from '../../../base/media/components/web/VideoTrack';
import Tooltip from '../../../base/tooltip/components/Tooltip';
import { ITrack } from '../../../base/tracks/types';
import { LAYOUTS } from '../../../video-layout/constants';
import { getCurrentLayout } from '../../../video-layout/functions.web';

import ThumbnailBottomIndicators from './ThumbnailBottomIndicators';
import ThumbnailTopIndicators from './ThumbnailTopIndicators';

interface IProps {

    /**
     * An object containing the CSS classes.
     */
    classes?: Partial<Record<
        'containerBackground' |
        'indicatorsContainer' |
        'indicatorsTopContainer' |
        'tintBackground' |
        'indicatorsBottomContainer' |
        'indicatorsBackground' |
        'keyboardPinButton',
        string
    >>;

    /**
     * The class name that will be used for the container.
     */
    containerClassName: string;

    /**
     * Lets the parent's blur handler tell whether focus is still inside the thumbnail.
     */
    containerRef?: RefObject<HTMLSpanElement>;

    /**
     * Indicates whether the thumbnail is hovered or not.
     */
    isHovered: boolean;

    /**
     * Indicates whether the thumbnail is for local screenshare or not.
     */
    isLocal: boolean;

    /**
     * Indicates whether we are currently running in a mobile browser.
     */
    isMobile: boolean;

    /**
     * Hides the hover UI when keyboard focus leaves the thumbnail.
     */
    onBlur: () => void;

    /**
     * Click handler.
     */
    onClick: (e?: React.MouseEvent) => void;

    /**
     * Shows the hover UI when keyboard focus enters the thumbnail.
     */
    onFocus: () => void;

    /**
     * Mouse enter handler.
     */
    onMouseEnter: (e?: React.MouseEvent) => void;

    /**
     * Mouse leave handler.
     */
    onMouseLeave: (e?: React.MouseEvent) => void;

    /**
     * Mouse move handler.
     */
    onMouseMove: (e?: React.MouseEvent) => void;

    /**
     * Pins or unpins the thumbnail on Enter or Space.
     */
    onPinButtonKeyDown: (e: React.KeyboardEvent) => void;

    /**
     * Touch end handler.
     */
    onTouchEnd: TouchEventHandler;

    /**
     * Touch move handler.
     */
    onTouchMove: TouchEventHandler;

    /**
     * Touch start handler.
     */
    onTouchStart: TouchEventHandler;

    /**
     * The ID of the virtual screen share participant.
     */
    participantId: string;

    /**
     * Accessible name of the keyboard-only pin button.
     */
    pinButtonLabel: string;

    /**
     * Whether or not to display a tint background over tile.
     */
    shouldDisplayTintBackground: boolean;

    /**
     * An object with the styles for thumbnail.
     */
    styles: any;

    /**
     * The type of thumbnail.
     */
    thumbnailType: string;

    /**
     * JitsiTrack instance.
     */
    videoTrack: ITrack;
}

const VirtualScreenshareParticipant = ({
    classes,
    containerClassName,
    containerRef,
    isHovered,
    isLocal,
    isMobile,
    onBlur,
    onClick,
    onFocus,
    onMouseEnter,
    onMouseLeave,
    onMouseMove,
    onTouchEnd,
    onTouchMove,
    onTouchStart,
    onPinButtonKeyDown,
    participantId,
    pinButtonLabel,
    shouldDisplayTintBackground,
    styles,
    videoTrack,
    thumbnailType
}: IProps) => {
    const currentLayout = useSelector(getCurrentLayout);
    const videoTrackId = videoTrack?.jitsiTrack?.getId();
    const video = videoTrack && <VideoTrack
        id = { isLocal ? 'localScreenshare_container' : `remoteVideo_${videoTrackId || ''}` }
        muted = { true }
        style = { styles.video }
        videoTrack = { videoTrack } />;

    const { cx } = useStyles();

    return (
        <span
            className = { containerClassName }
            id = { `participant_${participantId}` }
            onBlur = { onBlur }
            onFocus = { onFocus }
            { ...(isMobile
                ? {
                    onTouchEnd,
                    onTouchMove,
                    onTouchStart
                }
                : {
                    onClick,
                    onMouseEnter,
                    onMouseMove,
                    onMouseLeave
                }
            ) }
            ref = { containerRef }
            style = { styles.thumbnail }>
            {/* invisible button, only for keyboard/screen reader users to pin/unpin */}
            <Tooltip content = { pinButtonLabel }>
                <span
                    aria-label = { pinButtonLabel }
                    className = { classes?.keyboardPinButton }
                    onKeyDown = { onPinButtonKeyDown }
                    role = 'button'
                    tabIndex = { 0 } />
            </Tooltip>
            {video}
            <div className = { classes?.containerBackground } />
            <div
                className = { cx(classes?.indicatorsContainer,
                        classes?.indicatorsTopContainer,
                        currentLayout === LAYOUTS.TILE_VIEW && 'tile-view-mode'
                ) }>
                <ThumbnailTopIndicators
                    isHovered = { isHovered }
                    participantId = { participantId }
                    thumbnailType = { thumbnailType } />
            </div>
            {shouldDisplayTintBackground && <div className = { classes?.tintBackground } />}
            <div
                className = { cx(classes?.indicatorsContainer,
                        classes?.indicatorsBottomContainer,
                        currentLayout === LAYOUTS.TILE_VIEW && 'tile-view-mode'
                ) }>
                <ThumbnailBottomIndicators
                    className = { classes?.indicatorsBackground }
                    local = { false }
                    participantId = { participantId }
                    showStatusIndicators = { true } />
            </div>
        </span>);
};

export default VirtualScreenshareParticipant;
