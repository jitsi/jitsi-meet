// @vitest-environment happy-dom

import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import Tabs from './Tabs';

const tabs = [
    { id: 'calendar', label: 'Upcoming meetings', content: 'Calendar' },
    { id: 'recent', label: 'Recent meetings', content: 'Recent rooms' }
];

describe('Welcome page meeting tabs', () => {
    let container: HTMLDivElement;
    let root: ReturnType<typeof createRoot>;

    beforeEach(() => {
        container = document.body.appendChild(document.createElement('div'));
        root = createRoot(container);
    });

    afterEach(() => {
        root.unmount();
        container.remove();
    });

    const renderTabs = (meetingTabs = tabs) => {
        flushSync(() => {
            root.render(<>
                <div role = 'tablist'>
                    <button
                        id = 'settings-tab'
                        role = 'tab'
                        type = 'button'>Settings</button>
                </div>
                <Tabs
                    accessibilityLabel = 'Meetings'
                    tabs = { meetingTabs } />
            </>);
        });
    };

    it('leaves focus on a different tab list when the meeting tabs rerender', () => {
        renderTabs();

        const settingsTab = container.querySelector<HTMLButtonElement>('#settings-tab');

        settingsTab?.focus();
        renderTabs([ ...tabs ]);

        expect(document.activeElement).toBe(settingsTab);
    });

    it('moves focus and selection within the meeting tab list on arrow keys', () => {
        renderTabs();

        const calendarTab = container.querySelector<HTMLButtonElement>('#calendar-tab');
        const recentTab = container.querySelector<HTMLButtonElement>('#recent-tab');

        calendarTab?.focus();
        flushSync(() => {
            calendarTab?.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' }));
        });

        expect(document.activeElement).toBe(recentTab);
        expect(recentTab?.getAttribute('aria-selected')).toBe('true');
        expect(calendarTab?.getAttribute('aria-selected')).toBe('false');
    });
});
