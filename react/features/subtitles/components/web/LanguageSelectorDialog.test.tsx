// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { AnyAction, Store, applyMiddleware, createStore } from 'redux';
import Thunk from 'redux-thunk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openDialog } from '../../../base/dialog/actions';
import ReducerRegistry from '../../../base/redux/ReducerRegistry';
import { RecordingTranscriptionDialog } from '../../../recording/components/Recording';
import '../../../base/dialog/reducer';

import LanguageSelectorDialog from './LanguageSelectorDialog';

const { props } = vi.hoisted(() => {
    return {
        props: {
            dispatch: (() => undefined) as Function,
            startWithRecordingDialog: false
        }
    };
});

vi.mock('../../../base/color-scheme/ColorSchemeRegistry', () => {
    return {
        default: {}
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
        openSettingsDialog: () => ({ type: 'OPEN_SETTINGS_DIALOG_TEST' })
    };
});
vi.mock('../../../settings/constants', () => {
    return {
        SETTINGS_TABS: { MORE: 'more_tab' }
    };
});
vi.mock('../../actions.any', () => ({}));
vi.mock('../AbstractLanguageSelectorDialog', () => {
    const t = (key: string) => key;

    return {
        default: (Component: React.ComponentType<any>) => () =>
            React.createElement(Component, {
                dispatch: (action: object) => props.dispatch(action),
                language: 'en',
                listItems: [],
                onLanguageSelected: () => undefined,
                startWithRecordingDialog: props.startWithRecordingDialog,
                subtitles: 'transcribing.subtitlesOff',
                t
            })
    };
});
vi.mock('./LanguageList', () => {
    return {
        default: ({ onLanguageSelected }: { onLanguageSelected: (lang: string) => void; }) =>
            React.createElement('button', {
                id: 'pick-language',
                onClick: () => onLanguageSelected('translation-languages:de')
            })
    };
});

const dialogReducer = ReducerRegistry._elements['features/base/dialog'];

interface IState {
    'features/base/dialog': {
        component?: React.ComponentType<any>;
    };
}

describe('LanguageSelectorDialog', () => {
    let container: HTMLDivElement;
    let root: Root;
    let store: Store<IState>;

    /**
     * Opens the language dialog and picks a language in it.
     *
     * @returns {void}
     */
    function pickLanguage() {
        store.dispatch(openDialog('LanguageSelectorDialog', LanguageSelectorDialog));

        flushSync(() => {
            root.render(<LanguageSelectorDialog />);
        });
        flushSync(() => (container.querySelector('#pick-language') as HTMLElement).click());
    }

    beforeEach(() => {
        store = createStore(
            (state: IState | undefined, action: AnyAction) => {
                return {
                    'features/base/dialog': dialogReducer(state?.['features/base/dialog'], action)
                };
            },
            applyMiddleware(Thunk));
        props.dispatch = store.dispatch;
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        root.unmount();
        container.remove();
    });

    it('shows the recording dialog when picking a language needs it', () => {
        props.startWithRecordingDialog = true;
        pickLanguage();

        expect(store.getState()['features/base/dialog'].component).toBe(RecordingTranscriptionDialog);
    });

    it('closes the language dialog after picking a language', () => {
        props.startWithRecordingDialog = false;
        pickLanguage();

        expect(store.getState()['features/base/dialog'].component).toBeUndefined();
    });
});
