// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ParticipantItem from './ParticipantItem';

vi.mock('../../../base/avatar/components/Avatar', () => {
    return {
        default: () => null
    };
});
vi.mock('../../../base/i18n/functions', () => {
    const t = (key: string) => key;

    return {
        translate: (Component: React.ComponentType<any>) => (props: object) =>
            React.createElement(Component, {
                ...props,
                t
            })
    };
});
vi.mock('../../../base/icons/components/Icon', () => {
    return {
        default: () => null
    };
});
vi.mock('./RaisedHandIndicator', () => {
    return {
        RaisedHandIndicator: () => null
    };
});

describe('ParticipantItem', () => {
    let container: HTMLDivElement;
    let root: Root;

    /**
     * Renders the participant with the overflow drawer enabled.
     *
     * @param {Object} props - The props which may change between renders.
     * @returns {void}
     */
    function render(props: { displayName: string; openDrawerForParticipant?: Mock<(data: object) => void>; }) {
        flushSync(() => {
            root.render(
                <ParticipantItem
                    overflowDrawer = { true }
                    participantID = 'remote'
                    { ...props } />
            );
        });
    }

    /**
     * Clicks the participant.
     *
     * @returns {void}
     */
    function click() {
        flushSync(() => (container.querySelector('[role="listitem"]') as HTMLElement).click());
    }

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        root.unmount();
        container.remove();
    });

    it('opens the drawer with the current display name', () => {
        const openDrawerForParticipant = vi.fn();

        render({
            displayName: 'Old name',
            openDrawerForParticipant
        });
        render({
            displayName: 'New name',
            openDrawerForParticipant
        });
        click();

        expect(openDrawerForParticipant).toHaveBeenCalledWith({
            displayName: 'New name',
            participantID: 'remote'
        });
    });

    it('uses the drawer callback it gets after the first render', () => {
        const openDrawerForParticipant = vi.fn();

        render({ displayName: 'Agent' });
        render({
            displayName: 'Agent',
            openDrawerForParticipant
        });
        click();

        expect(openDrawerForParticipant).toHaveBeenCalledTimes(1);
    });
});
