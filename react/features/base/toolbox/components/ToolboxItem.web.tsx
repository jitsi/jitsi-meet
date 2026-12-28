import React, { Fragment } from 'react';

import Icon from '../../icons/components/Icon';
import DisabledReasonTooltip from '../../tooltip/components/DisabledReasonTooltip';
import Tooltip from '../../tooltip/components/Tooltip';
import ContextMenuItem from '../../ui/components/web/ContextMenuItem';

import {
    default as AbstractToolboxItem,
    type IProps as AbstractToolboxItemProps
} from './AbstractToolboxItem';

interface IProps extends AbstractToolboxItemProps {

    /**
     * The button's background color.
     */
    backgroundColor?: string;

    /** Release focus for push-to-talk only after pointer activation. */
    blurOnPointerClickOnly?: boolean;

    /**
     * Whether or not the item is displayed in a context menu.
     */
    contextMenu?: boolean;

    /**
     * Whether the button open a menu or not.
     */
    isMenuButton?: boolean;

    /**
    * On key down handler.
    */
    onKeyDown: (e?: React.KeyboardEvent) => void;
}

/**
 * Web implementation of {@code AbstractToolboxItem}.
 */
export default class ToolboxItem extends AbstractToolboxItem<IProps> {
    private _pendingPointer?: { id: number; released: boolean; type: string; };

    /**
     * Initializes a new {@code ToolboxItem} instance.
     *
     * @inheritdoc
     */
    constructor(props: IProps) {
        super(props);

        this._onKeyPress = this._onKeyPress.bind(this);
    }

    /**
     * Discard interrupted pointer gestures when the button becomes unavailable.
     *
     * @returns {void}
     */
    override componentDidUpdate() {
        if (this.props.disabled || !this.props.visible || this.props.contextMenu) {
            this._pendingPointer = undefined;
        }
    }

    /**
     * A screen reader can send a click with detail 1 and no pointer events.
     * Only release focus for a matching press, release and click on this button.
     *
     * @returns {Object} Event handlers for the web media controls.
     */
    private _getClickHandlers(): React.HTMLAttributes<HTMLElement> {
        const { blurOnPointerClickOnly, disabled, onClick } = this.props;

        if (disabled) {
            return {};
        }
        if (!blurOnPointerClickOnly) {
            return { onClick };
        }

        const reset = () => {
            this._pendingPointer = undefined;
        };

        return {
            onBlur: reset,
            onClick: e => {
                const pointer = this._pendingPointer;
                const { nativeEvent } = e;

                reset();
                onClick(e);

                if (!pointer?.released) {
                    return;
                }

                // Older browsers deliver a MouseEvent even after a complete pointer gesture.
                const matchesPointer = 'pointerId' in nativeEvent
                    ? nativeEvent.pointerId === pointer.id
                        && 'pointerType' in nativeEvent && nativeEvent.pointerType === pointer.type
                    : !('pointerType' in nativeEvent) && nativeEvent.detail > 0 && nativeEvent.button === 0;

                if (matchesPointer) {
                    e.currentTarget.blur();
                }
            },
            onDragStart: reset,
            onKeyDownCapture: reset,
            onPointerCancel: reset,
            onPointerDown: e => {
                reset();
                if (e.isPrimary && e.button === 0 && e.pointerType && typeof e.pointerId === 'number') {
                    this._pendingPointer = { id: e.pointerId, released: false, type: e.pointerType };
                }
            },
            onPointerUp: e => {
                const pointer = this._pendingPointer;

                if (pointer && !pointer.released && pointer.id === e.pointerId
                        && pointer.type === e.pointerType && e.button === 0) {
                    pointer.released = true;
                } else {
                    reset();
                }
            }
        };
    }

    /**
     * Handles 'Enter' key on the button to trigger onClick for accessibility.
     *
     * @param {Object} event - The key event.
     * @private
     * @returns {void}
     */
    _onKeyPress(event?: React.KeyboardEvent) {
        if (event?.key === 'Enter') {
            event.preventDefault();
            this.props.onClick();
        }
    }

    /**
     * Handles rendering of the actual item. If the label is being shown, which
     * is controlled with the `showLabel` prop, the item is rendered for its
     * display in an overflow menu, otherwise it will only have an icon, which
     * can be displayed on any toolbar.
     *
     * @protected
     * @returns {ReactElement}
     */
    override _renderItem() {
        const {
            backgroundColor,
            contextMenu,
            disabled,
            disableTooltip,
            elementAfter,
            icon,
            isMenuButton,
            onClick,
            onKeyDown,
            showLabel,
            tooltipPosition,
            toggled
        } = this.props;
        const className = showLabel ? 'overflow-menu-item' : 'toolbox-button';
        const buttonAttribute = isMenuButton ? 'aria-expanded' : 'aria-pressed';
        const props = {
            [buttonAttribute]: toggled,
            'aria-description': this.disabledReason,
            'aria-disabled': disabled,
            'aria-label': this.accessibilityLabel,
            className: className + (disabled ? ' disabled' : ''),
            ...this._getClickHandlers(),
            onKeyDown: disabled ? undefined : onKeyDown,
            onKeyPress: disabled ? undefined : this._onKeyPress,
            tabIndex: 0,
            role: 'button'
        };

        const elementType = showLabel ? 'li' : 'div';
        const tooltip = this.disabledReason ?? this.tooltip;
        const useTooltip = !disableTooltip && tooltip && tooltip.length > 0;

        if (contextMenu) {
            // A menu item shows its label rather than a tooltip, unless it is disabled and says why.
            return (
                <DisabledReasonTooltip reason = { this.disabledReason }>
                    <ContextMenuItem
                        accessibilityLabel = { this.accessibilityLabel }
                        backgroundColor = { backgroundColor }
                        description = { this.disabledReason }
                        disabled = { disabled }
                        icon = { icon }
                        onClick = { onClick }
                        onKeyDown = { onKeyDown }
                        onKeyPress = { this._onKeyPress }
                        text = { this.label } />
                </DisabledReasonTooltip>
            );
        }
        let children = (
            <Fragment>
                { this._renderIcon() }
                { showLabel && <span>
                    { this.label }
                </span> }
                { elementAfter }
            </Fragment>
        );

        if (useTooltip) {
            children = (
                <Tooltip
                    content = { tooltip ?? '' }
                    position = { tooltipPosition }>
                    { children }
                </Tooltip>
            );
        }

        return React.createElement(elementType, props, children);
    }

    /**
     * Helper function to render the item's icon.
     *
     * @private
     * @returns {ReactElement}
     */
    _renderIcon() {
        const { backgroundColor, customClass, disabled, icon, showLabel, toggled } = this.props;
        const iconComponent = (<Icon
            size = { showLabel ? undefined : 24 }
            src = { icon } />);
        const elementType = showLabel ? 'span' : 'div';
        const className = `${showLabel ? 'overflow-menu-item-icon' : 'toolbox-icon'} ${
            toggled ? 'toggled' : ''} ${disabled ? 'disabled' : ''} ${customClass ?? ''}`;
        const style = backgroundColor && !showLabel ? { backgroundColor } : {};

        return React.createElement(elementType, {
            className,
            style
        }, iconComponent);
    }
}
