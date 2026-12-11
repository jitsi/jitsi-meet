// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import LanguageSelectorDialog from './LanguageSelectorDialog';

const { dispatch } = vi.hoisted(() => {
    return {
        dispatch: vi.fn()
    };
});

vi.mock('../../../base/dialog/actions', () => {
    return {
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
vi.mock('../../../base/ui/components/web/Dialog', () => {
    return {
        default: ({ children }: { children: React.ReactNode; }) => <div>{ children }</div>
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
    let container: HTMLDivElement;
    let root: Root;

    /**
     * Returns the link which opens the settings for the source language.
     *
     * @returns {HTMLElement}
     */
    function sourceLanguageLink() {
        return container.querySelector('[role="button"]') as HTMLElement;
    }

    beforeEach(() => {
        dispatch.mockClear();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        flushSync(() => {
            root.render(<LanguageSelectorDialog />);
        });
    });

    afterEach(() => {
        root.unmount();
        container.remove();
    });

    it('makes the source language link a focusable button', () => {
        expect(sourceLanguageLink().textContent).toContain('transcribing.sourceLanguageHere');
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
});
