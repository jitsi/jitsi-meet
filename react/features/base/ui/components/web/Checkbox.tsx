import React, { useCallback, useRef } from 'react';
import { makeStyles } from 'tss-react/mui';

import { isMobileBrowser } from '../../../environment/utils';
import Icon from '../../../icons/components/Icon';
import { IconCheck } from '../../../icons/svg';

interface ICheckboxProps {

    /**
     * Whether the input is checked or not.
     */
    checked?: boolean;

    /**
     * Class name for additional styles.
     */
    className?: string;

    /**
     * Whether the input is disabled or not.
     */
    disabled?: boolean;

    /**
     * The id of the input.
     */
    id?: string;

    /**
     * The label of the input.
     */
    label: string;

    /**
     * The name of the input.
     */
    name?: string;

    /**
     * Change callback.
     */
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;

    /**
     * The type of the input. A radio input looks the same, with a round box, and lets the user choose only one
     * of the inputs that share its name.
     */
    type?: 'checkbox' | 'radio';
}

const useStyles = makeStyles()(theme => {
    return {
        formControl: {
            ...theme.typography.bodyLongRegular,
            color: theme.palette.checkboxLabel,
            display: 'inline-flex',
            alignItems: 'center',

            '&.is-mobile': {
                ...theme.typography.bodyLongRegularLarge

            }
        },

        disabled: {
            cursor: 'not-allowed'
        },

        clickableLabel: {
            cursor: 'pointer'
        },

        activeArea: {
            display: 'grid',
            placeContent: 'center',
            width: '24px',
            height: '24px',
            backgroundColor: 'transparent',
            marginRight: '15px',
            position: 'relative',
            cursor: 'pointer',
            flexShrink: 0,

            '& input[type="checkbox"], & input[type="radio"]': {
                appearance: 'none',
                backgroundColor: 'transparent',
                margin: '3px',
                font: 'inherit',
                color: theme.palette.checkboxBorder,
                width: '18px',
                height: '18px',
                border: `2px solid ${theme.palette.checkboxBorder}`,
                borderRadius: '3px',

                display: 'grid',
                placeContent: 'center',

                '&::before': {
                    content: 'url("")',
                    width: '18px',
                    height: '18px',
                    opacity: 0,
                    backgroundColor: theme.palette.checkboxChecked,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: 0,
                    borderRadius: '3px',
                    transition: '.2s'
                },

                '&:checked::before': {
                    opacity: 1
                },

                '&:disabled': {
                    backgroundColor: theme.palette.checkboxDisabledBackground,
                    borderColor: theme.palette.checkboxDisabledBorder,

                    '&::before': {
                        backgroundColor: theme.palette.checkboxDisabledChecked
                    }
                },

                '&:checked+.checkmark': {
                    opacity: 1
                }
            },

            '& input[type="radio"], & input[type="radio"]::before': {
                borderRadius: '50%'
            },

            '& .checkmark': {
                position: 'absolute',
                left: '3px',
                top: '3px',
                opacity: 0,
                transition: '.2s'
            },

            '&.is-mobile': {
                width: '40px',
                height: '40px',

                '& input[type="checkbox"], & input[type="radio"]': {
                    width: '24px',
                    height: '24px',

                    '&::before': {
                        width: '24px',
                        height: '24px'
                    }
                },

                '& .checkmark': {
                    left: '11px',
                    top: '10px'
                }
            }
        }
    };
});

/**
 * Hack the useId hook.
 * This is used rarely and the entropy is high enough to not worry about duplication.
 * TODO: When v17->v18 is completed, remove this! Ref: https://github.com/jitsi/jitsi-meet/issues/15709.
 *
 * @returns {string} Random ten digit ID string.
 */
const useId = (): string => {
    const alphabet = 'abcdefghijklmnopqrstuvwxyz1234567890';

    let newId = '';

    for (let i = 0; i < 10; i++) {
        const index = Math.floor(Math.random() * alphabet.length);

        newId += alphabet[index];
    }

    return newId;
};

const Checkbox = ({
    checked,
    className,
    disabled,
    id,
    label,
    name,
    onChange,
    type = 'checkbox'
}: ICheckboxProps) => {
    const { classes: styles, cx, theme } = useStyles();
    const isMobile = isMobileBrowser();
    const labelRef = useRef<HTMLLabelElement | null>(null);
    const generatedIdRef = useRef<string | null>(null);

    const toggleCheckbox = useCallback(() => {
        labelRef.current?.click();
    }, []);

    let inputId = id;

    if (!inputId) {
        if (!generatedIdRef.current) {
            generatedIdRef.current = name ? `checkbox-${name}-${useId()}` : `checkbox-${useId()}`;
        }

        inputId = generatedIdRef.current;
    }

    return (
        <div className = { cx(styles.formControl, isMobile && 'is-mobile', className) }>
            <div className = { cx(styles.activeArea, isMobile && 'is-mobile', disabled && styles.disabled) }>
                <input
                    checked = { checked }
                    disabled = { disabled }
                    id = { inputId }
                    name = { name }
                    onChange = { onChange }
                    type = { type } />
                <Icon
                    aria-hidden = { true }
                    className = 'checkmark'
                    color = { disabled ? theme.palette.icon03 : theme.palette.icon01 }
                    onClick = { toggleCheckbox }
                    size = { 18 }
                    src = { IconCheck } />
            </div>
            <label
                className = { cx(styles.clickableLabel) }
                htmlFor = { inputId }
                ref = { labelRef }>
                {label}
            </label>
        </div>
    );
};

export default Checkbox;
