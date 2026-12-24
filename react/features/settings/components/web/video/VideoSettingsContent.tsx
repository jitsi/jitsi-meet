import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { connect } from 'react-redux';
import { makeStyles } from 'tss-react/mui';

import { IReduxState, IStore } from '../../../../app/types';
import Icon from '../../../../base/icons/components/Icon';
import { IconImage, IconVideo } from '../../../../base/icons/svg';
import { browser } from '../../../../base/lib-jitsi-meet';
import { Video } from '../../../../base/media/components/index';
import { equals } from '../../../../base/redux/functions';
import { updateSettings } from '../../../../base/settings/actions';
import Checkbox from '../../../../base/ui/components/web/Checkbox';
import ContextMenu from '../../../../base/ui/components/web/ContextMenu';
import ContextMenuItem from '../../../../base/ui/components/web/ContextMenuItem';
import ContextMenuItemGroup from '../../../../base/ui/components/web/ContextMenuItemGroup';
import { checkVirtualBackgroundEnabled, isVirtualBackgroundSupported } from '../../../../virtual-background/functions';
import { openSettingsDialog } from '../../../actions';
import { SETTINGS_TABS } from '../../../constants';
import { createLocalVideoTrack, createLocalVideoTracks } from '../../../functions.web';

/**
 * The type of the React {@code Component} props of {@link VideoSettingsContent}.
 */
export interface IProps {

    /**
     * Callback to change the flip state.
     */
    changeFlip: (flip: boolean) => void;

    /**
     * The deviceId of the camera device currently being used.
     */
    currentCameraDeviceId: string;

    /**
     * Whether the local video flip is disabled.
     */
    disableLocalVideoFlip: boolean | undefined;

    /**
     * Whether or not the local video is flipped.
     */
    localFlipX: boolean;

    /**
     * Open virtual background dialog.
     */
    selectBackground: () => void;

    /**
     * Callback invoked to change current camera.
     */
    setVideoInputDevice: Function;

    /**
     * Callback invoked to toggle the settings popup visibility.
     */
    toggleVideoSettings: Function;

    /**
     * All the camera device ids currently connected.
     */
    videoDeviceIds: string[];

    /**
     * The connected cameras, for the labels of the entries without a preview.
     */
    videoInputDevices: MediaDeviceInfo[];

    /**
    * Whether or not the virtual background is visible.
    */
    visibleVirtualBackground: boolean;
}

const useStyles = makeStyles()(theme => {
    return {
        container: {
            maxHeight: 'calc(100dvh - 100px)',
            overflow: 'auto',
            margin: 0,
            marginBottom: theme.spacing(1),
            position: 'relative',
            right: 'auto'
        },

        previewEntry: {
            backgroundColor: theme.palette.thumbnailBackground,
            cursor: 'pointer',
            height: '138px',
            width: '244px',
            position: 'relative',
            margin: '0 7px',
            marginBottom: theme.spacing(1),
            borderRadius: theme.shape.borderRadius,
            boxSizing: 'border-box',
            overflow: 'hidden',

            '&:last-child': {
                marginBottom: 0
            }
        },

        selectedEntry: {
            border: `2px solid ${theme.palette.settingsVideoPreviewBorder}`
        },

        previewVideo: {
            height: '100%',
            width: '100%',
            objectFit: 'cover'
        },

        placeholder: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
            width: '100%',
            position: 'absolute'
        },

        labelContainer: {
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            maxWidth: '100%',
            zIndex: 2,
            padding: theme.spacing(2)
        },

        label: {
            backgroundColor: 'rgba(0, 0, 0, 0.7)',
            borderRadius: '4px',
            padding: `${theme.spacing(1)} ${theme.spacing(2)}`,
            color: theme.palette.settingsTabText,
            ...theme.typography.labelBold,
            width: 'fit-content',
            maxwidth: `calc(100% - ${theme.spacing(2)} - ${theme.spacing(2)})`,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
        },

        checkboxContainer: {
            padding: '10px 14px'
        }
    };
});

const stopPropagation = (e: React.MouseEvent) => {
    e.stopPropagation();
};

const VideoSettingsContent = ({
    changeFlip,
    currentCameraDeviceId,
    disableLocalVideoFlip,
    localFlipX,
    selectBackground,
    setVideoInputDevice,
    toggleVideoSettings,
    videoDeviceIds,
    videoInputDevices,
    visibleVirtualBackground
}: IProps) => {
    const _componentWasUnmounted = useRef(false);
    const [ trackData, setTrackData ] = useState<Array<{ deviceId: string; error?: string; jitsiTrack: any; }>>(
        () => videoDeviceIds.map(deviceId => ({ deviceId, jitsiTrack: null })));
    const { t } = useTranslation();
    const videoDevicesRef = useRef(videoDeviceIds);
    const trackDataRef = useRef(trackData);

    // The latest request for the previews, an earlier one stops.
    const requestRef = useRef(0);
    const { classes, cx, theme } = useStyles();

    /**
     * Toggles local video flip state.
     *
     * @returns {void}
     */
    const _onToggleFlip = useCallback(() => {
        changeFlip(!localFlipX);
    }, [ localFlipX, changeFlip ]);

    /**
     * Destroys all the tracks from trackData object.
     *
     * @param {Object[]} tracks - An array of tracks that are to be disposed.
     * @returns {Promise<void>}
     */
    const _disposeTracks = (tracks: { jitsiTrack: any; }[]) => {
        tracks.forEach(({ jitsiTrack }) => {
            jitsiTrack?.dispose();
        });
    };

    /**
     * Creates and updates the track data.
     *
     * @returns {void}
     */
    const _setTracks = async () => {
        const request = ++requestRef.current;
        const isCurrent = () => !_componentWasUnmounted.current && request === requestRef.current;
        let newTrackData: typeof trackData = videoDeviceIds.map(deviceId => ({ deviceId, jitsiTrack: null }));
        const update = () => {
            setTrackData(newTrackData);
            trackDataRef.current = newTrackData;
        };

        _disposeTracks(trackDataRef.current);
        update();

        // Firefox grants access per camera and doesn't report which ones would prompt, so ask for one at a time.
        if (browser.isFirefox()) {
            // The camera in use, if any, goes first: it is already allowed.
            const ids = [
                ...videoDeviceIds.filter(id => id === currentCameraDeviceId),
                ...videoDeviceIds.filter(id => id !== currentCameraDeviceId)
            ];

            for (const deviceId of ids) {
                if (!isCurrent()) {
                    return;
                }

                const preview = await createLocalVideoTrack(deviceId);

                if (!isCurrent()) {
                    preview.jitsiTrack?.dispose();

                    return;
                }
                newTrackData = newTrackData.map(data => data.deviceId === deviceId ? preview : data);
                update();

                // No more prompts once the user declined one.
                if (preview.permissionDenied) {
                    return;
                }
            }

            return;
        }

        const tracks = await createLocalVideoTracks(videoDeviceIds, 5000);

        // In case the component gets unmounted before the tracks are created
        // avoid a leak by not setting the state
        if (isCurrent()) {
            newTrackData = tracks;
            update();
        } else {
            _disposeTracks(tracks);
        }
    };

    /**
     * Returns the click handler used when selecting the video preview.
     *
     * @param {string} deviceId - The id of the camera device.
     * @returns {Function}
     */
    const _onEntryClick = (deviceId: string) => (e?: React.MouseEvent) => {
        // The popover toggles on any click inside it, which would open the popup again.
        e?.stopPropagation();
        setVideoInputDevice(deviceId);
        toggleVideoSettings();
    };

    /**
     * Renders a preview entry.
     *
     * @param {Object} data - The track data.
     * @param {number} index - The index of the entry.
     * @returns {React$Node}
     */
    // eslint-disable-next-line react/no-multi-comp
    const _renderPreviewEntry = (data: { deviceId: string; error?: string; jitsiTrack: any | null; },
            index: number) => {
        const { error, jitsiTrack, deviceId } = data;
        const isSelected = deviceId === currentCameraDeviceId;
        const key = `vp-${index}`;
        const tabIndex = '0';
        const previewProps: any = {
            className: classes.previewEntry,
            key,
            tabIndex
        };
        const label = jitsiTrack?.getTrackLabel()
            || videoInputDevices.find(device => device.deviceId === deviceId)?.label;

        if (isSelected) {
            previewProps['aria-checked'] = true;
            previewProps.className = cx(classes.previewEntry, classes.selectedEntry);
        } else {
            previewProps['aria-checked'] = false;
            previewProps.onClick = _onEntryClick(deviceId);
            previewProps.onKeyDown = (e: React.KeyboardEvent) => {
                if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();

                    if (!e.repeat) {
                        previewProps.onClick();
                    }
                }
            };
        }

        return (
            <div
                { ...previewProps }
                role = 'menuitemradio'>
                <div className = { classes.labelContainer }>
                    {label && <div className = { classes.label }>
                        <span>{label}</span>
                    </div>}
                </div>
                { error && <div className = { classes.placeholder }>{t(error)}</div> }
                { !error && !jitsiTrack && (
                    <div className = { classes.placeholder }>
                        <Icon
                            color = { theme.palette.icon02 }
                            size = { 36 }
                            src = { IconVideo } />
                    </div>
                ) }
                { jitsiTrack && (
                    <Video
                        className = { cx(classes.previewVideo, localFlipX && 'flipVideoX') }
                        id = { `video_settings_preview-${index}` }
                        playsinline = { true }
                        videoTrack = {{ jitsiTrack }} />
                ) }
            </div>
        );
    };

    useEffect(() => {
        _setTracks();

        return () => {
            _componentWasUnmounted.current = true;
            _disposeTracks(trackDataRef.current);
        };
    }, []);

    useEffect(() => {
        if (!equals(videoDeviceIds, videoDevicesRef.current)) {
            _setTracks();
            videoDevicesRef.current = videoDeviceIds;
        }
    }, [ videoDeviceIds ]);

    return (
        <ContextMenu
            activateFocusTrap = { true }
            className = { classes.container }
            hidden = { false }
            id = 'video-settings-dialog'>
            <ContextMenuItemGroup role = 'group'>
                {trackData.map((data, i) => _renderPreviewEntry(data, i))}
            </ContextMenuItemGroup>
            <ContextMenuItemGroup role = 'group'>
                { visibleVirtualBackground && <ContextMenuItem
                    accessibilityLabel = { t('virtualBackground.title') }
                    icon = { IconImage }
                    onClick = { selectBackground }
                    role = 'menuitem'
                    text = { t('virtualBackground.title') } /> }
                {!disableLocalVideoFlip && (
                    <div
                        className = { classes.checkboxContainer }
                        onClick = { stopPropagation }
                        role = 'menuitem'>
                        <Checkbox
                            checked = { localFlipX }
                            label = { t('videothumbnail.mirrorVideo') }
                            onChange = { _onToggleFlip } />
                    </div>
                )}
            </ContextMenuItemGroup>
        </ContextMenu>
    );
};

const mapStateToProps = (state: IReduxState) => {
    const { disableLocalVideoFlip } = state['features/base/config'];
    const { localFlipX } = state['features/base/settings'];

    return {
        disableLocalVideoFlip,
        localFlipX: Boolean(localFlipX),
        videoInputDevices: state['features/base/devices'].availableDevices.videoInput ?? [],
        visibleVirtualBackground: isVirtualBackgroundSupported(state)
        && checkVirtualBackgroundEnabled(state)
    };
};

const mapDispatchToProps = (dispatch: IStore['dispatch']) => {
    return {
        selectBackground: () => dispatch(openSettingsDialog(SETTINGS_TABS.VIRTUAL_BACKGROUND)),
        changeFlip: (flip: boolean) => {
            dispatch(updateSettings({
                localFlipX: flip
            }));
        }
    };
};

export default connect(mapStateToProps, mapDispatchToProps)(VideoSettingsContent);
