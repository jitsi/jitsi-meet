// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import LanguageSelectorDialog from './LanguageSelectorDialog';

const { dispatch } = vi.hoisted(() => {
    return {
        dispatch: vi.fn()
    };
});

vi.mock('react-focus-on', () => {
    return {
        FocusOn: ({ children }: { children: React.ReactNode; }) => <div>{ children }</div>
    };
});
vi.mock('../../../popover/functions.web', () => {
    return {
        getPopoverTrigger: () => undefined
    };
});
vi.mock('../../../base/dialog/actions', () => {
    return {
        hideDialog: () => ({ type: 'HIDE_DIALOG_TEST' }),
        openDialog: () => ({ type: 'OPEN_DIALOG_TEST' })
    };
});
vi.mock('../../../base/i18n/components/web/TranslationWithMarkup', () => {
    return {
        default: () => null
    };
});
vi.mock('../../../base/i18n/functions', () => {
    return {
        createTranslationLineBreak: () => null,
        translate: (Component: React.ComponentType<any>) => Component
    };
});
vi.mock('../../../base/icons/svg', async (importOriginal: () => Promise<object>) => {
    return {
        ...await importOriginal(),
        IconCloseLarge: () => null
    };
});
vi.mock('../../../recording/components/Recording', () => {
    return {
        RecordingTranscriptionDialog: () => null
    };
});
vi.mock('../../../settings/actions.web', () => {
    return {
        openSettingsDialog: (tab: string) => ({
            tab,
            type: 'OPEN_SETTINGS_DIALOG_TEST'
        })
    };
});
vi.mock('../../../settings/constants', () => {
    return {
        SETTINGS_TABS: { MORE: 'more_tab' }
    };
});
vi.mock('../../actions.web', () => {
    return {
        toggleLanguageSelectorDialog: () => ({ type: 'TOGGLE_LANGUAGE_SELECTOR_DIALOG_TEST' })
    };
});
vi.mock('../AbstractLanguageSelectorDialog', () => {
    const t = (key: string) => key;

    return {
        default: (Component: React.ComponentType<any>) => () =>
            React.createElement(Component, {
                dispatch,
                language: 'en',
                listItems: [],
                onLanguageSelected: () => undefined,
                subtitles: 'transcribing.subtitlesOff',
                t
            })
    };
});
vi.mock('./LanguageList', () => {
    return {
        default: () => null
    };
});

describe('LanguageSelectorDialog', () => {
    let actions: AnyAction[];
    let container: HTMLDivElement;
    let root: Root;

    /**
     * Returns the link which opens the settings for the source language.
     *
     * @returns {HTMLElement}
     */
    function sourceLanguageLink() {
        return Array.from(container.querySelectorAll<HTMLElement>('[role="button"]'))
            .find(element => element.textContent?.includes('transcribing.sourceLanguageHere')) as HTMLElement;
    }

    beforeEach(() => {
        actions = [];
        dispatch.mockClear();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        const store = createStore((state = {}, action: AnyAction) => {
            actions.push(action);

            return state;
        });

        flushSync(() => {
            root.render(
                <Provider store = { store }>
                    <LanguageSelectorDialog />
                </Provider>
            );
        });
    });

    afterEach(() => {
        root.unmount();
        container.remove();
    });

    it('makes the source language link a focusable button', () => {
        expect(sourceLanguageLink().tabIndex).toBe(0);
    });

    it('opens the settings with Enter and Space', () => {
        for (const key of [ 'Enter', ' ' ]) {
            flushSync(() => {
                sourceLanguageLink().dispatchEvent(new KeyboardEvent('keydown', {
                    bubbles: true,
                    key
                }));
            });
        }

        expect(dispatch.mock.calls).toEqual([
            [ {
                tab: 'more_tab',
                type: 'OPEN_SETTINGS_DIALOG_TEST'
            } ],
            [ {
                tab: 'more_tab',
                type: 'OPEN_SETTINGS_DIALOG_TEST'
            } ]
        ]);
    });

    it('does not let the dialog hide itself on Enter', () => {
        flushSync(() => {
            sourceLanguageLink().dispatchEvent(new KeyboardEvent('keydown', {
                bubbles: true,
                key: 'Enter'
            }));
        });
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

        expect(actions.map(action => action.type)).not.toContain('HIDE_DIALOG_TEST');
    });
});
