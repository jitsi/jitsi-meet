import { Alert } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import AbstractStartLiveStreamDialog, { IProps, IState } from '../AbstractStartLiveStreamDialog';

import StartLiveStreamDialog from './StartLiveStreamDialog';

const googleApi = vi.hoisted(() => ({
    getTokens: vi.fn(),
    getYouTubeLiveStreams: vi.fn()
}));

vi.mock('react-native', () => ({ Alert: { alert: vi.fn() } }));
vi.mock('react-redux', () => ({
    connect: () => (Component: unknown) => Component
}));
vi.mock('../../../../base/i18n/functions', () => ({
    translate: (Component: unknown) => Component
}));
vi.mock('../../../../base/modal/components/JitsiScreen', () => ({ default: () => null }));
vi.mock('../../../../google-api/googleApi.native', () => ({ default: googleApi }));
vi.mock('../../../../mobile/navigation/components/HeaderNavigationButton', () => ({ default: () => null }));
vi.mock('../../../../mobile/navigation/components/conference/ConferenceNavigationContainerRef', () => ({
    goBack: vi.fn()
}));
vi.mock('../../../actions', () => ({
    setLiveStreamKey: vi.fn()
}));
vi.mock('./GoogleSigninForm', () => ({ default: () => null }));
vi.mock('./StreamKeyForm', () => ({ default: () => null }));
vi.mock('./StreamKeyPicker', () => ({ default: () => null }));
vi.mock('./styles', () => ({ default: {} }));
vi.mock('../../../../analytics/AnalyticsEvents', () => ({
    createLiveStreamingDialogEvent: vi.fn()
}));
vi.mock('../../../../analytics/functions', () => ({
    sendAnalytics: vi.fn()
}));
vi.mock('../../../../base/lib-jitsi-meet', () => ({
    JitsiRecordingConstants: { mode: { STREAM: 'stream' } }
}));

const broadcasts = [ { key: 'key', title: 'Broadcast' } ];

function createDialog() {
    const Dialog = StartLiveStreamDialog as unknown as new (
        props: Pick<IProps, '_googleAPIState' | '_googleProfileEmail' | 'dispatch' | 'navigation'>
            & { t: (key: string) => string; }
    ) => AbstractStartLiveStreamDialog<IProps> & {
        _onUserChanged: (response?: object | null) => Promise<void>;
    };
    const dialog = new Dialog({
        _googleAPIState: 0,
        _googleProfileEmail: '',
        dispatch: vi.fn(),
        navigation: { setOptions: vi.fn() },
        t: key => key
    });

    vi.spyOn(dialog, 'setState').mockImplementation(update => {
        dialog.state = {
            ...dialog.state,
            ...update as IState
        };
    });
    dialog.componentDidMount();

    return dialog;
}

describe('native StartLiveStreamDialog', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        googleApi.getTokens.mockResolvedValue({ accessToken: 'token' });
        googleApi.getYouTubeLiveStreams.mockResolvedValue(broadcasts);
    });

    it('loads broadcasts for the signed-in user', async () => {
        const dialog = createDialog();

        await dialog._onUserChanged({});

        expect(googleApi.getYouTubeLiveStreams).toHaveBeenCalledWith('token');
        expect(dialog.state.broadcasts).toEqual(broadcasts);
        expect(Alert.alert).not.toHaveBeenCalled();
    });

    it('accepts an empty list of broadcasts', async () => {
        const dialog = createDialog();

        googleApi.getYouTubeLiveStreams.mockResolvedValue([]);
        await dialog._onUserChanged({});

        expect(dialog.state.broadcasts).toEqual([]);
        expect(Alert.alert).not.toHaveBeenCalled();
    });

    it.each([
        [ 'rejected', () => Promise.reject(new Error('auth failed')) ],
        [ 'missing', () => Promise.resolve(undefined) ]
    ])('clears the selection when Google tokens are %s', async (_failure, getTokens) => {
        const dialog = createDialog();

        await dialog._onUserChanged({});
        dialog.setState({ streamKey: 'key' });
        googleApi.getYouTubeLiveStreams.mockClear();
        googleApi.getTokens.mockImplementationOnce(getTokens);

        await dialog._onUserChanged({});

        expect(googleApi.getYouTubeLiveStreams).not.toHaveBeenCalled();
        expect(dialog.state.broadcasts).toBeUndefined();
        expect(dialog.state.streamKey).toBeUndefined();
        expect(Alert.alert).toHaveBeenCalledExactlyOnceWith('liveStreaming.unavailableTitle', 'liveStreaming.error');
    });

    it.each([
        [ 'rejected', () => Promise.reject(new Error('api failed')) ],
        [ 'missing', () => Promise.resolve(undefined) ]
    ])('clears the selection when YouTube broadcasts are %s', async (_failure, getBroadcasts) => {
        const dialog = createDialog();

        await dialog._onUserChanged({});
        dialog.setState({ streamKey: 'key' });
        googleApi.getYouTubeLiveStreams.mockImplementationOnce(getBroadcasts);

        await dialog._onUserChanged({});

        expect(dialog.state.broadcasts).toBeUndefined();
        expect(dialog.state.streamKey).toBeUndefined();
        expect(Alert.alert).toHaveBeenCalledExactlyOnceWith('liveStreaming.unavailableTitle', 'liveStreaming.errorAPI');
    });

    it('clears the selection and ignores pending broadcasts on sign-out', async () => {
        const dialog = createDialog();
        const request = Promise.withResolvers<typeof broadcasts>();

        await dialog._onUserChanged({});
        dialog.setState({ streamKey: 'key' });
        googleApi.getYouTubeLiveStreams.mockReturnValue(request.promise);
        const pending = dialog._onUserChanged({});

        await Promise.resolve();
        await dialog._onUserChanged();
        request.resolve(broadcasts);
        await pending;

        expect(dialog.state.broadcasts).toBeUndefined();
        expect(dialog.state.streamKey).toBeUndefined();
        expect(Alert.alert).not.toHaveBeenCalled();
    });

    it('ignores a broadcast failure after unmount', async () => {
        const dialog = createDialog();
        const request = Promise.withResolvers<typeof broadcasts>();

        googleApi.getYouTubeLiveStreams.mockReturnValue(request.promise);
        const pending = dialog._onUserChanged({});

        await Promise.resolve();
        dialog.componentWillUnmount();
        request.reject(new Error('api failed'));
        await pending;

        expect(dialog.setState).not.toHaveBeenCalled();
        expect(Alert.alert).not.toHaveBeenCalled();
    });
});
