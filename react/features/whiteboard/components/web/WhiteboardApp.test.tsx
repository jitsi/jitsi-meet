// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

const navigateMock = vi.fn();

vi.mock('../../../base/app/components/BaseApp', () => ({
    default: class BaseApp {
        async componentDidMount() {
            // no-op
        }

        _navigate(...args: any[]) {
            navigateMock(...args);
        }
    }
}));

vi.mock('@jitsi/excalidraw', () => ({
    generateCollaborationLinkData: vi.fn().mockResolvedValue({
        roomId: 'room-1',
        roomKey: 'key-1'
    })
}));

vi.mock('../../../base/ui/components/GlobalStyles.web', () => ({
    default: () => null
}));

vi.mock('../../../base/ui/components/JitsiThemeProvider.web', () => ({
    default: () => null
}));

vi.mock('./NoWhiteboardError', () => ({
    default: () => null
}));

vi.mock('./WhiteboardWrapper', () => ({
    default: () => null
}));

import WhiteboardApp from './WhiteboardApp';

describe('WhiteboardApp', () => {
    it('does not throw when state URL param is missing', async () => {
        navigateMock.mockClear();
        window.history.replaceState({}, '', '/whiteboard.html');

        const app = new WhiteboardApp({});

        await expect(app.componentDidMount()).resolves.not.toThrow();
        expect(navigateMock).toHaveBeenCalledTimes(1);
    });

    it('does not throw when state URL param is malformed', async () => {
        navigateMock.mockClear();
        window.history.replaceState({}, '', '/whiteboard.html#state=invalid-base64');

        const app = new WhiteboardApp({});

        await expect(app.componentDidMount()).resolves.not.toThrow();
        expect(navigateMock).toHaveBeenCalledTimes(1);
    });

    it('does not throw when decoded state is JSON null', async () => {
        navigateMock.mockClear();
        window.history.replaceState({}, '', '/whiteboard.html#state=bnVsbA');

        const app = new WhiteboardApp({});

        await expect(app.componentDidMount()).resolves.not.toThrow();
        expect(navigateMock).toHaveBeenCalledTimes(1);
    });

    it('navigates normally when state URL param is valid JSON', async () => {
        navigateMock.mockClear();
        const validState = btoa(JSON.stringify({
            collabServerUrl: 'https://collab.example.com',
            localParticipantName: 'Alice',
            roomId: 'room-123',
            roomKey: 'key-123'
        })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

        window.history.replaceState({}, '', `/whiteboard.html#state=${validState}`);

        const app = new WhiteboardApp({});

        await expect(app.componentDidMount()).resolves.not.toThrow();
        expect(navigateMock).toHaveBeenCalledTimes(1);
    });
});

