import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { makeStyles } from 'tss-react/mui';

import {
    TOOLBAR_TIMEOUT,
    blurToolbarControl,
    focusToolbarControl,
    getTabFocusDirection,
    getToolbarControlFromTarget
} from '../../../always-on-top/toolbarFocus';
import { IReduxState } from '../../../app/types';
import Avatar from '../../../base/avatar/components/Avatar';
import { getLocalParticipant, getParticipantDisplayName } from '../../../base/participants/functions';
import DisplayNameBadge from '../../../display-name/components/web/DisplayNameBadge';
import { getStageParticipantTypography } from '../../../display-name/components/web/styles';
import { getLargeVideoParticipant } from '../../../large-video/functions';
import { isPrejoinPageVisible } from '../../../prejoin/functions.any';
import HangupButton from '../../../toolbox/components/HangupButton';
import AudioMuteButton from '../../../toolbox/components/web/AudioMuteButton';
import VideoMuteButton from '../../../toolbox/components/web/VideoMuteButton';
import { getPiPVideoTrack, shouldShowPiPAvatar } from '../../functions';
import logger from '../../logger';

const useStyles = makeStyles<void, 'controls'>()((theme, _params, classes) => {
    return {
        container: {
            backgroundColor: theme.palette.largeVideoBackground,
            color: theme.palette.text01,
            height: '100vh',
            overflow: 'hidden',
            position: 'relative',
            userSelect: 'none',
            width: '100vw',

            '& *, & *::before, & *::after': {
                boxSizing: 'border-box'
            }
        },
        videoArea: {
            alignItems: 'center',
            backgroundColor: theme.palette.largeVideoBackground,
            display: 'flex',
            height: '100%',
            justifyContent: 'center',
            overflow: 'hidden',
            position: 'relative',
            width: '100%',

            [`&:hover .${classes.controls}`]: {
                opacity: 1,
                pointerEvents: 'auto'
            }
        },
        videoElement: {
            backgroundColor: theme.palette.largeVideoBackground,
            height: '100%',
            objectFit: 'contain',
            width: '100%'
        },
        avatarPlaceholder: {
            alignItems: 'center',
            backgroundColor: theme.palette.largeVideoPlaceholder,
            display: 'flex',
            height: '100%',
            justifyContent: 'center',
            width: '100%'
        },
        floatingControls: {
            alignItems: 'center',
            bottom: theme.spacing(4),
            display: 'flex',
            flexDirection: 'column',
            gap: theme.spacing(2),
            left: 0,
            pointerEvents: 'none',
            position: 'absolute',
            width: '100%',
            zIndex: 10
        },
        participantName: {
            ...getStageParticipantTypography(theme),
            display: 'flex',
            justifyContent: 'center',
            pointerEvents: 'none',
            width: '100%'
        },
        controls: {
            opacity: 0,
            pointerEvents: 'none',
            transition: 'opacity 0.3s ease',

            '& .toolbox-icon.hangup-button': {
                backgroundColor: theme.palette.actionDanger,

                '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': {
                        backgroundColor: theme.palette.actionDangerHover
                    },

                    '&:active': {
                        backgroundColor: theme.palette.actionDangerActive
                    }
                },

                '& svg': {
                    fill: theme.palette.icon01
                }
            }
        },
        controlsVisible: {
            opacity: 1,
            pointerEvents: 'auto'
        }
    };
});

/**
 * Renders the participant video, avatar fallback, display name and controls inside the Document PiP window.
 *
 * @returns {React.ReactElement}
 */
export function DocumentPiPView() {
    const { classes, cx } = useStyles();
    const [ keyboardControlsVisible, setKeyboardControlsVisible ] = useState(false);
    const controlsRef = useRef<HTMLDivElement>(null);
    const hideTimerRef = useRef<number | undefined>(undefined);
    const keyboardControlsVisibleRef = useRef(keyboardControlsVisible);
    const keyboardNavRef = useRef(true);
    const lastFocusedControlRef = useRef<HTMLElement | null>(null);
    const videoAreaRef = useRef<HTMLDivElement>(null);
    const videoRef = useRef<HTMLVideoElement>(null);

    keyboardControlsVisibleRef.current = keyboardControlsVisible;

    const clearHideTimer = useCallback(() => {
        const ownerWindow = controlsRef.current?.ownerDocument.defaultView ?? window;

        if (hideTimerRef.current !== undefined) {
            ownerWindow.clearTimeout(hideTimerRef.current);
            hideTimerRef.current = undefined;
        }
    }, []);

    const scheduleControlsHide = useCallback(() => {
        const controls = controlsRef.current;
        const ownerWindow = controls?.ownerDocument.defaultView;

        if (!controls || !ownerWindow) {
            return;
        }

        clearHideTimer();
        hideTimerRef.current = ownerWindow.setTimeout(() => {
            hideTimerRef.current = undefined;

            if (videoAreaRef.current?.matches(':hover')) {
                scheduleControlsHide();

                return;
            }

            setKeyboardControlsVisible(false);
            blurToolbarControl(controls);
        }, TOOLBAR_TIMEOUT);
    }, [ clearHideTimer ]);
    const isOnPrejoin = useSelector(isPrejoinPageVisible);
    const localParticipant = useSelector((state: IReduxState) => getLocalParticipant(state));
    const largeVideoParticipant = useSelector(getLargeVideoParticipant);
    const participant = isOnPrejoin ? localParticipant : largeVideoParticipant;
    const videoTrack = useSelector((state: IReduxState) => getPiPVideoTrack(state, participant));
    const participantName = useSelector((state: IReduxState) =>
        participant?.id ? getParticipantDisplayName(state, participant.id) : '');
    const shouldShowAvatar = shouldShowPiPAvatar(videoTrack);

    useEffect(() => {
        const video = videoRef.current;

        if (!video || shouldShowAvatar || !videoTrack?.jitsiTrack) {
            return;
        }

        videoTrack.jitsiTrack.attach(video).catch((error: Error) => {
            logger.error('Failed to attach video track in Document PiP:', error);
        });

        return () => {
            try {
                videoTrack.jitsiTrack.detach(video);
            } catch (error) {
                logger.error('Failed to detach video track in Document PiP:', error);
            }
        };
    }, [ videoTrack, shouldShowAvatar ]);

    useEffect(() => {
        const ownerDoc = controlsRef.current?.ownerDocument;
        const ownerWindow = ownerDoc?.defaultView;

        if (!ownerDoc || !ownerWindow) {
            return;
        }

        const onCaptureKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Tab' && !event.altKey && !event.ctrlKey && !event.metaKey) {
                keyboardNavRef.current = true;
            }
        };
        const onPointerDown = () => {
            keyboardNavRef.current = false;
            clearHideTimer();
            setKeyboardControlsVisible(false);
        };
        const onKeyDown = (event: KeyboardEvent) => {
            const isHovered = Boolean(videoAreaRef.current?.matches(':hover'));
            const isControlsVisible = keyboardControlsVisibleRef.current || isHovered;
            const focusInsideControls = Boolean(
                controlsRef.current && ownerDoc.activeElement && controlsRef.current.contains(ownerDoc.activeElement)
            );
            const tabDirection = getTabFocusDirection(event, isControlsVisible)
                ?? (!focusInsideControls && event.key === 'Tab' && event.shiftKey
                    && !event.altKey && !event.ctrlKey && !event.metaKey
                    ? 'last'
                    : null);

            if (tabDirection) {
                event.preventDefault();
                setKeyboardControlsVisible(true);
                focusToolbarControl(controlsRef.current, tabDirection, lastFocusedControlRef.current);
                scheduleControlsHide();
            } else if (keyboardControlsVisibleRef.current) {
                scheduleControlsHide();
            }
        };
        const onWindowBlur = () => {
            clearHideTimer();
            setKeyboardControlsVisible(false);
        };

        ownerDoc.addEventListener('keydown', onCaptureKeyDown, true);
        ownerDoc.addEventListener('pointerdown', onPointerDown, true);
        ownerWindow.addEventListener('keydown', onKeyDown);
        ownerWindow.addEventListener('blur', onWindowBlur);

        return () => {
            clearHideTimer();
            ownerDoc.removeEventListener('keydown', onCaptureKeyDown, true);
            ownerDoc.removeEventListener('pointerdown', onPointerDown, true);
            ownerWindow.removeEventListener('keydown', onKeyDown);
            ownerWindow.removeEventListener('blur', onWindowBlur);
        };
    }, [ clearHideTimer, scheduleControlsHide ]);

    const onControlsBlur = useCallback((event: React.FocusEvent<HTMLDivElement>) => {
        const ownerNode = (event.currentTarget.ownerDocument.defaultView as { Node?: typeof Node; } | null)?.Node ?? Node;

        if (!(event.relatedTarget instanceof ownerNode) || !event.currentTarget.contains(event.relatedTarget)) {
            clearHideTimer();
            setKeyboardControlsVisible(false);
        }
    }, [ clearHideTimer ]);

    const onControlsFocus = useCallback((event: React.FocusEvent<HTMLDivElement>) => {
        lastFocusedControlRef.current = getToolbarControlFromTarget(controlsRef.current, event.target)
            ?? lastFocusedControlRef.current;

        if (keyboardNavRef.current) {
            setKeyboardControlsVisible(true);
            scheduleControlsHide();
        }
    }, [ scheduleControlsHide ]);

    return (
        <div className = { classes.container }>
            <div
                className = { classes.videoArea }
                ref = { videoAreaRef }>
                {shouldShowAvatar ? (
                    <div className = { classes.avatarPlaceholder }>
                        <Avatar
                            participantId = { participant?.id }
                            size = { 120 } />
                    </div>
                ) : (
                    <video
                        autoPlay = { true }
                        className = { classes.videoElement }
                        muted = { true }
                        playsInline = { true }
                        ref = { videoRef } />
                )}
                <div className = { classes.floatingControls }>
                    {participantName && <div className = { classes.participantName }>
                        <DisplayNameBadge name = { participantName } />
                    </div>}
                    <div
                        className = { cx(
                            classes.controls,
                            keyboardControlsVisible && classes.controlsVisible,
                            'toolbox-content-items'
                        ) }
                        onBlur = { onControlsBlur }
                        onFocus = { onControlsFocus }
                        ref = { controlsRef }>
                        <AudioMuteButton
                            disableTooltip = { true }
                            registerKeyboardShortcut = { false } />
                        <VideoMuteButton
                            disableTooltip = { true }
                            registerKeyboardShortcut = { false } />
                        <HangupButton
                            customClass = 'hangup-button'
                            disableTooltip = { true } />
                    </div>
                </div>
            </div>
        </div>
    );
}
