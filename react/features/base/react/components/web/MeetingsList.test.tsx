// @vitest-environment happy-dom

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import MeetingsList from './MeetingsList';

const mockT = (key: string) => key;

vi.mock('../../../icons/components/withBranding', () => ({
    default: ({ DefaultIcon }: any) => DefaultIcon
}));

vi.mock('../../../i18n/i18next', () => ({
    default: {
        t: (k: string) => k
    }
}));

vi.mock('../../../i18n/functions', () => ({
    translate: (Component: any) => (props: any) => (
        <Component
            { ...props }
            t = { mockT } />
    )
}));

describe('MeetingsList', () => {
    const meeting = {
        date: new Date('2026-12-15'),
        time: [ new Date(1000), new Date(2000) ],
        title: 'Standup',
        url: 'https://meet.jit.si/standup'
    };

    let container: HTMLDivElement | null = null;
    let root: ReturnType<typeof createRoot> | null = null;

    const renderList = (element: React.ReactElement) => {
        if (!container) {
            container = document.createElement('div');
            document.body.appendChild(container);
            root = createRoot(container);
        }

        act(() => {
            root?.render(element);
        });

        return container;
    };

    afterEach(() => {
        if (root) {
            act(() => {
                root?.unmount();
            });
            root = null;
        }
        container?.remove();
        container = null;
    });

    it('renders one tab stop on the row and none when disabled', () => {
        const onPress = vi.fn();
        const el = renderList(
            <MeetingsList
                disabled = { false }
                listEmptyComponent = { <div /> }
                meetings = { [ meeting ] }
                onPress = { onPress } />
        );

        const rows = el.querySelectorAll('.item');

        expect(rows).toHaveLength(1);
        expect(rows[0].getAttribute('tabindex')).toBe('0');
        expect(rows[0].querySelectorAll('[tabindex="0"]')).toHaveLength(0);

        renderList(
            <MeetingsList
                disabled = { true }
                listEmptyComponent = { <div /> }
                meetings = { [ meeting ] }
                onPress = { onPress } />
        );

        expect(el.querySelector('.item')?.getAttribute('tabindex')).toBeNull();
    });

    it('opens the meeting once on click, Enter, and Space, prevents default, and ignores repeats', () => {
        const onPress = vi.fn();
        const el = renderList(
            <MeetingsList
                disabled = { false }
                listEmptyComponent = { <div /> }
                meetings = { [ meeting ] }
                onPress = { onPress } />
        );

        const row = el.querySelector('.item') as HTMLElement;

        act(() => {
            row.click();
        });
        expect(onPress).toHaveBeenCalledTimes(1);
        expect(onPress).toHaveBeenLastCalledWith(meeting.url);

        const enterEvent = new KeyboardEvent('keydown', {
            bubbles: true,
            cancelable: true,
            key: 'Enter'
        });

        act(() => {
            row.dispatchEvent(enterEvent);
        });
        expect(enterEvent.defaultPrevented).toBe(true);
        expect(onPress).toHaveBeenCalledTimes(2);

        const spaceEvent = new KeyboardEvent('keydown', {
            bubbles: true,
            cancelable: true,
            key: ' '
        });

        act(() => {
            row.dispatchEvent(spaceEvent);
        });
        expect(spaceEvent.defaultPrevented).toBe(true);
        expect(onPress).toHaveBeenCalledTimes(3);

        const repeatEvent = new KeyboardEvent('keydown', {
            bubbles: true,
            cancelable: true,
            key: 'Enter',
            repeat: true
        });

        act(() => {
            row.dispatchEvent(repeatEvent);
        });
        expect(onPress).toHaveBeenCalledTimes(3);
    });

    it('does not open the meeting when pressing Enter on the delete icon', () => {
        const onPress = vi.fn();
        const onItemDelete = vi.fn();
        const el = renderList(
            <MeetingsList
                disabled = { false }
                listEmptyComponent = { <div /> }
                meetings = { [ meeting ] }
                onItemDelete = { onItemDelete }
                onPress = { onPress } />
        );

        const deleteButton = el.querySelector('.delete-meeting') as HTMLElement;

        act(() => {
            deleteButton.dispatchEvent(new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                key: 'Enter'
            }));
        });
        expect(onPress).not.toHaveBeenCalled();
    });
});
