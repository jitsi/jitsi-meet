// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import DialogWithTabs, { IDialogTab } from './DialogWithTabs';

vi.mock('react-focus-on', () => {
    return {
        FocusOn: ({ children }: { children: React.ReactNode; }) => children
    };
});
vi.mock('../../../../popover/functions.web', () => {
    return {
        getPopoverTrigger: () => undefined
    };
});
vi.mock('../../../../toolbox/functions.web', () => {
    return {
        showOverflowDrawer: () => false
    };
});
vi.mock('../../../dialog/actions', () => {
    return {
        hideDialog: () => ({ type: 'HIDE_DIALOG_TEST' })
    };
});
vi.mock('../../../icons/svg', async (importOriginal: () => Promise<object>) => {
    return {
        ...await importOriginal(),
        IconArrowBack: () => null,
        IconCloseLarge: () => null
    };
});

interface ITabProps {
    onTabStateChange: (tabId: number, state: object) => void;
    tabId: number;
    value: string;
}

/**
 * A tab that shows its value and can change it.
 *
 * @param {ITabProps} props - The props of the tab.
 * @returns {JSX.Element}
 */
function TestTab(props: ITabProps) {
    const { onTabStateChange, tabId, value } = props;

    return (
        <button
            className = 'test-tab'

            // eslint-disable-next-line react/jsx-no-bind
            onClick = { () => onTabStateChange(tabId, { ...props, value: `${value} edited` }) }
            type = 'button'>
            { value }
        </button>
    );
}

/**
 * Creates a tab whose state is { value: name }.
 *
 * @param {string} name - The tab name.
 * @returns {IDialogTab}
 */
function createTab(name: string): IDialogTab<any> {
    return {
        cancel: vi.fn(() => ({ type: `CANCEL_${name}` })),
        component: TestTab,
        icon: () => null,
        labelKey: name,
        name,
        props: { value: name },
        submit: vi.fn()
    };
}

describe('DialogWithTabs', () => {
    let actions: AnyAction[];
    let container: HTMLDivElement;
    let root: Root;
    let store: ReturnType<typeof createStore>;

    /**
     * Renders the dialog with the given tabs.
     *
     * @param {Array<IDialogTab>} tabs - The tabs.
     * @param {string} defaultTab - The tab selected when the dialog opens.
     * @returns {void}
     */
    function render(tabs: IDialogTab<any>[], defaultTab = 'profile') {
        flushSync(() => {
            root.render(
                <Provider store = { store }>
                    <DialogWithTabs
                        defaultTab = { defaultTab }
                        tabs = { tabs }
                        titleKey = 'settings.title' />
                </Provider>
            );
        });
    }

    /**
     * Clicks an element.
     *
     * @param {string} selector - The element selector.
     * @returns {void}
     */
    function click(selector: string) {
        flushSync(() => {
            (container.querySelector(selector) as HTMLElement).click();
        });
    }

    const shownTab = () => container.querySelector('.test-tab')?.textContent;

    beforeEach(() => {
        actions = [];
        store = createStore((state = {
            'features/base/config': {},
            'features/base/dialog': {},
            'features/base/responsive-ui': { clientWidth: 1400 },
            'features/toolbox': {}
        }, action: AnyAction) => {
            actions.push(action);

            return state;
        });
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        flushSync(() => root.unmount());
        container.remove();
    });

    it('submits each tab\'s own state when a tab is added while the dialog is open', () => {
        const audio = createTab('audio');
        const moderator = createTab('moderator');
        const profile = createTab('profile');

        render([ audio, profile ]);
        click('.test-tab');
        expect(shownTab()).toBe('profile edited');

        render([ audio, moderator, profile ]);
        expect(shownTab()).toBe('profile edited');
        expect(container.querySelector('[aria-selected="true"]')?.id).toBe('dialogtab-button-profile');

        click('#modal-dialog-ok-button');

        expect(audio.submit).toHaveBeenCalledWith({ value: 'audio' });
        expect(moderator.submit).toHaveBeenCalledWith({ value: 'moderator' });
        expect(profile.submit).toHaveBeenCalledWith({ value: 'profile edited' });
        expect(actions.some(action => action.type === 'HIDE_DIALOG_TEST')).toBe(true);
    });

    it('submits each tab\'s own state when a tab is removed while the dialog is open', () => {
        const audio = createTab('audio');
        const moderator = createTab('moderator');
        const profile = createTab('profile');

        render([ audio, moderator, profile ]);
        render([ audio, profile ]);
        expect(shownTab()).toBe('profile');

        click('#modal-dialog-ok-button');

        expect(audio.submit).toHaveBeenCalledWith({ value: 'audio' });
        expect(profile.submit).toHaveBeenCalledWith({ value: 'profile' });
        expect(moderator.submit).not.toHaveBeenCalled();
    });

    it('submits the current values of a tab which the user did not change', () => {
        const moderator = createTab('moderator');

        render([ moderator, createTab('profile') ]);

        // For example another moderator changes a setting while the dialog is open.
        const updated = { ...moderator, props: { value: 'changed remotely' } };

        render([ updated, createTab('profile') ]);
        click('.test-tab');
        click('#modal-dialog-ok-button');

        expect(moderator.submit).toHaveBeenCalledWith({ value: 'changed remotely' });
    });

    it('keeps only the values which the user changed when the props of the tab change', () => {
        const moderator = createTab('moderator');

        moderator.props = { other: false, value: 'moderator' };
        render([ moderator ], 'moderator');
        click('.test-tab');

        render([ { ...moderator, props: { other: true, value: 'changed remotely' } } ], 'moderator');
        expect(shownTab()).toBe('moderator edited');

        click('#modal-dialog-ok-button');

        expect(moderator.submit).toHaveBeenCalledWith({ other: true, value: 'moderator edited' });
    });

    it('keeps a value which the user changed and then changed back', () => {
        const moderator = createTab('moderator');

        moderator.component = ({ onTabStateChange, tabId, value }: ITabProps) => (
            <button
                className = 'test-tab'

                // eslint-disable-next-line react/jsx-no-bind
                onClick = { () => onTabStateChange(tabId, { value: value === 'on' ? 'off' : 'on' }) }
                type = 'button'>
                { value }
            </button>
        );
        moderator.props = { value: 'on' };
        render([ moderator ], 'moderator');
        click('.test-tab');
        click('.test-tab');

        render([ { ...moderator, props: { value: 'off' } } ], 'moderator');
        click('#modal-dialog-ok-button');

        expect(moderator.submit).toHaveBeenCalledWith({ value: 'on' });
    });

    it('shows the first tab when the selected tab is removed', () => {
        const audio = createTab('audio');
        const moderator = createTab('moderator');

        render([ audio, moderator ], 'moderator');
        expect(shownTab()).toBe('moderator');

        render([ audio ], 'moderator');
        expect(shownTab()).toBe('audio');
        expect(container.querySelector('[aria-selected="true"]')?.id).toBe('dialogtab-button-audio');
    });

    it('cancels with the tabs from when the dialog opened', () => {
        // Like the virtual background tab: its cancel restores the options it captured when it was created. The
        // preview writes the selected background to redux right away, so the dialog is rendered again with tabs
        // that captured the previewed options.
        const createBackgroundTab = (options: string) => {
            return {
                ...createTab('background'),
                cancel: vi.fn(() => ({ type: 'RESTORE_BACKGROUND', options }))
            };
        };
        const opened = createBackgroundTab('A');
        const previewed = createBackgroundTab('B');

        render([ opened ], 'background');
        render([ previewed ], 'background');

        click('#modal-dialog-cancel-button');

        expect(opened.cancel).toHaveBeenCalledTimes(1);
        expect(previewed.cancel).not.toHaveBeenCalled();
        expect(actions).toContainEqual({ type: 'RESTORE_BACKGROUND', options: 'A' });
        expect(actions).not.toContainEqual({ type: 'RESTORE_BACKGROUND', options: 'B' });
        expect(actions.at(-1)?.type).toBe('HIDE_DIALOG_TEST');
    });

    it('gives a tab\'s props update function the states of the current tabs in order', () => {
        const audio = createTab('audio');
        const moderator = createTab('moderator');
        const video = createTab('video');
        const propsUpdateFunction = vi.fn((tabState: object) => tabState);

        video.propsUpdateFunction = propsUpdateFunction;

        render([ audio, video ], 'video');
        render([ audio, moderator, video ], 'video');

        expect(propsUpdateFunction).toHaveBeenLastCalledWith(
            { value: 'video' },
            { value: 'video' },
            [ { value: 'audio' }, { value: 'moderator' }, { value: 'video' } ]);
    });
});
