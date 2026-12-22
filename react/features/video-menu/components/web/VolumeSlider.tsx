import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { makeStyles } from 'tss-react/mui';

import Icon from '../../../base/icons/components/Icon';
import { IconVolumeOff, IconVolumeUp } from '../../../base/icons/svg';
import { VOLUME_SLIDER_SCALE } from '../../constants';

/**
 * The type of the React {@code Component} props of {@link VolumeSlider}.
 */
interface IProps {

    /**
     * The callback to invoke when the audio slider value changes.
     */
    onChange: Function;

    /**
     * The callback to invoke when the mute button is clicked, with whether
     * the audio should be muted.
     */
    onMutedChange: (muted: boolean) => void;

    /**
     * The volume the audio slider shows, a number between 0 and 1. At 0 the
     * audio is muted.
     */
    value: number;
}

const useStyles = makeStyles()(theme => {
    return {
        container: {
            minHeight: '40px',
            minWidth: '180px',
            width: '100%',
            boxSizing: 'border-box',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            padding: '10px 16px',

            '&:hover': {
                backgroundColor: theme.palette.videoMenuSliderBackground
            }
        },

        icon: {
            minWidth: '20px',
            marginRight: '16px',
            position: 'relative'
        },

        sliderContainer: {
            position: 'relative',
            width: '100%'
        },

        slider: {
            position: 'absolute',
            width: '100%',
            top: '50%',
            transform: 'translate(0, -50%)'
        }
    };
});

const _onClick = (e: React.MouseEvent) => {
    e.stopPropagation();
};

const VolumeSlider = ({
    onChange,
    onMutedChange,
    value
}: IProps) => {
    const { classes, cx } = useStyles();
    const { t } = useTranslation();
    const muted = value === 0;
    const volumeLevel = Math.round(value * VOLUME_SLIDER_SCALE);

    const _onVolumeChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
        onChange(Number(event.currentTarget.value) / VOLUME_SLIDER_SCALE);
    }, [ onChange ]);

    const _onMuteClick = useCallback(() => {
        onMutedChange(!muted);
    }, [ muted, onMutedChange ]);

    return (
        <div
            className = { cx('popupmenu__contents', classes.container) }
            onClick = { _onClick }>
            <span className = { classes.icon }>
                <Icon
                    ariaLabel = { t(muted ? 'videothumbnail.unmuteForMe' : 'videothumbnail.muteForMe') }
                    onClick = { _onMuteClick }
                    role = 'button'
                    size = { 22 }
                    src = { muted ? IconVolumeOff : IconVolumeUp }
                    tabIndex = { 0 } />
            </span>
            <div className = { classes.sliderContainer }>
                <input
                    aria-label = { t('volumeSlider') }
                    aria-valuemax = { VOLUME_SLIDER_SCALE }
                    aria-valuemin = { 0 }
                    aria-valuenow = { volumeLevel }
                    className = { cx('popupmenu__volume-slider', classes.slider) }
                    max = { VOLUME_SLIDER_SCALE }
                    min = { 0 }
                    onChange = { _onVolumeChange }
                    tabIndex = { 0 }
                    type = 'range'
                    value = { volumeLevel } />
            </div>
        </div>
    );
};

export default VolumeSlider;
