import React, { useCallback, useRef } from 'react';
import { WithTranslation } from 'react-i18next';
import { makeStyles } from 'tss-react/mui';
import { v4 as uuidv4 } from 'uuid';

import { translate } from '../../base/i18n/functions';
import Icon from '../../base/icons/components/Icon';
import { IconPlus } from '../../base/icons/svg';
import { type Image, VIRTUAL_BACKGROUND_TYPE } from '../constants';
import { resizeImage } from '../functions';
import logger from '../logger';

interface IProps extends WithTranslation {

    /**
     * Callback used to set the 'loading' state of the parent component.
     */
    setLoading: Function;

    /**
     * Callback used to set the options.
     */
    setOptions: Function;

    /**
     * Callback used to set the storedImages array.
     */
    setStoredImages: React.Dispatch<React.SetStateAction<Array<Image>>>;

    /**
     * If a label should be displayed alongside the button.
     */
    showLabel: boolean;
}

const useStyles = makeStyles()(theme => {
    return {
        label: {
            ...theme.typography.bodyShortBold,
            color: theme.palette.link01,
            marginBottom: theme.spacing(3),
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center'
        },

        addBackground: {
            marginRight: theme.spacing(3),

            '& svg': {
                fill: `${theme.palette.link01} !important`
            }
        },

        input: {
            display: 'none'
        }
    };
});

/**
 * Component used to upload an image.
 *
 * @param {Object} Props - The props of the component.
 * @returns {React$Node}
 */
function UploadImageButton({
    setLoading,
    setOptions,
    setStoredImages,
    showLabel,
    t
}: IProps) {
    const { classes } = useStyles();
    const uploadImageButton = useRef<HTMLInputElement>(null);
    const uploadImageKeyDown = useCallback((e: React.KeyboardEvent) => {
        if (uploadImageButton.current && (e.key === ' ' || e.key === 'Enter')) {
            e.preventDefault();

            if (!e.repeat) {
                uploadImageButton.current.click();
            }
        }
    }, [ uploadImageButton.current ]);


    const uploadImage = useCallback(async e => {
        const imageFile = e.target.files?.[0];

        // Clear the input so that selecting the same file again fires onChange.
        e.target.value = '';

        if (!imageFile) {
            return;
        }

        const reader = new FileReader();

        reader.readAsDataURL(imageFile);
        reader.onload = async () => {
            let url: string;

            try {
                url = await resizeImage(reader.result);
            } catch (err) {
                setLoading(false);
                logger.error('Failed to process virtual background image!', err);

                return;
            }

            const uuId = uuidv4();

            setStoredImages(images => [
                ...images,
                {
                    id: uuId,
                    src: url
                }
            ]);
            setOptions({
                backgroundEffectEnabled: true,
                backgroundType: VIRTUAL_BACKGROUND_TYPE.IMAGE,
                selectedThumbnail: uuId,
                virtualSource: url
            });
            logger.info('New virtual background image uploaded!');
        };

        reader.onerror = () => {
            setLoading(false);
            logger.error('Failed to upload virtual image!');
        };
    }, [ setLoading, setOptions, setStoredImages ]);

    return (
        <>
            {showLabel && <label
                className = { classes.label }
                htmlFor = 'file-upload'
                onKeyDown = { uploadImageKeyDown }
                tabIndex = { 0 } >
                <Icon
                    className = { classes.addBackground }
                    size = { 24 }
                    src = { IconPlus } />
                {t('virtualBackground.addBackground')}
            </label>}

            <input
                accept = 'image/*'
                className = { classes.input }
                id = 'file-upload'
                onChange = { uploadImage }
                ref = { uploadImageButton }
                role = 'button'
                type = 'file' />
        </>
    );
}

export default translate(UploadImageButton);
