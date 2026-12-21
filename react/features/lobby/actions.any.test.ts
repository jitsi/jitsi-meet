import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toggleLobbyMode } from './actions.any';

const mocks = vi.hoisted(() => {
    return {
        conference: {
            disableLobby: vi.fn(),
            enableLobby: vi.fn()
        },
        isInBreakoutRoom: vi.fn(),
        visitorsCount: vi.fn()
    };
});

// Keep the import graph away from i18n and the app, which need a browser.
vi.mock('../base/conference/actions', () => ({}));
vi.mock('../base/conference/functions', () => ({ getCurrentConference: () => mocks.conference }));
vi.mock('../base/participants/functions', () => ({}));
vi.mock('../breakout-rooms/functions', () => ({ isInBreakoutRoom: mocks.isInBreakoutRoom }));
vi.mock('../chat/actions.any', () => ({}));
vi.mock('../chat/middleware', () => ({}));
vi.mock('../notifications/actions', () => ({}));
vi.mock('../prejoin/actions', () => ({}));
vi.mock('../visitors/functions', () => ({ getVisitorsCount: mocks.visitorsCount }));
vi.mock('./logger', () => ({ default: { info: vi.fn(), warn: vi.fn() } }));

const toggle = (enabled?: boolean, lobbyEnabled = false) =>
    toggleLobbyMode(enabled)(vi.fn(), () => ({ 'features/lobby': { lobbyEnabled } }) as any);

describe('toggleLobbyMode', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.isInBreakoutRoom.mockReturnValue(false);
        mocks.visitorsCount.mockReturnValue(0);
    });

    it('enables the lobby in the main room', async () => {
        await toggle(true);

        expect(mocks.conference.enableLobby).toHaveBeenCalledTimes(1);
    });

    it('does not enable the lobby in a breakout room', async () => {
        mocks.isInBreakoutRoom.mockReturnValue(true);

        await toggle(true);
        await toggle();

        expect(mocks.conference.enableLobby).not.toHaveBeenCalled();
        expect(mocks.conference.disableLobby).not.toHaveBeenCalled();
    });

    it('disables the lobby in a breakout room', async () => {
        mocks.isInBreakoutRoom.mockReturnValue(true);

        await toggle(false);

        expect(mocks.conference.disableLobby).toHaveBeenCalledTimes(1);
        expect(mocks.conference.enableLobby).not.toHaveBeenCalled();
    });

    it('does not enable the lobby when there are visitors', async () => {
        mocks.visitorsCount.mockReturnValue(1);

        await toggle(true);

        expect(mocks.conference.enableLobby).not.toHaveBeenCalled();
    });

    it('disables the lobby', async () => {
        await toggle(false);
        await toggle(undefined, true);

        expect(mocks.conference.disableLobby).toHaveBeenCalledTimes(2);
        expect(mocks.conference.enableLobby).not.toHaveBeenCalled();
    });
});
