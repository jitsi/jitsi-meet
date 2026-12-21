import { Theme } from '@mui/material';
import React from 'react';
import { connect } from 'react-redux';
import { withStyles } from 'tss-react/mui';

import { openDialog } from '../../../../base/dialog/actions';
import { translate } from '../../../../base/i18n/functions';
import { IconHighlight } from '../../../../base/icons/svg';
import { MEET_FEATURES } from '../../../../base/jwt/constants';
import Label from '../../../../base/label/components/web/Label';
import Tooltip from '../../../../base/tooltip/components/Tooltip';
import BaseTheme from '../../../../base/ui/components/BaseTheme.web';
import { maybeShowPremiumFeatureDialog } from '../../../../jaas/actions';
import { setToolboxPinned } from '../../../../toolbox/actions.web';
import RecordingTranscriptionDialog from '../../Recording/web/RecordingTranscriptionDialog';
import AbstractHighlightButton, {
    IProps as AbstractProps,
    _abstractMapStateToProps
} from '../AbstractHighlightButton';

interface IProps extends AbstractProps {
    _disabled: boolean;

    /**
     * The message to show within the label's tooltip.
     */
    _tooltipKey: string;

    /**
     * Flag controlling visibility of the component.
     */
    _visible: boolean;

    /**
     * An object containing the CSS classes.
     */
    classes?: Partial<Record<keyof ReturnType<typeof styles>, string>>;
}

/**
 * The type of the React {@code Component} state of {@link HighlightButton}.
 */
interface IState {

    /**
     * Whether the notification which prompts for starting recording is open is not.
     */
    isNotificationOpen: boolean;
}

/**
 * Creates the styles for the component.
 *
 * @param {Object} theme - The current UI theme.
 *
 * @returns {Object}
 */
const styles = (theme: Theme) => {
    return {
        container: {
            position: 'relative' as const
        },
        disabled: {
            background: theme.palette.recordingHighlightButtonDisabled
        },
        regular: {
            background: theme.palette.recordingHighlightButton
        },
        highlightNotification: {
            backgroundColor: theme.palette.recordingHighlightButton,
            borderRadius: '6px',
            boxShadow: '0px 6px 20px rgba(0, 0, 0, 0.25)',
            boxSizing: 'border-box' as const,
            color: theme.palette.recordingNotificationText,
            fontSize: '0.875rem',
            fontWeight: 400,
            left: '4px',
            padding: '16px',
            position: 'absolute' as const,
            top: '32px',
            width: 320
        },
        highlightNotificationButton: {
            background: 'none',
            border: 0,
            color: theme.palette.recordingNotificationAction,
            cursor: 'pointer',
            display: 'block',
            font: 'inherit',
            fontWeight: 600,
            marginTop: '8px',
            padding: 0
        }
    };
};

/**
 * React {@code Component} responsible for displaying an action that
 * allows users to highlight a meeting moment.
 */
export class HighlightButton extends AbstractHighlightButton<IProps, IState> {
    /**
     * The Start button of the notice. It gets the focus so that screen readers announce the notice.
     */
    _startButtonRef = React.createRef<HTMLButtonElement>();

    /**
     * The container, used to close the notice when the focus leaves it.
     */
    _containerRef = React.createRef<HTMLDivElement>();

    /**
     * The element that had the focus when the notice opened; Escape returns the focus to it.
     */
    _returnFocusElement: HTMLElement | null = null;

    /**
     * Initializes a new HighlightButton instance.
     *
     * @param {Object} props - The read-only properties with which the new
     * instance is to be initialized.
     */
    constructor(props: IProps) {
        super(props);

        this.state = {
            isNotificationOpen: false
        };

        this._onContainerBlur = this._onContainerBlur.bind(this);
        this._onNotificationKeyDown = this._onNotificationKeyDown.bind(this);
        this._onOpenDialog = this._onOpenDialog.bind(this);
        this._onWindowClickListener = this._onWindowClickListener.bind(this);
    }

    /**
     * Implements React's {@link Component#componentDidMount()}.
     *
     * @inheritdoc
     */
    override componentDidMount() {
        window.addEventListener('click', this._onWindowClickListener);
    }

    /**
     * Moves the focus to the Start button when the notice opens, and keeps the top bar visible while it is open.
     * Closes the notice when the label hides or highlighting becomes available.
     *
     * @inheritdoc
     */
    override componentDidUpdate(_prevProps: IProps, prevState: IState) {
        const { _disabled, _visible } = this.props;
        const { isNotificationOpen } = this.state;

        if (isNotificationOpen && (!_visible || !_disabled)) {
            // The Start button unmounts; keep the focus off <body> when it was in the notice.
            this._closeNotification(Boolean(this._containerRef.current?.contains(document.activeElement)));

            return;
        }

        if (isNotificationOpen === prevState.isNotificationOpen) {
            return;
        }

        this.props.dispatch(setToolboxPinned(isNotificationOpen));

        if (isNotificationOpen) {
            this._returnFocusElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            this._startButtonRef.current?.focus();
        } else {
            this._returnFocusElement = null;
        }
    }

    /**
     * Implements React's {@link Component#componentWillUnmount()}.
     *
     * @inheritdoc
     */
    override componentWillUnmount() {
        window.removeEventListener('click', this._onWindowClickListener);

        if (this.state.isNotificationOpen) {
            this.props.dispatch(setToolboxPinned(false));
        }
    }

    /**
     * Closes the notice when the focus moves outside the container, e.g. on Tab.
     * A null relatedTarget (window switch, click on a non-focusable area) is left to the window click listener.
     *
     * @param {FocusEvent} e - The blur event.
     * @returns {void}
     */
    _onContainerBlur(e: React.FocusEvent) {
        const next = e.relatedTarget;

        if (this.state.isNotificationOpen && next instanceof Node && !this._containerRef.current?.contains(next)) {
            this.setState({ isNotificationOpen: false });
        }
    }

    /**
     * Closes the notice on Escape and returns the focus to the highlight label.
     *
     * @param {KeyboardEvent} e - The key event.
     * @returns {void}
     */
    _onNotificationKeyDown(e: React.KeyboardEvent) {
        if (e.key !== 'Escape') {
            return;
        }

        e.stopPropagation();
        this._closeNotification(true);
    }

    /**
     * Closes the notice.
     *
     * @param {boolean} restoreFocus - Whether to return the focus to the element that had it when the notice opened.
     * @returns {void}
     */
    _closeNotification(restoreFocus: boolean) {
        const returnFocusElement = this._returnFocusElement;

        this.setState({ isNotificationOpen: false });
        restoreFocus && returnFocusElement?.isConnected && returnFocusElement.focus();
    }

    /**
    * Handles clicking / pressing the start recording button.
    *
    * @returns {void}
    */
    _onOpenDialog() {
        const { dispatch } = this.props;
        const dialogShown = dispatch(maybeShowPremiumFeatureDialog(MEET_FEATURES.RECORDING));

        if (!dialogShown) {
            dispatch(openDialog('RecordingTranscriptionDialog', RecordingTranscriptionDialog));
        }
    }

    /**
    * Handles clicking / pressing the highlight button.
    *
    * @override
    * @param {Event} e - The click event.
    * @returns {void}
    */
    override _onClick(e?: React.MouseEvent) {
        e?.stopPropagation();

        const { _disabled } = this.props;

        if (_disabled) {
            this.setState({
                isNotificationOpen: true
            });
        } else {
            super._onClick();
        }
    }

    /**
     * Window click event listener.
     *
     * @returns {void}
     */
    _onWindowClickListener() {
        this.state.isNotificationOpen && this.setState({
            isNotificationOpen: false
        });
    }

    /**
     * Implements React's {@link Component#render()}.
     *
     * @inheritdoc
     * @returns {ReactElement}
     */
    override render() {
        const {
            _disabled,
            _visible,
            t
        } = this.props;
        const classes = withStyles.getClasses(this.props);

        if (!_visible) {
            return null;
        }

        const className = _disabled ? classes.disabled : classes.regular;
        const tooltipKey = _disabled ? 'recording.highlightMomentDisabled' : 'recording.highlightMoment';

        return (
            <div
                className = { classes.container }
                onBlur = { this._onContainerBlur }
                ref = { this._containerRef }>
                <Tooltip
                    content = { t(tooltipKey) }
                    position = { 'bottom' }>
                    <Label
                        accessibilityText = { t(tooltipKey) }
                        className = { className }
                        icon = { IconHighlight }
                        iconColor = { _disabled ? BaseTheme.palette.recordingHighlightButtonIconDisabled : BaseTheme.palette.recordingHighlightButtonIcon }
                        id = 'highlightMeetingLabel'
                        onClick = { this._onClick } />
                </Tooltip>
                {this.state.isNotificationOpen && (
                    <div
                        className = { classes.highlightNotification }
                        onKeyDown = { this._onNotificationKeyDown }>
                        {t('recording.highlightMomentDisabled')}
                        <button
                            className = { classes.highlightNotificationButton }
                            onClick = { this._onOpenDialog }
                            ref = { this._startButtonRef }
                            type = 'button'>
                            {t('localRecording.start')}
                        </button>
                    </div>
                )}
            </div>
        );
    }
}

export default withStyles(translate(connect(_abstractMapStateToProps)(HighlightButton)), styles);
