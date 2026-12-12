import React, { Component } from 'react';
import { WithTranslation } from 'react-i18next';
import { connect } from 'react-redux';

import { createCalendarClickedEvent } from '../../analytics/AnalyticsEvents';
import { sendAnalytics } from '../../analytics/functions';
import { IStore } from '../../app/types';
import { translate } from '../../base/i18n/functions';
import Icon from '../../base/icons/components/Icon';
import { IconPlus } from '../../base/icons/svg';
import Tooltip from '../../base/tooltip/components/Tooltip';
import { updateCalendarEvent } from '../actions.web';

/**
 * The type of the React {@code Component} props of {@link AddMeetingUrlButton}.
 */
interface IProps extends WithTranslation {

    /**
     * The calendar ID associated with the calendar event.
     */
    calendarId: string;

    /**
     * Invoked to add a meeting URL to a calendar event.
     */
    dispatch: IStore['dispatch'];

    /**
     * The ID of the calendar event that will have a meeting URL added on click.
     */
    eventId: string;
}

/**
 * A React Component for adding a meeting URL to an existing calendar event.
 *
 * @augments Component
 */
class AddMeetingUrlButton extends Component<IProps> {
    /**
     * Initializes a new {@code AddMeetingUrlButton} instance.
     *
     * @inheritdoc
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
        return (
            <Tooltip content = { this.props.t('calendarSync.addMeetingURL') }>
                <div
                    aria-label = { this.props.t('calendarSync.addMeetingURL') }
                    className = 'button add-button'
                    onClick = { this._onClick }
                    onKeyDown = { this._onKeyDown }
                    role = 'button'
                    tabIndex = { 0 }>
                    <Icon src = { IconPlus } />
                </div>
            </Tooltip>
        );
    }

    /**
     * Dispatches an action to adding a meeting URL to a calendar event.
     *
     * @returns {void}
     */
    _onClick() {
        const { calendarId, dispatch, eventId } = this.props;

        sendAnalytics(createCalendarClickedEvent('add.url'));

        dispatch(updateCalendarEvent(eventId, calendarId));
    }

    /**
     * KeyDown handler for accessibility. Enter and Space activate the button. The default action is prevented so
     * Space does not scroll the page, and repeated key events from a held key are ignored so a single press adds only
     * one meeting URL.
     *
     * @param {KeyboardEvent} e - The key event to handle.
     *
     * @returns {void}
     */
    _onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
        if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();

            if (!e.repeat) {
                this._onClick();
            }
        }
    }
}

export default translate(connect()(AddMeetingUrlButton));
