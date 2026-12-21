// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IJitsiConference } from '../../base/conference/reducer';

import FeedbackDialog from './FeedbackDialog.web';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: { rating: string; }) => options ? `${key}: ${options.rating}` : key
    })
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
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        root.unmount();
        container.remove();
    });

    /**
     * Renders the dialog with a previously saved score, if any.
     *
     * @param {number} score - The one-based rating or -1 for no rating.
     * @returns {NodeList} The rating controls.
     */
    function render(score = -1) {
        const store = createStore(() => ({ 'features/feedback': { message: '', score } }));

        flushSync(() => {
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

    it('exposes a single choice and keeps hover previews separate from it', async () => {
        const ratings = render();

        expect(container.querySelector('[role="radiogroup"]')?.getAttribute('aria-label'))
            .toBe('feedback.rateExperience');
        expect(ratings).toHaveLength(5);
        expect(container.querySelector(':checked')).toBeNull();
        expect(container.querySelector('.sr-only')).toBeNull();

        flushSync(() => ratings[3].click());
        ratings[1].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));

        await expect.poll(() => container.querySelector('#starLabel')?.textContent).toBe('feedback.bad');
        expect(container.querySelector('.sr-only')?.textContent)
            .toBe('feedback.accessibilityLabel.yourChoice: feedback.good');
        expect(container.querySelector(':checked')).toBe(ratings[3]);
    });

    it('restores a saved rating and lets Enter change it', () => {
        const ratings = render(3);

        expect(ratings[2].checked).toBe(true);
        expect(ratings[2].getAttribute('aria-label')).toBe('feedback.average');

        ratings[4].focus();
        flushSync(() => {
            ratings[4].dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
        });

        expect(ratings[2].checked).toBe(false);
        expect(ratings[4].checked).toBe(true);
        expect(document.activeElement).toBe(ratings[4]);
    });
});
