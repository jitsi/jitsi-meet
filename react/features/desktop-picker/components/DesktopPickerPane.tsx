import React, { Component, KeyboardEvent, createRef } from 'react';
import { WithTranslation } from 'react-i18next';
import { connect } from 'react-redux';

import { IReduxState } from '../../app/types';
import { isMacOS } from '../../base/environment/environment';
import { translate } from '../../base/i18n/functions';
import Checkbox from '../../base/ui/components/web/Checkbox';
import Spinner from '../../base/ui/components/web/Spinner';
import { isSystemAudioOfferedFor } from '../../screen-share/functions';

import DesktopSourcePreview from './DesktopSourcePreview';

/**
 * The type of the React {@code Component} props of {@link DesktopPickerPane}.
 */
interface IProps extends WithTranslation {

    /**
     * Whether the checkbox to share system audio is shown.
     */
    _systemAudioOffered: boolean;

    /**
     * Invoked with (id, type) when a source is selected by click or keyboard.
     */
    onClick: Function;

    /**
     * The handler to be invoked when a DesktopSourcePreview is double clicked.
     */
    onDoubleClick: Function;

    /**
     * The handler to be invoked if the users checks the audio screen sharing checkbox.
     */
    onShareAudioChecked: Function;

    /**
     * The id of the DesktopCapturerSource that is currently selected.
     */
    selectedSourceId: string;

    /**
     * An array of DesktopCapturerSources.
     */
    sources: Array<any>;

    /**
     * The source type of the DesktopCapturerSources to display.
     */
    type: string;
}

/**
 * React component for showing a grid of DesktopSourcePreviews.
 *
 * @augments Component
 */
class DesktopPickerPane extends Component<IProps> {
    /**
     * The listbox element. Its children are the options, in sources order.
     */
    _listRef = createRef<HTMLDivElement>();

    /**
     * Initializes a new DesktopPickerPane instance.
     *
     * @param {Object} props - The read-only properties with which the new
     * instance is to be initialized.
     */
    constructor(props: IProps) {
        super(props);

        this._onKeyDown = this._onKeyDown.bind(this);
        this._onShareAudioCheck = this._onShareAudioCheck.bind(this);
    }

    /**
     * Records whether the list has the focus before the sources are updated.
     *
     * @inheritdoc
     */
    override getSnapshotBeforeUpdate() {
        return Boolean(this._listRef.current?.contains(document.activeElement));
    }

    /**
     * If the focused source was removed (e.g. its window closed), moves the focus to the new selected source.
     *
     * @inheritdoc
     */
    override componentDidUpdate(_prevProps: IProps, _prevState: unknown, listHadFocus: boolean) {
        const list = this._listRef.current;

        if (listHadFocus && list && !list.contains(document.activeElement)) {
            list.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
        }
    }

    /**
     * Moves selection and focus together on arrow, Home and End keys; Space keeps the current option.
     * Enter bubbles to the dialog, which shares.
     *
     * @param {KeyboardEvent} e - The key event.
     * @returns {void}
     */
    _onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
        const { onClick, selectedSourceId, sources, type } = this.props;

        if (!sources?.length) {
            return;
        }

        const current = Math.max(0, sources.findIndex(source => source.id === selectedSourceId));
        let next;

        switch (e.key) {
        case 'ArrowRight':
        case 'ArrowDown':
            next = Math.min(current + 1, sources.length - 1);
            break;
        case 'ArrowLeft':
        case 'ArrowUp':
            next = Math.max(current - 1, 0);
            break;
        case 'Home':
            next = 0;
            break;
        case 'End':
            next = sources.length - 1;
            break;
        case ' ':
            next = current;
            break;
        default:
            return;
        }

        e.preventDefault();
        onClick(sources[next].id, type);
        (this._listRef.current?.children[next] as HTMLElement | undefined)?.focus();
    }

    /**
     * Function to be called when the Checkbox is used.
     *
     * @param {boolean} checked - Checkbox status (checked or not).
     * @returns {void}
     */
    _onShareAudioCheck({ target: { checked } }: { target: { checked: boolean; }; }) {
        this.props.onShareAudioChecked(checked);
    }

    /**
     * Implements React's {@link Component#render()}.
     *
     * @inheritdoc
     * @returns {ReactElement}
     */
    override render() {
        const {
            _systemAudioOffered,
            onClick,
            onDoubleClick,
            selectedSourceId,
            sources,
            type,
            t
        } = this.props;

        const classNames
            = `desktop-picker-pane default-scrollbar source-type-${type}`;
        const focusIndex = Math.max(0, sources?.findIndex(source => source.id === selectedSourceId) ?? 0);
        const previews
            = sources
                ? (
                    <div
                        aria-labelledby = { type }
                        onKeyDown = { this._onKeyDown }
                        ref = { this._listRef }
                        role = 'listbox'>
                        { sources.map((source, index) => (
                            <DesktopSourcePreview
                                key = { source.id }
                                onClick = { onClick }
                                onDoubleClick = { onDoubleClick }
                                selected = { source.id === selectedSourceId }
                                source = { source }
                                tabIndex = { index === focusIndex ? 0 : -1 }
                                type = { type } />)) }
                    </div>
                )
                : (
                    <div className = 'desktop-picker-pane-spinner'>
                        <Spinner />
                    </div>
                );

        let checkBox;

        if (_systemAudioOffered) {
            // On macOS the audio is the whole system's, whatever the source, so the label says so.
            checkBox = (<Checkbox
                label = { t(isMacOS() ? 'dialog.screenSharingSystemAudio' : 'dialog.screenSharingAudio') }
                name = 'share-system-audio'
                onChange = { this._onShareAudioCheck } />);
        }

        return (
            <div className = { classNames }>
                { previews }
                { checkBox }
            </div>
        );
    }
}

/**
 * Maps part of the Redux state to the props of this component.
 *
 * @param {IReduxState} state - The Redux state.
 * @param {Object} ownProps - The props passed to the component.
 * @private
 * @returns {Object}
 */
function _mapStateToProps(state: IReduxState, ownProps: { type: string; }) {
    return {
        _systemAudioOffered: isSystemAudioOfferedFor(state, ownProps.type)
    };
}

export default translate(connect(_mapStateToProps)(DesktopPickerPane));
