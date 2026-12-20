// @vitest-environment jsdom

import React, { Profiler } from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RoomList } from './RoomList';

interface ITestState {
    'features/base/conference': {
        conference: {
            getBreakoutRooms: () => {
                isBreakoutRoom: () => boolean;
            };
            getName: () => string;
        };
    };
    'features/base/config': {
        breakoutRooms?: {
            hideJoinRoomButton?: boolean;
        };
    };
    'features/breakout-rooms': {
        rooms: {
            [id: string]: {
                id: string;
                isMainRoom?: boolean;
                jid: string;
                name: string;
                participants: {};
            };
        };
    };
    unrelated: number;
}

/**
 * The isHighlighted each room was last rendered with, by room id.
 */
const rendered = vi.hoisted(() => {
    return { rooms: {} as { [id: string]: boolean | undefined; } };
});

/**
 * What the mocked useContextMenu returns: the same references on every render, like the real hook while its menu does
 * not change.
 */
const contextMenu = vi.hoisted(() => {
    return {
        lowerMenu: vi.fn(),
        raiseContext: {} as { entity?: { id: string; }; }
    };
});

vi.mock('react-i18next', async importOriginal => ({
    ...await importOriginal<typeof import('react-i18next')>(),
    useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('tss-react/mui', async importOriginal => ({
    ...await importOriginal<typeof import('tss-react/mui')>(),
    makeStyles: () => () => () => ({ classes: {} })
}));

// Loading the real conference and participants functions would pull in lib-jitsi-meet, i18n and the legacy UI, so
// these two stay full replacements.
vi.mock('../../../../../base/conference/functions', () => ({
    getCurrentConference: (state: ITestState) => state['features/base/conference'].conference
}));
vi.mock('../../../../../base/environment/utils', async importOriginal => ({
    ...await importOriginal<typeof import('../../../../../base/environment/utils')>(),
    isMobileBrowser: () => false
}));
vi.mock('../../../../../base/participants/functions', () => ({
    getLocalParticipant: () => undefined,
    getParticipantById: () => undefined,
    getParticipantCount: () => 1,
    isLocalParticipantModerator: () => true
}));
vi.mock('../../../../../base/ui/hooks/useContextMenu.web', () => {
    const noop = () => undefined;
    const toggleMenu = () => noop;

    return {
        default: () => [ contextMenu.lowerMenu, noop, toggleMenu, noop, noop, contextMenu.raiseContext ]
    };
});
vi.mock('./AutoAssignButton', () => ({ AutoAssignButton: () => null }));
vi.mock('./CollapsibleRoom', () => ({ CollapsibleRoom: (
        { children, isHighlighted, room }:
        { children?: unknown; isHighlighted?: boolean; room: { id: string; }; }
) => {
    rendered.rooms[room.id] = isHighlighted;

    return children;
} }));
vi.mock('./JoinQuickActionButton', () => ({ default: ({ room }: { room: { id: string; }; }) => `join ${room.id}` }));
vi.mock('./LeaveButton', () => ({ LeaveButton: () => null }));
vi.mock('./RoomActionEllipsis', () => ({ default: () => null }));
vi.mock('./RoomContextMenu', () => ({ RoomContextMenu: () => null }));
vi.mock('./RoomParticipantContextMenu', () => ({ RoomParticipantContextMenu: () => null }));

/**
 * An action which changes nothing for the breakout rooms, such as the many the conference dispatches.
 */
const UNRELATED_ACTION = 'UNRELATED_ACTION';

const UPDATE_STATE = 'UPDATE_STATE';

/**
 * A meeting with one breakout room, where the config has no breakoutRooms, which is the default.
 */
const INITIAL_STATE: ITestState = {
    'features/base/conference': {
        conference: {
            getBreakoutRooms: () => {
                return {
                    isBreakoutRoom: () => false
                };
            },
            getName: () => 'main'
        }
    },
    'features/base/config': {},
    'features/breakout-rooms': {
        rooms: {
            main: {
                id: 'main',
                isMainRoom: true,
                jid: 'main@conference.example.com',
                name: '',
                participants: {}
            },
            room1: {
                id: 'room1',
                jid: 'room1@breakout.example.com',
                name: 'Breakout room #1',
                participants: {}
            },
            room2: {
                id: 'room2',
                jid: 'room2@breakout.example.com',
                name: 'Breakout room #2',
                participants: {}
            }
        }
    },
    unrelated: 0
};

/**
 * The reducer of the test store.
 *
 * @param {ITestState} state - The current state.
 * @param {AnyAction} action - The action.
 * @returns {ITestState}
 */
function reducer(state: ITestState = INITIAL_STATE, action: AnyAction): ITestState {
    switch (action.type) {
    case UNRELATED_ACTION:
        return {
            ...state,
            unrelated: state.unrelated + 1
        };
    case UPDATE_STATE:
        return {
            ...state,
            ...action.state
        };
    }

    return state;
}

let root: Root | undefined;

/**
 * The number of renders committed since the list was rendered.
 */
let commits = 0;

/**
 * Counts a committed render of the profiled tree.
 *
 * @returns {void}
 */
function onRender() {
    commits++;
}

/**
 * Renders the list of breakout rooms.
 *
 * @returns {Object}
 */
function renderRoomList() {
    const store = createStore(reducer);
    const container = document.createElement('div');

    commits = 0;
    root = createRoot(container);
    flushSync(() => root?.render(
        <Provider store = { store }>
            <Profiler
                id = 'room-list'
                onRender = { onRender }>
                <RoomList searchString = '' />
            </Profiler>
        </Provider>
    ));

    return {
        container,
        store
    };
}

afterEach(() => {
    root?.unmount();
    root = undefined;
    contextMenu.lowerMenu.mockClear();
    contextMenu.raiseContext = {};
    rendered.rooms = {};
});

describe('RoomList', () => {
    it('does not render again on an action which changes nothing for the breakout rooms', () => {
        const { store } = renderRoomList();
        const commitsAfterMount = commits;

        for (let i = 0; i < 10; i++) {
            flushSync(() => {
                store.dispatch({ type: UNRELATED_ACTION });
            });
        }

        expect(commits).toBe(commitsAfterMount);
    });

    it('hides the join button when the config says so', () => {
        const { container, store } = renderRoomList();

        expect(container.textContent).toContain('join room1');

        flushSync(() => {
            store.dispatch({
                type: UPDATE_STATE,
                state: {
                    'features/base/config': {
                        breakoutRooms: {
                            hideJoinRoomButton: true
                        }
                    }
                }
            });
        });

        expect(container.textContent).not.toContain('join room1');
    });

    it('looks for the room of the open menu again only when the rooms change', () => {
        contextMenu.raiseContext = { entity: { id: 'vanished' } };

        const { store } = renderRoomList();

        expect(contextMenu.lowerMenu).toHaveBeenCalledTimes(1);

        // A render for another reason keeps the rooms, so the check does not run again.
        flushSync(() => {
            store.dispatch({
                type: UPDATE_STATE,
                state: {
                    'features/base/config': {
                        breakoutRooms: {
                            hideJoinRoomButton: true
                        }
                    }
                }
            });
        });

        expect(contextMenu.lowerMenu).toHaveBeenCalledTimes(1);

        flushSync(() => {
            store.dispatch({
                type: UPDATE_STATE,
                state: {
                    'features/breakout-rooms': {
                        rooms: {
                            main: INITIAL_STATE['features/breakout-rooms'].rooms.main
                        }
                    }
                }
            });
        });

        expect(contextMenu.lowerMenu).toHaveBeenCalledTimes(2);
    });

    it('highlights no room while no room menu is open', () => {
        renderRoomList();

        expect(rendered.rooms).toEqual({ room1: false,
            room2: false });
    });

    it('highlights only the room whose menu is open', () => {
        contextMenu.raiseContext = { entity: { id: 'room2' } };

        renderRoomList();

        expect(rendered.rooms).toEqual({ room1: false,
            room2: true });
    });
});
