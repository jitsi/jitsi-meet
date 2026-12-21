import React, { useCallback } from 'react';

/**
 * The type of the React {@code Component} props of
 * {@link DesktopSourcePreview}.
 */
interface IProps {

    /**
     * The callback to invoke when the component is clicked. The id of the
     * clicked on DesktopCapturerSource will be passed in.
     */
    onClick: Function;

    /**
     * The callback to invoke when the component is double clicked. The id of
     * the DesktopCapturerSource will be passed in.
     */
    onDoubleClick: Function;

    /**
     * Whether this source is selected. Sets the 'is-selected' class and aria-selected.
     */
    selected: boolean;

    /**
     * The DesktopCapturerSource to display.
     */
    source: any;

    /**
     * Roving tabindex: 0 on the selected option (the first when none is selected), -1 on the rest.
     */
    tabIndex: number;

    /**
     * The source type of the DesktopCapturerSources to display.
     */
    type: string;
}

/**
 * React component for displaying a preview of a DesktopCapturerSource.
 *
 * @param {IProps} props - The component's props.
 * @returns {ReactElement}
 */
const DesktopSourcePreview = ({
    onClick,
    onDoubleClick,
    selected,
    source,
    tabIndex,
    type
}: IProps) => {
    const _onClick = useCallback(() => {
        onClick(source.id, type);
    }, [ onClick, source.id, type ]);

    const _onDoubleClick = useCallback(() => {
        onDoubleClick(source.id, type);
    }, [ onDoubleClick, source.id, type ]);

    const selectedClass = selected ? 'is-selected' : '';
    const displayClasses = `desktop-picker-source ${selectedClass}`;

    // default data URL for thumbnail image
    let srcImage = source.thumbnail.dataUrl;

    // legacy thumbnail image
    if (typeof source.thumbnail.toDataURL === 'function') {
        srcImage = source.thumbnail.toDataURL();
    }

    return (
        <div
            aria-label = { source.name }
            aria-selected = { selected }
            className = { displayClasses }
            onClick = { _onClick }
            onDoubleClick = { _onDoubleClick }
            role = 'option'
            tabIndex = { tabIndex }>
            <div className = 'desktop-source-preview-image-container'>
                <img
                    alt = ''
                    className = 'desktop-source-preview-thumbnail'
                    src = { srcImage } />
            </div>
            <div className = 'desktop-source-preview-label'>
                { source.name }
            </div>
        </div>
    );
};

export default DesktopSourcePreview;
