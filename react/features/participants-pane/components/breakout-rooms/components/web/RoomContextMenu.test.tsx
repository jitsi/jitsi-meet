// @vitest-environment jsdom

import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { IRoom } from '../../../../../breakout-rooms/types';

import { RoomContextMenu } from './RoomContextMenu';

/**
 * The entity the menu was last shown by.
 */
const menu = vi.hoisted(() => {
    return {
        entity: undefined as unknown
    };
});

vi.mock('react-i18next', async importOriginal => ({
    ...await importOriginal<typeof import('react-i18next')>(),
    useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('tss-react/mui', async importOriginal => ({
    ...await importOriginal<typeof import('tss-react/mui')>(),
    makeStyles: () => () => () => ({
        classes: {},
        cx: () => ''
    })
}));
vi.mock('../../../../../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../../../../../base/dialog/actions', () => ({ openDialog: vi.fn() }));
vi.mock('../../../../../base/icons/components/Icon', () => ({ default: () => null }));
vi.mock('../../../../../base/participants/functions', () => ({ isLocalParticipantModerator: () => true }));
vi.mock('../../../../../base/ui/components/web/ContextMenu', () => ({
    default: ({ children, entity }: { children?: React.ReactNode; entity?: unknown; }) => {
        menu.entity = entity;

        return <div>{children}</div>;
    }
}));
vi.mock('../../../../../base/ui/components/web/TextWithOverflow', () => ({
    default: ({ children }: { children?: React.ReactNode; }) => <span>{children}</span>
}));
vi.mock('../../../../../breakout-rooms/actions', () => ({
    closeBreakoutRoom: vi.fn(),
    moveToRoom: vi.fn(),
    removeBreakoutRoom: vi.fn()
}));
vi.mock('../../../../../breakout-rooms/functions', () => ({ isBreakoutRoomJoinAllowed: () => true }));
vi.mock('../../../../../toolbox/functions.web', () => ({ showOverflowDrawer: () => false }));
vi.mock('../../../../functions', () => ({ isBreakoutRoomRenameAllowed: () => false }));
vi.mock('./BreakoutRoomNamePrompt', () => ({ default: () => null }));

const EMPTY = {
    id: 'room1',
    jid: 'room1@breakout.example.com',
    name: 'Breakout room #1',
    participants: {}
} as unknown as IRoom;

const OCCUPIED = {
    ...EMPTY,
    participants: { 'room1@breakout.example.com/p1': { displayName: 'P1' } }
} as unknown as IRoom;

let root: Root | undefined;
let container: HTMLDivElement;

/**
 * Renders the menu of a room which was opened while the room was empty.
 *
 * @param {IRoom} room - The room as it is now.
 * @returns {void}
 */
function renderMenu(room?: IRoom) {
    const store = createStore(() => {
        return {};
    });

    if (!root) {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    }

    flushSync(() => root?.render(
        <Provider store = { store }>
            <RoomContextMenu
                entity = { EMPTY }
                onEnter = { vi.fn() }
                onLeave = { vi.fn() }
                onSelect = { vi.fn() }
                room = { room } />
        </Provider>
    ));
}

afterEach(() => {
    flushSync(() => root?.unmount());
    root = undefined;
    container.remove();
    menu.entity = undefined;
});

describe('RoomContextMenu', () => {
    it.each([
        [ 'Remove turns into Close', EMPTY, OCCUPIED, 'breakoutRooms.actions.close' ],
        [ 'Close turns into Remove', OCCUPIED, EMPTY, 'breakoutRooms.actions.remove' ]
    ])('keeps the focus when %s', (_, before, after, label) => {
        renderMenu(before);

        const item = container.querySelector('[role="button"]') as HTMLElement;

        item.focus();
        renderMenu(after);

        expect(document.activeElement).toBe(item);
        expect(item.textContent).toBe(label);
    });

    it('is shown by the object it was opened with while the room changes', () => {
        renderMenu(OCCUPIED);

        expect(menu.entity).toBe(EMPTY);
    });

    it('is shown by nothing once the room is gone', () => {
        renderMenu(undefined);

        expect(menu.entity).toBeUndefined();
    });
});
