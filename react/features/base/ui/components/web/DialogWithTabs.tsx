import React, { ComponentType, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { makeStyles } from 'tss-react/mui';

import { IReduxState } from '../../../../app/types';
import { hideDialog } from '../../../dialog/actions';
import { IconArrowBack, IconCloseLarge } from '../../../icons/svg';

import BaseDialog, { IProps as IBaseProps } from './BaseDialog';
import Button from './Button';
import ClickableIcon from './ClickableIcon';
import ContextMenuItem from './ContextMenuItem';

const MOBILE_BREAKPOINT = 607;

/**
 * The id of the dialog title, which also names the desktop tab list.
 */
const TITLE_ID = 'dialog-with-tabs-title';

const useStyles = makeStyles()(theme => {
    return {
        dialog: {
            flexDirection: 'row',
            height: '560px',

            '@media (min-width: 608px) and (max-width: 712px)': {
                width: '560px'
            },

            [`@media (max-width: ${MOBILE_BREAKPOINT}px)`]: {
                width: '100%',
                position: 'absolute',
                top: 0,
                left: 0,
                bottom: 0
            },

            '@media (max-width: 448px)': {
                height: '100%'
            }
        },

        sidebar: {
            display: 'flex',
            flexDirection: 'column',
            minWidth: '211px',
            maxWidth: '100%',
            borderRight: `1px solid ${theme.palette.dialogBorder}`,

            [`@media (max-width: ${MOBILE_BREAKPOINT}px)`]: {
                width: '100%',
                borderRight: 'none'
            }
        },

        tabList: {
            display: 'flex',
            flexDirection: 'column'
        },

        menuItemMobile: {
            paddingLeft: '24px'
        },

        titleContainer: {
            margin: 0,
            padding: '24px',
            paddingRight: 0,
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',

            [`@media (max-width: ${MOBILE_BREAKPOINT}px)`]: {
                padding: '16px 24px'
            }
        },

        title: {
            ...theme.typography.heading5,
            color: `${theme.palette.dialogText} !important`,
            margin: 0,
            padding: 0
        },

        contentContainer: {
            position: 'relative',
            display: 'flex',
            padding: '24px',
            flexDirection: 'column',
            overflow: 'hidden',
            width: '100%',

            [`@media (max-width: ${MOBILE_BREAKPOINT}px)`]: {
                padding: '0'
            }
        },

        buttonContainer: {
            width: '100%',
            boxSizing: 'border-box',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            flexGrow: 0,

            [`@media (max-width: ${MOBILE_BREAKPOINT}px)`]: {
                justifyContent: 'space-between',
                padding: '16px 24px'
            }
        },

        backContainer: {
            display: 'flex',
            flexDirection: 'row-reverse',
            alignItems: 'center',

            '& > button': {
                marginRight: '24px'
            }
        },

        content: {
            flexGrow: 1,
            overflowY: 'auto',
            width: '100%',
            boxSizing: 'border-box',

            [`@media (max-width: ${MOBILE_BREAKPOINT}px)`]: {
                padding: '0 24px'
            }
        },

        header: {
            order: -1,
            paddingBottom: theme.spacing(4)
        },

        footer: {
            justifyContent: 'flex-end',
            paddingTop: theme.spacing(4),

            '& button:last-child': {
                marginLeft: '16px'
            }
        }
    };
});

interface IObject {
    [key: string]: unknown;
}

export interface IDialogTab<P> {
    cancel?: Function;
    className?: string;
    component: ComponentType<any>;
    icon: Function;
    labelKey: string;
    name: string;
    props?: IObject;
    propsUpdateFunction?: (tabState: IObject, newProps: P, tabStates?: (IObject | undefined)[]) => P;
    submit?: Function;
}

interface IProps extends IBaseProps {
    defaultTab?: string;
    tabs: IDialogTab<any>[];
}

const getTabButtonId = (tabName?: string) => `dialogtab-button-${tabName}`;

const DialogWithTabs = ({
    className,
    defaultTab,
    titleKey,
    tabs
}: IProps) => {
    const { classes, cx } = useStyles();
    const dispatch = useDispatch();
    const { t } = useTranslation();
    const [ chosenTab, setSelectedTab ] = useState<string | undefined>(defaultTab ?? tabs[0].name);
    const [ userSelected, setUserSelected ] = useState(false);
    // Keyed by tab name: the tab list can change while the dialog is open (for example the moderator tab appears
    // when the local participant is granted moderator), so a tab's position is not a stable key for its state.
    // Only the values the user changed are kept, the others follow the props: they can change while the dialog is
    // open (for example another moderator mutes the reaction sounds) and submitting an old value would revert that.
    const [ tabChanges, setTabChanges ] = useState<Record<string, IObject>>({});
    // The dialog is a modal over the whole viewport and its styles switch on a viewport media query, so the
    // layout decision must follow the viewport too. The video space shrinks when a side panel is open, which
    // would put the dialog in mobile mode under the desktop styles.
    const clientWidth = useSelector((state: IReduxState) => state['features/base/responsive-ui'].clientWidth);
    const [ isMobile, setIsMobile ] = useState(false);

    // The chosen tab can be removed while the dialog is open (for example the moderator tab when the moderator
    // rights are revoked): show the default selection then instead of an empty panel.
    const isChosenTabShown = !chosenTab || tabs.some(tab => tab.name === chosenTab);
    const selectedTab = isChosenTabShown ? chosenTab : isMobile ? undefined : tabs[0]?.name;

    useEffect(() => {
        if (!isChosenTabShown) {
            setSelectedTab(selectedTab);
        }
    }, [ isChosenTabShown, selectedTab ]);

    useEffect(() => {
        if (clientWidth <= MOBILE_BREAKPOINT) {
            !isMobile && setIsMobile(true);
        } else {
            isMobile && setIsMobile(false);
        }
    }, [ clientWidth, isMobile ]);

    useEffect(() => {
        if (isMobile) {
            setSelectedTab(defaultTab);
        } else {
            setSelectedTab(defaultTab ?? tabs[0].name);
        }
    }, [ isMobile ]);

    const onUserSelection = useCallback((tabName?: string) => {
        setUserSelected(true);
        setSelectedTab(tabName);
    }, []);

    const back = useCallback(() => {
        onUserSelection(undefined);
    }, []);


    // the userSelected state is used to prevent setting focus when the user
    // didn't actually interact (for the first rendering for example)
    useEffect(() => {
        if (userSelected) {
            document.querySelector<HTMLElement>(isMobile
                ? `.${classes.title}`
                : `#${getTabButtonId(selectedTab)}`
            )?.focus();
            setUserSelected(false);
        }
    }, [ isMobile, userSelected, selectedTab ]);

    // Keep the cancel handlers of the tabs from when the dialog opened: some tabs apply their changes to redux
    // right away (the virtual background preview), and only the cancel created before that knows what to restore.
    const onClose = useCallback((isCancel = true) => {
        if (isCancel) {
            tabs.forEach(({ cancel }) => {
                cancel && dispatch(cancel());
            });
        }
        dispatch(hideDialog());
    }, []);

    const onClick = useCallback((tabName: string) => () => {
        onUserSelection(tabName);
    }, []);

    const onTabKeyDown = useCallback((index: number) => (event: React.KeyboardEvent<HTMLDivElement>) => {
        // Leave modified arrows (Cmd/Ctrl/Alt + arrow) to the browser and the OS.
        if (event.altKey || event.ctrlKey || event.metaKey) {
            return;
        }

        let newTab: IDialogTab<any> | null = null;

        if (event.key === 'ArrowUp') {
            newTab = index === 0 ? tabs[tabs.length - 1] : tabs[index - 1];
        }

        if (event.key === 'ArrowDown') {
            newTab = index === tabs.length - 1 ? tabs[0] : tabs[index + 1];
        }

        if (newTab !== null) {
            // The key is handled here, so stop the browser from also using it to scroll a scrollable
            // ancestor.
            event.preventDefault();
            onUserSelection(newTab.name);
        }
    }, [ tabs ]);

    const onMobileKeyDown = useCallback((tabName: string) => (event: React.KeyboardEvent<HTMLDivElement>) => {
        if (event.key === ' ' || event.key === 'Enter') {
            // ContextMenuItem skips its own Space/Enter handling when onKeyDown is set, so consume the key
            // here the same way, otherwise Space is left free to scroll.
            event.preventDefault();
            onUserSelection(tabName);
        }
    }, [ classes.contentContainer ]);

    /**
     * Returns the state of a tab: its current props with the changes of the user on top.
     *
     * @param {IDialogTab} tab - The tab.
     * @returns {IObject|undefined}
     */
    const getTabState = (tab: IDialogTab<any>): IObject | undefined =>
        tabChanges[tab.name] ? { ...tab.props, ...tabChanges[tab.name] } : tab.props;

    const getTabProps = (tabId: number) => {
        const tabConfiguration = tabs[tabId];
        const currentTabState = getTabState(tabConfiguration);

        if (tabConfiguration.propsUpdateFunction) {
            return tabConfiguration.propsUpdateFunction(
                currentTabState ?? {},
                tabConfiguration.props ?? {},
                tabs.map(getTabState));
        }

        return { ...currentTabState };
    };

    const onTabStateChange = useCallback((tabId: number, state: IObject) => {
        const tab = tabs[tabId];

        if (!tab) {
            return;
        }

        // The tabs pass all of their props back, so pick the values which are different from the shown ones.
        const shownState = getTabState(tab) ?? {};
        const changes = Object.fromEntries(
            Object.entries(state).filter(([ key, value ]) => key in shownState && value !== shownState[key]));

        setTabChanges(prevTabChanges => {
            return {
                ...prevTabChanges,
                [tab.name]: {
                    ...prevTabChanges[tab.name],
                    ...changes
                }
            };
        });
    }, [ tabChanges, tabs ]);

    const onSubmit = useCallback(() => {
        tabs.forEach(tab => {
            tab.submit?.(getTabState(tab));
        });
        onClose(false);
    }, [ onClose, tabChanges, tabs ]);

    const selectedTabIndex = useMemo(() => {
        if (selectedTab) {
            const index = tabs.findIndex(tab => tab.name === selectedTab);

            return index === -1 ? null : index;
        }

        return null;
    }, [ selectedTab, tabs ]);

    const selectedTabComponent = useMemo(() => {
        if (selectedTabIndex !== null) {
            const TabComponent = tabs[selectedTabIndex].component;

            return (
                <div
                    className = { tabs[selectedTabIndex].className }
                    key = { tabs[selectedTabIndex].name }>
                    <TabComponent
                        onTabStateChange = { onTabStateChange }
                        tabId = { selectedTabIndex }
                        { ...getTabProps(selectedTabIndex) } />
                </div>
            );
        }

        return null;
    }, [ selectedTabIndex, tabChanges, tabs ]);

    const closeIcon = useMemo(() => (
        <ClickableIcon
            accessibilityLabel = { t('dialog.accessibilityLabel.close') }
            icon = { IconCloseLarge }
            id = 'modal-header-close-button'
            onClick = { onClose } />
    ), [ onClose ]);

    return (
        <BaseDialog
            className = { cx(classes.dialog, className) }
            onClose = { onClose }
            size = 'large'
            titleKey = { titleKey }>
            {(!isMobile || !selectedTab) && (
                <div className = { classes.sidebar }>
                    <div className = { classes.titleContainer }>
                        <h1
                            className = { classes.title }
                            id = { TITLE_ID }
                            tabIndex = { -1 }>
                            {t(titleKey ?? '')}
                        </h1>
                        {isMobile && closeIcon}
                    </div>
                    {/* A tab list may only contain tabs, so the title and the mobile Close button stay outside
                    of it. On mobile the items are plain buttons that open the sections, so the element has no
                    role and no tab list attributes. The list itself takes no focus: only the selected tab is
                    in the tab order and the arrow keys move between the tabs. */}
                    <div
                        aria-labelledby = { isMobile || !titleKey ? undefined : TITLE_ID }
                        aria-orientation = { isMobile ? undefined : 'vertical' }
                        className = { classes.tabList }
                        role = { isMobile ? undefined : 'tablist' }>
                        {tabs.map((tab, index) => {
                            const label = t(tab.labelKey);

                            /**
                             * When not on mobile, the items behave as tabs,
                             * that's why we set `controls`, `role` and `selected` attributes
                             * only when not on mobile, they are useful only for the tab behavior.
                             */
                            return (
                                <ContextMenuItem
                                    accessibilityLabel = { label }
                                    className = { cx(isMobile && classes.menuItemMobile) }
                                    controls = { isMobile ? undefined : `dialogtab-content-${tab.name}` }
                                    icon = { tab.icon }
                                    id = { getTabButtonId(tab.name) }
                                    key = { tab.name }
                                    onClick = { onClick(tab.name) }
                                    onKeyDown = { isMobile ? onMobileKeyDown(tab.name) : onTabKeyDown(index) }
                                    role = { isMobile ? undefined : 'tab' }
                                    selected = { tab.name === selectedTab }
                                    text = { label } />
                            );
                        })}
                    </div>
                </div>
            )}
            {(!isMobile || selectedTab) && (
                <div
                    className = { classes.contentContainer }
                    tabIndex = { isMobile ? -1 : undefined }>
                    {/* DOM order matters for keyboard users: on mobile the heading, Back and Close come first,
                    so a tab's content is announced with its title before the content itself. */}
                    {isMobile && (
                        <div className = { cx(classes.buttonContainer, classes.header) }>
                            <span className = { classes.backContainer }>
                                <h1
                                    className = { classes.title }
                                    tabIndex = { -1 }>
                                    {(selectedTabIndex !== null) && t(tabs[selectedTabIndex].labelKey)}
                                </h1>
                                <ClickableIcon
                                    accessibilityLabel = { t('dialog.Back') }
                                    icon = { IconArrowBack }
                                    id = 'modal-header-back-button'
                                    onClick = { back } />
                            </span>
                            {closeIcon}
                        </div>
                    )}
                    {tabs.map(tab => (
                        <div
                            aria-labelledby = { isMobile ? undefined : getTabButtonId(tab.name) }
                            className = { cx(classes.content, tab.name !== selectedTab && 'hide') }
                            id = { `dialogtab-content-${tab.name}` }
                            key = { tab.name }
                            role = { isMobile ? undefined : 'tabpanel' }>
                            { tab.name === selectedTab && selectedTabComponent }
                        </div>
                    ))}
                    <div
                        className = { cx(classes.buttonContainer, classes.footer) }>
                        <Button
                            accessibilityLabel = { t('dialog.accessibilityLabel.Cancel') }
                            id = 'modal-dialog-cancel-button'
                            labelKey = { 'dialog.Cancel' }
                            onClick = { onClose }
                            type = 'tertiary' />
                        <Button
                            accessibilityLabel = { t('dialog.accessibilityLabel.Ok') }
                            id = 'modal-dialog-ok-button'
                            labelKey = { 'dialog.Ok' }
                            onClick = { onSubmit } />
                    </div>
                    {/* The desktop Close button is rendered last, after Cancel and OK, so keyboard users reach it at
                    the end of the dialog instead of between the tab content and the footer. CSS moves it to the
                    top-right (classes.header has order: -1). Keeping it after the tab panels also means Tab from a
                    selected tab still leads straight into that tab's content. */}
                    {!isMobile && (
                        <div className = { cx(classes.buttonContainer, classes.header) }>
                            {closeIcon}
                        </div>
                    )}
                </div>
            )}
        </BaseDialog>
    );
};

export default DialogWithTabs;
