import React, { useCallback, useEffect, useRef, useState } from 'react';

/**
 * The type of the React {@code Component} props of {@link Tabs}.
 */
interface IProps {

    /**
     * Accessibility label for the tabs container.
     *
     */
    accessibilityLabel: string;

    /**
     * Tabs information.
     */
    tabs: {
        content: any;
        id: string;
        label: string;
    }[];
}

/**
 * A React component that implements tabs.
 *
 * @returns {ReactElement} The component.
 */
const Tabs = ({ accessibilityLabel, tabs }: IProps) => {
    const [ current, setCurrent ] = useState(0);
    const tabListRef = useRef<HTMLDivElement>(null);
    const selectedTabRef = useRef<HTMLButtonElement>(null);

    const onClick = useCallback(index => (event: React.MouseEvent) => {
        event.preventDefault();
        setCurrent(index);
    }, []);

    const onKeyDown = useCallback(index => (event: React.KeyboardEvent) => {
        let newIndex = null;

        if (event.key === 'ArrowLeft') {
            event.preventDefault();
            newIndex = index === 0 ? tabs.length - 1 : index - 1;
        }

        if (event.key === 'ArrowRight') {
            event.preventDefault();
            newIndex = index === tabs.length - 1 ? 0 : index + 1;
        }

        if (newIndex !== null) {
            setCurrent(newIndex);
        }
    }, [ tabs ]);

    useEffect(() => {
        if (tabListRef.current?.contains(document.activeElement)) {
            selectedTabRef.current?.focus();
        }
    }, [ current, tabs ]);

    return (
        <div className = 'tab-container'>
            { tabs.length > 1
                ? (
                    <>
                        <div
                            aria-label = { accessibilityLabel }
                            className = 'tab-buttons'
                            ref = { tabListRef }
                            role = 'tablist'>
                            {tabs.map((tab, index) => (
                                <button
                                    aria-controls = { `${tab.id}-panel` }
                                    aria-selected = { current === index ? 'true' : 'false' }
                                    id = { `${tab.id}-tab` }
                                    key = { tab.id }
                                    onClick = { onClick(index) }
                                    onKeyDown = { onKeyDown(index) }
                                    ref = { current === index ? selectedTabRef : null }
                                    role = 'tab'
                                    tabIndex = { current === index ? undefined : -1 }>
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                        {tabs.map((tab, index) => (
                            <div
                                aria-labelledby = { `${tab.id}-tab` }
                                className = { current === index ? 'tab-content' : 'hide' }
                                id = { `${tab.id}-panel` }
                                key = { tab.id }
                                role = 'tabpanel'
                                tabIndex = { 0 }>
                                {tab.content}
                            </div>
                        ))}
                    </>
                )
                : (
                    <>
                        <h2 className = 'sr-only'>{accessibilityLabel}</h2>
                        <div className = 'tab-content'>{tabs[0].content}</div>
                    </>
                )
            }
        </div>
    );
};

export default Tabs;
