import React from 'react';
import { useTranslation } from 'react-i18next';
import { makeStyles } from 'tss-react/mui';

import Button from '../../base/ui/components/web/Button';

interface IProps {

    /**
     * Starts the test.
     */
    onStart: () => void;
}

const useStyles = makeStyles()(theme => {
    return {
        card: {
            alignItems: 'center',
            backgroundColor: theme.palette.settingsSectionBackground,
            border: `1px solid ${theme.palette.dialogBorder}`,
            borderRadius: `${theme.shape.borderRadius}px`,
            display: 'flex',
            gap: '12px',
            padding: '12px'
        },
        description: {
            ...theme.typography.labelRegular,
            color: theme.palette.dialogSecondaryText
        },
        text: {
            display: 'flex',
            flex: 1,
            flexDirection: 'column',
            gap: theme.spacing(1)
        },
        title: {
            ...theme.typography.bodyShortBold,
            color: theme.palette.dialogText
        }
    };
});

/**
 * Offers the audio test in the audio settings.
 *
 * @param {IProps} props - The component's props.
 * @returns {JSX.Element}
 */
const AudioTestPrompt = ({ onStart }: IProps) => {
    const { classes } = useStyles();
    const { t } = useTranslation();

    return (
        <div className = { classes.card }>
            <div className = { classes.text }>
                <span className = { classes.title }>{ t('audioTest.promptTitle') }</span>
                <span className = { classes.description }>{ t('audioTest.promptDescription') }</span>
            </div>
            <Button
                accessibilityLabel = { t('audioTest.promptButton') }
                labelKey = 'audioTest.promptButton'
                onClick = { onStart }
                size = 'small' />
        </div>
    );
};

export default AudioTestPrompt;
