// @vitest-environment happy-dom
import { generateCollaborationLinkData } from '@jitsi/excalidraw';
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

import NoWhiteboardError from './NoWhiteboardError';
import WhiteboardApp from './WhiteboardApp';
import WhiteboardWrapper from './WhiteboardWrapper';

describe('WhiteboardApp', () => {
    it('renders NoWhiteboardError when state URL param is missing', async () => {
        navigateMock.mockClear();
        vi.mocked(generateCollaborationLinkData).mockClear();
        window.history.replaceState({}, '', '/whiteboard.html');

        const app = new WhiteboardApp({});

        await app.componentDidMount();
        expect(generateCollaborationLinkData).not.toHaveBeenCalled();
        expect(navigateMock).toHaveBeenCalledTimes(1);

        const element = navigateMock.mock.calls[0][0].component();

        expect(element.type).toBe(NoWhiteboardError);
    });

    it('renders NoWhiteboardError when state URL param is malformed', async () => {
        navigateMock.mockClear();
        vi.mocked(generateCollaborationLinkData).mockClear();
        window.history.replaceState({}, '', '/whiteboard.html#state=invalid-base64');

        const app = new WhiteboardApp({});

        await app.componentDidMount();
        expect(generateCollaborationLinkData).not.toHaveBeenCalled();
        expect(navigateMock).toHaveBeenCalledTimes(1);

        const element = navigateMock.mock.calls[0][0].component();

        expect(element.type).toBe(NoWhiteboardError);
    });

    it('renders NoWhiteboardError when decoded state is JSON null', async () => {
        navigateMock.mockClear();
        vi.mocked(generateCollaborationLinkData).mockClear();
        window.history.replaceState({}, '', '/whiteboard.html#state=bnVsbA');

        const app = new WhiteboardApp({});

        await app.componentDidMount();
        expect(generateCollaborationLinkData).not.toHaveBeenCalled();
        expect(navigateMock).toHaveBeenCalledTimes(1);

        const element = navigateMock.mock.calls[0][0].component();

        expect(element.type).toBe(NoWhiteboardError);
    });

    it('renders WhiteboardWrapper when state URL param is valid JSON', async () => {
        navigateMock.mockClear();
        const validState = btoa(JSON.stringify({
            collabServerUrl: 'https://collab.example.com',
            localParticipantName: 'Alice',
            roomId: 'room-123',
            roomKey: 'key-123'
        })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

        window.history.replaceState({}, '', `/whiteboard.html#state=${validState}`);

        const app = new WhiteboardApp({});

        await app.componentDidMount();
        expect(navigateMock).toHaveBeenCalledTimes(1);

        const element = navigateMock.mock.calls[0][0].component();

        expect(element.props.children.type).toBe(WhiteboardWrapper);
    });
});

