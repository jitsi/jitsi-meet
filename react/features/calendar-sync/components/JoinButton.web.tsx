import React, { Component } from 'react';
import { WithTranslation } from 'react-i18next';

import { translate } from '../../base/i18n/functions';
import Icon from '../../base/icons/components/Icon';
import { IconPlus } from '../../base/icons/svg';
import Tooltip from '../../base/tooltip/components/Tooltip';

/**
 * The type of the React {@code Component} props of {@link JoinButton}.
 */
interface IProps extends WithTranslation {

    /**
     * The function called when the button is pressed.
     */
    onPress: Function;

    /**
     * The meeting URL associated with the {@link JoinButton} instance.
     */
    url: string;
}

/**
 * A React Component for joining an existing calendar meeting.
 *
 * @augments Component
 */
class JoinButton extends Component<IProps> {

    /**
     * Initializes a new {@code JoinButton} instance.
     *
     * @param {*} props - The read-only properties with which the new instance
     * is to be initialized.
     */
    constructor(props: IProps) {
        super(props);

        // Bind event handler so it is only bound once for every instance.
        this._onClick = this._onClick.bind(this);
        this._onKeyDown = this._onKeyDown.bind(this);
    }

    /**
     * Implements React's {@link Component#render}.
     *
     * @inheritdoc
     */
    override render() {
        const { t } = this.props;

        return (
            <Tooltip
                content = { t('calendarSync.joinTooltip') }>
                <div
                    aria-label = { t('calendarSync.joinTooltip') }
                    className = 'button join-button'
                    onClick = { this._onClick }
                    onKeyDown = { this._onKeyDown }
                    role = 'button'
                    tabIndex = { 0 }>
                    <Icon
                        size = '14'
                        src = { IconPlus } />
                </div>
            </Tooltip>
        );
    }

    /**
     * Callback invoked when the component is clicked or activated with the keyboard.
     *
     * @param {Object} event - The DOM click or key event.
     * @private
     * @returns {void}
     */
    _onClick(event: React.MouseEvent | React.KeyboardEvent) {
        this.props.onPress(event, this.props.url);
    }

    /**
     * KeyDown handler for accessibility. Enter and Space activate the button. The default action is prevented so
     * Space does not scroll the page, and repeated key events from a held key are ignored so a single press joins
     * only once. The event is passed on because the {@code onPress} callback stops its propagation.
     *
     * @param {KeyboardEvent} e - The key event to handle.
     *
     * @returns {void}
     */
    _onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
        if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();

            if (!e.repeat) {
                this._onClick(e);
            }
        }
    }
}

export default translate(JoinButton);
