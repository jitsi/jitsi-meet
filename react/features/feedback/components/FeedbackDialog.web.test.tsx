// @vitest-environment happy-dom
import React from 'react';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IJitsiConference } from '../../base/conference/reducer';

import FeedbackDialog from './FeedbackDialog.web';

// @types/react 17 does not declare React.act.
const { act } = React as typeof React & { act: (callback: () => void) => void; };

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('../../analytics/AnalyticsEvents', () => ({ createFeedbackOpenEvent: vi.fn() }));
vi.mock('../../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../../base/icons/components/Icon', () => ({ default: () => null }));
vi.mock('../../base/ui/components/web/Dialog', () => ({
    default: ({ children }: { children: React.ReactNode; }) => <div>{children}</div>
}));
vi.mock('../../base/ui/components/web/Input', () => ({ default: () => null }));
vi.mock('../actions.web', () => ({ cancelFeedback: vi.fn(), submitFeedback: vi.fn() }));

describe('FeedbackDialog rating', () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
        vi.unstubAllGlobals();
    });

    /**
     * Renders the dialog with a previously saved score, if any.
     *
     * @param {number} score - The one-based rating or -1 for no rating.
     * @returns {NodeList} The rating controls.
     */
    function render(score = -1) {
        const store = createStore(() => ({ 'features/feedback': { message: '', score } }));

        act(() => {
            root.render(
                <Provider store = { store }>
                    <FeedbackDialog
                        conference = {{} as IJitsiConference}
                        onClose = { vi.fn() } />
                </Provider>
            );
        });

        return container.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    }

    it('exposes a single choice and keeps hover previews separate from it', () => {
        const ratings = render();

        expect(container.querySelector('[role="radiogroup"]')?.getAttribute('aria-labelledby'))
            .toBe('dialog-title');
        expect(ratings).toHaveLength(5);
        expect(container.querySelector(':checked')).toBeNull();

        act(() => ratings[3].click());
        act(() => {
            ratings[1].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        });

        expect(container.querySelector('#starLabel')?.textContent).toBe('feedback.bad');
        expect(container.querySelector('#starLabel')?.getAttribute('aria-hidden')).toBe('true');
        expect(container.querySelector(':checked')).toBe(ratings[3]);
    });

    it('restores a saved rating and lets Enter change it', () => {
        const ratings = render(3);

        expect(ratings[2].checked).toBe(true);
        expect(ratings[2].getAttribute('aria-label')).toBe('feedback.average');

        ratings[4].focus();
        act(() => {
            ratings[4].dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
        });

        expect(ratings[2].checked).toBe(false);
        expect(ratings[4].checked).toBe(true);
        expect(document.activeElement).toBe(ratings[4]);
    });
});
