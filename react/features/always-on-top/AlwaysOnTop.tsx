import React, { Component } from 'react';

import AlwaysOnTopView from './AlwaysOnTopView';
import {
    TOOLBAR_TIMEOUT,
    blurToolbarControl,
    focusToolbarControl,
    getTabFocusDirection,
    getToolbarControlFromTarget
} from './toolbarFocus';

const { api } = window.alwaysOnTop;

/**
 * The type of the React {@code Component} state of {@link AlwaysOnTop}.
 */
interface IState {
    avatarURL: string;
    customAvatarBackgrounds: Array<string>;
    displayName: string;
    formattedDisplayName: string;
    isVideoDisplayed: boolean;
    userID: string;
    visible: boolean;
}

/**
 * Represents the always on top page.
 *
 * @class AlwaysOnTop
 * @augments Component
 */
export default class AlwaysOnTop extends Component<any, IState> {
    _hideToolbarTimeout?: number;
    _hovered: boolean;
    _lastFocusedControl: HTMLElement | null;
    _toolbarRef: React.RefObject<HTMLDivElement>;

    /**
     * Initializes a new {@code AlwaysOnTop} instance.
     *
     * @param {*} props - The read-only properties with which the new instance
     * is to be initialized.
     */
    constructor(props: any) {
        super(props);

        this.state = {
            avatarURL: '',
            customAvatarBackgrounds: [],
            displayName: '',
            formattedDisplayName: '',
            isVideoDisplayed: true,
            userID: '',
            visible: true
        };

        this._hovered = false;
        this._lastFocusedControl = null;
        this._toolbarRef = React.createRef();

        // Bind event handlers so they are only bound once per instance.
        this._avatarChangedListener = this._avatarChangedListener.bind(this);
        this._displayNameChangedListener
            = this._displayNameChangedListener.bind(this);
        this._videoChangedListener
            = this._videoChangedListener.bind(this);
        this._keyDown = this._keyDown.bind(this);
        this._mouseMove = this._mouseMove.bind(this);
        this._onMouseOut = this._onMouseOut.bind(this);
        this._onMouseOver = this._onMouseOver.bind(this);
        this._onToolbarBlur = this._onToolbarBlur.bind(this);
        this._onToolbarFocus = this._onToolbarFocus.bind(this);
    }

    /**
     * Handles avatar changed api events.
     *
     * @returns {void}
     */
    _avatarChangedListener({ avatarURL, id }: { avatarURL: string; id: string; }) {
        if (api._getOnStageParticipant() === id
                && avatarURL !== this.state.avatarURL) {
            this.setState({ avatarURL });
        }
    }

    /**
     * Handles display name changed api events.
     *
     * @returns {void}
     */
    _displayNameChangedListener({ displayname, formattedDisplayName, id }: { displayname: string;
        formattedDisplayName: string; id: string; }) {
        if (api._getOnStageParticipant() === id
                && (formattedDisplayName !== this.state.formattedDisplayName
                    || displayname !== this.state.displayName)) {
            // I think the API has a typo using lowercase n for the displayname
            this.setState({
                displayName: displayname,
                formattedDisplayName
            });
        }
    }

    /**
     * Hides the toolbar after a timeout.
     *
     * @returns {void}
     */
    _hideToolbarAfterTimeout() {
        window.clearTimeout(this._hideToolbarTimeout);
        this._hideToolbarTimeout = window.setTimeout(
            () => {
                if (this._hovered) {
                    this._hideToolbarAfterTimeout();
                } else {
                    this.setState({ visible: false });
                    blurToolbarControl(this._toolbarRef.current);
                }
            },
            TOOLBAR_TIMEOUT);
    }

    /**
     * Handles large video changed api events.
     *
     * @returns {void}
     */
    _videoChangedListener() {
        const userID = api._getOnStageParticipant();
        const avatarURL = api.getAvatarURL(userID);
        const displayName = api.getDisplayName(userID);
        const formattedDisplayName = api._getFormattedDisplayName(userID);
        const isVideoDisplayed = Boolean(api._getPrejoinVideo?.() || api._getLargeVideo());

        this.setState({
            avatarURL,
            displayName,
            formattedDisplayName,
            isVideoDisplayed,
            userID
        });
    }

    /**
     * Handles keydown events to reveal and focus the toolbar on Tab navigation.
     *
     * @param {KeyboardEvent} event - The keydown event.
     * @returns {void}
     */
    _keyDown(event: KeyboardEvent) {
        const tabDirection = getTabFocusDirection(event, this.state.visible);

        if (tabDirection) {
            event.preventDefault();
            this.setState({ visible: true });
            focusToolbarControl(this._toolbarRef.current, tabDirection, this._lastFocusedControl);
            this._hideToolbarAfterTimeout();
        } else if (this.state.visible) {
            this._hideToolbarAfterTimeout();
        }
    }

    /**
     * Handles mouse move events.
     *
     * @returns {void}
     */
    _mouseMove() {
        this.state.visible || this.setState({ visible: true });
        this._hideToolbarAfterTimeout();
    }

    /**
     * Toolbar mouse out handler.
     *
     * @returns {void}
     */
    _onMouseOut() {
        this._hovered = false;
    }

    /**
     * Toolbar mouse over handler.
     *
     * @returns {void}
     */
    _onMouseOver() {
        this._hovered = true;
    }

    /**
     * Toolbar blur handler.
     *
     * @param {React.FocusEvent<HTMLDivElement>} event - The blur event.
     * @returns {void}
     */
    _onToolbarBlur(event: React.FocusEvent<HTMLDivElement>) {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
            this._hideToolbarAfterTimeout();
        }
    }

    /**
     * Toolbar focus handler.
     *
     * @param {React.FocusEvent<HTMLDivElement>} event - The focus event.
     * @returns {void}
     */
    _onToolbarFocus(event: React.FocusEvent<HTMLDivElement>) {
        this._lastFocusedControl = getToolbarControlFromTarget(this._toolbarRef.current, event.target)
            ?? this._lastFocusedControl;
        this.state.visible || this.setState({ visible: true });
        this._hideToolbarAfterTimeout();
    }

    /**
     * Sets mouse move listener and initial toolbar timeout.
     *
     * @inheritdoc
     * @returns {void}
     */
    override componentDidMount() {
        api.on('avatarChanged', this._avatarChangedListener);
        api.on('displayNameChange', this._displayNameChangedListener);
        api.on('largeVideoChanged', this._videoChangedListener);
        api.on('prejoinVideoChanged', this._videoChangedListener);
        api.on('videoConferenceJoined', this._videoChangedListener);

        this._videoChangedListener();

        window.addEventListener('keydown', this._keyDown);
        window.addEventListener('mousemove', this._mouseMove);

        this._hideToolbarAfterTimeout();
        api.getCustomAvatarBackgrounds()
            .then((res: { avatarBackgrounds?: string[]; }) =>
                this.setState({
                    customAvatarBackgrounds: res.avatarBackgrounds || []
                }))
            .catch(console.error);
    }

    /**
     * Sets a timeout to hide the toolbar when the toolbar is shown.
     *
     * @inheritdoc
     * @returns {void}
     */
    override componentDidUpdate(_prevProps: any, prevState: IState) {
        if (!prevState.visible && this.state.visible) {
            this._hideToolbarAfterTimeout();
        }
    }

    /**
     * Removes all listeners.
     *
     * @inheritdoc
     * @returns {void}
     */
    override componentWillUnmount() {
        api.removeListener('avatarChanged', this._avatarChangedListener);
        api.removeListener(
            'displayNameChange',
            this._displayNameChangedListener);
        api.removeListener(
            'largeVideoChanged',
            this._videoChangedListener);
        api.removeListener(
            'prejoinVideoChanged',
            this._videoChangedListener);
        api.removeListener(
            'videoConferenceJoined',
            this._videoChangedListener);

        window.removeEventListener('keydown', this._keyDown);
        window.removeEventListener('mousemove', this._mouseMove);
        window.clearTimeout(this._hideToolbarTimeout);
    }

    /**
     * Implements React's {@link Component#render()}.
     *
     * @inheritdoc
     * @returns {ReactElement}
     */
    override render() {
        const {
            avatarURL,
            customAvatarBackgrounds,
            displayName,
            formattedDisplayName,
            isVideoDisplayed,
            visible
        } = this.state;

        return (
            <AlwaysOnTopView
                avatarURL = { avatarURL }
                customAvatarBackgrounds = { customAvatarBackgrounds }
                displayName = { displayName }
                formattedDisplayName = { formattedDisplayName }
                isVideoDisplayed = { isVideoDisplayed }
                onMouseOut = { this._onMouseOut }
                onMouseOver = { this._onMouseOver }
                onToolbarBlur = { this._onToolbarBlur }
                onToolbarFocus = { this._onToolbarFocus }
                toolbarRef = { this._toolbarRef }
                toolbarVisible = { visible } />
        );
    }
}
