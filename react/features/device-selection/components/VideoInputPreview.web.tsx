import React from 'react';
import { makeStyles } from 'tss-react/mui';

import { Video } from '../../base/media/components/index';

/**
 * The type of the React {@code Component} props of {@link VideoInputPreview}.
 */
interface IProps {

    /**
     * An error message to display instead of a preview. Displaying an error
     * will take priority over displaying a video preview.
     */
    error: string | null;

    /**
     * Whether or not the local video is flipped.
     */
    localFlipX: boolean;

    /**
     * The JitsiLocalTrack to display, or null while there is none.
     */
    track: Object | null;
}

const useStyles = makeStyles()(theme => {
    return {
        container: {
            position: 'relative',
            borderRadius: '3px',
            overflow: 'hidden',
            marginBottom: theme.spacing(4),

            // The default height of a video element. Keeps the error visible while there is no video.
            minHeight: '150px',
            backgroundColor: theme.palette.deviceSelectorVideoPreview
        },

        video: {
            height: 'auto',
            width: '100%',
            overflow: 'hidden'
        },

        errorText: {
            color: theme.palette.deviceSelectorText,
            left: 0,
            position: 'absolute',
            right: 0,
            textAlign: 'center',
            top: '50%'
        }
    };
});

const VideoInputPreview = ({ error, localFlipX, track }: IProps) => {
    const { classes, cx } = useStyles();

    return (
        <div className = { classes.container }>
            {track && (
                <Video
                    className = { cx(classes.video, localFlipX && 'flipVideoX') }
                    id = 'settings_video_input_preview'
                    playsinline = { true }
                    videoTrack = {{ jitsiTrack: track }} />
            )}
            {error && (
                <div className = { classes.errorText }>
                    {error}
                </div>
            )}
        </div>
    );
};

export default VideoInputPreview;
