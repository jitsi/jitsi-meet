// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { dispatchMock, stateHolder } = vi.hoisted(() => ({
    dispatchMock: vi.fn(),
    stateHolder: {
        translationEnabled: true
    }
}));

vi.mock('react-redux', () => ({
    useDispatch: () => dispatchMock,
    useSelector: (selector: (state: unknown) => unknown) => selector({
        'features/base/config': {
            transcription: {
                translationEnabled: stateHolder.translationEnabled
            }
        },
        'features/base/i18n': {
            culture: 'en'
        },
        'features/subtitles': {
            _language: 'en'
        }
    })
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key
    })
}));

vi.mock('../../../base/ui/components/web/Select', () => ({
    default: () => <select />
}));

vi.mock('../../actions.any', () => ({
    setRequestingSubtitles: vi.fn()
}));

vi.mock('../../functions.any', () => ({
    getAvailableSubtitlesLanguages: () => [ 'en' ],
    isTranslationEnabled: () => stateHolder.translationEnabled
}));

import LanguageSelector from './LanguageSelector';

describe('LanguageSelector', () => {
    let container: HTMLDivElement;
    let errors: unknown[];
    let root: Root | null;

    beforeEach(() => {
        errors = [];
        stateHolder.translationEnabled = true;
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container, {
            onUncaughtError: (error: unknown) => errors.push(error)
        } as any);
    });

    afterEach(() => {
        if (root) {
            flushSync(() => {
                root?.unmount();
            });
            root = null;
        }
        container.remove();
    });

    it('does not throw when transcription.translationEnabled changes while mounted', () => {
        flushSync(() => {
            root?.render(<LanguageSelector />);
        });
        expect(errors).toEqual([]);

        stateHolder.translationEnabled = false;

        flushSync(() => {
            root?.render(<LanguageSelector />);
        });
        expect(errors).toEqual([]);

        stateHolder.translationEnabled = true;

        flushSync(() => {
            root?.render(<LanguageSelector />);
        });
        expect(errors).toEqual([]);
    });
});
