import React, { ReactNode } from 'react';
import { makeStyles } from 'tss-react/mui';

import ContextMenuItem, { IProps as ItemProps } from './ContextMenuItem';


interface IProps {

    /**
     * List of actions in this group.
     */
    actions?: Array<ItemProps & {

        /**
         * Keeps an item the same element while its text changes. The text is used otherwise.
         */
        itemKey?: string;
    }>;

    /**
     * The children of the component.
     */
    children?: ReactNode;

    /**
     * The optional role of the component.
     */
    role?: string;
}

const useStyles = makeStyles()(theme => {
    return {
        contextMenuItemGroup: {
            '&:not(:empty)': {
                padding: `${theme.spacing(2)} 0`
            },

            '& + &:not(:empty)': {
                borderTop: `1px solid ${theme.palette.overflowMenuSeparator}`
            },

            '&:first-of-type': {
                paddingTop: 0
            },

            '&:last-of-type': {
                paddingBottom: 0
            }
        }
    };
});

const ContextMenuItemGroup = ({
    actions,
    children,
    ...rest
}: IProps) => {
    const { classes: styles } = useStyles();

    return (
        <div
            className = { styles.contextMenuItemGroup }
            { ...rest }>
            {children}
            {actions?.map(({ itemKey, ...actionProps }) => (
                <ContextMenuItem
                    key = { itemKey ?? actionProps.text }
                    { ...actionProps } />
            ))}
        </div>
    );
};

export default ContextMenuItemGroup;
