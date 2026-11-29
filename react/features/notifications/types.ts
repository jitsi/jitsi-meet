import React from 'react';

export interface INotificationProps {
    appearance?: string;
    concatText?: boolean;

    /**
     * The interpolation values for the translation of each custom action name, by index.
     */
    customActionArguments?: Array<{ [key: string]: string | number; } | undefined>;
    customActionHandler?: Function[];
    customActionNameKey?: string[];
    customActionType?: string[];
    description?: string | React.ReactNode;
    descriptionArguments?: Object;
    descriptionKey?: string;
    disableClosing?: boolean;
    hideErrorSupportLink?: boolean;
    icon?: string;
    maxLines?: number;
    title?: string;
    titleArguments?: {
        [key: string]: string | number;
    };
    titleKey?: string;
    uid?: string;
}
