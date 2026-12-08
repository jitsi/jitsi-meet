// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CollapsibleRoom } from './CollapsibleRoom';

vi.mock('../../../../../base/icons/svg', async (importOriginal: () => Promise<object>) => {
    const icon = () => null;

    return {
        ...await importOriginal(),
        IconArrowDown: icon,
        IconArrowUp: icon
    };
});
vi.mock('../../../../../base/participants/functions', () => {
    return {
        isLocalParticipantModerator: () => false
    };
});
vi.mock('../../../../../toolbox/functions.web', () => {
    return {
        showOverflowDrawer: () => false
    };
});
vi.mock('../../../../functions', () => {
    return {
        participantMatchesSearch: () => true
    };
});
vi.mock('../../../web/ParticipantActionEllipsis', () => {
    return {
        default: () => null
    };
});
vi.mock('../../../web/ParticipantItem', () => {
    return {
        default: ({ displayName }: { displayName: string; }) => <span className = 'participant'>{ displayName }</span>
    };
});

const ROOM = {
    id: 'room-1',
    name: 'Room 1',
    participants: {
        'room-1@conference/alice': {
            displayName: 'Alice',
            jid: 'room-1@conference/alice'
        }
    }
};

describe('CollapsibleRoom', () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        flushSync(() => {
            root.render(
                <Provider store = { createStore(() => ({ 'features/base/config': {} })) }>
                    <CollapsibleRoom
                        lowerParticipantMenu = { vi.fn() }
                        onRaiseMenu = { vi.fn() }
                        raiseParticipantContextMenu = { vi.fn() }
                        room = { ROOM }
                        searchString = ''
                        toggleParticipantMenu = { vi.fn() }>
                        { null }
                    </CollapsibleRoom>
                </Provider>
            );
        });
    });

    afterEach(() => {
        root.unmount();
        container.remove();
    });

    /**
     * Returns the button which shows and hides the participants of the room.
     *
     * @returns {HTMLButtonElement}
     */
    function getToggle() {
        return container.querySelector('button') as HTMLButtonElement;
    }

    it('describes the expanded room as one whose list can be hidden', () => {
        expect(container.querySelectorAll('.participant')).toHaveLength(1);
        expect(getToggle().getAttribute('aria-expanded')).toBe('true');
        expect(getToggle().getAttribute('aria-label')).toBe('breakoutRooms.hideParticipantList');
    });

    it('describes the collapsed room as one whose list can be shown', () => {
        flushSync(() => getToggle().click());

        expect(container.querySelectorAll('.participant')).toHaveLength(0);
        expect(getToggle().getAttribute('aria-expanded')).toBe('false');
        expect(getToggle().getAttribute('aria-label')).toBe('breakoutRooms.showParticipantList');
    });
});
