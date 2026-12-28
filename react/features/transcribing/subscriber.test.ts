import { createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import StateListenerRegistry from '../base/redux/StateListenerRegistry';
import { isLiveStreamingRunning, isRecordingRunning } from '../recording/functions';
import { maybeNotifyRecordingStart, maybeNotifyRecordingStop } from '../recording/middleware';

import './subscriber';

vi.mock('../base/jwt/functions', () => ({}));
vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiRecordingConstants: {
        mode: {
            FILE: 'file',
            STREAM: 'stream'
        },
        status: {
            OFF: 'off',
            ON: 'on',
            PENDING: 'pending'
        }
    }
}));
vi.mock('../recording/functions', () => ({
    isLiveStreamingRunning: vi.fn(),
    isRecordingRunning: vi.fn()
}));
vi.mock('../recording/middleware', () => ({
    maybeNotifyRecordingStart: vi.fn(),
    maybeNotifyRecordingStop: vi.fn()
}));

interface IStateOptions {
    recorderTranscriptions?: boolean;
    sessionDatas?: Array<{ mode: string; status: string; }>;
    transcribing?: boolean;
}

const createState = ({ recorderTranscriptions = false, sessionDatas = [], transcribing = false }: IStateOptions) => {
    return {
        'features/base/conference': { metadata: { recording: { isTranscribingEnabled: recorderTranscriptions } } },
        'features/recording': { sessionDatas },
        'features/transcribing': { isTranscribing: transcribing }
    };
};

describe('transcribing/subscriber', () => {
    const notifyRecordingStatusChanged = vi.fn();
    const notifyTranscribingStatusChanged = vi.fn();

    // Goes through the real registry, so the listeners run only for actual changes.
    const createApp = (initial: IStateOptions = {}) => {
        const store = createStore((state: any, action: any) => action.state ?? state, createState(initial) as any);

        StateListenerRegistry.subscribe(store);

        const update = (options: IStateOptions) => store.dispatch({
            state: createState(options),
            type: 'UPDATE'
        } as any);

        update(initial);

        return update;
    };

    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(isLiveStreamingRunning).mockReturnValue(false);
        vi.mocked(isRecordingRunning).mockReturnValue(false);
        vi.stubGlobal('APP', {
            API: {
                notifyRecordingStatusChanged,
                notifyTranscribingStatusChanged
            }
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it.each([ true, false ])('does not notify about the initial state when transcribing is %s', transcribing => {
        createApp({
            recorderTranscriptions: transcribing,
            transcribing
        });

        expect(notifyTranscribingStatusChanged).not.toHaveBeenCalled();
        expect(notifyRecordingStatusChanged).not.toHaveBeenCalled();
        expect(maybeNotifyRecordingStart).not.toHaveBeenCalled();
        expect(maybeNotifyRecordingStop).not.toHaveBeenCalled();
    });

    describe('recorder transcriptions', () => {
        it('coordinates the start and the stop with the recording', () => {
            const update = createApp();

            update({
                recorderTranscriptions: true,
                transcribing: true
            });
            expect(maybeNotifyRecordingStart).toHaveBeenCalledTimes(1);
            expect(maybeNotifyRecordingStop).not.toHaveBeenCalled();

            update({
                recorderTranscriptions: true,
                transcribing: false
            });
            expect(maybeNotifyRecordingStart).toHaveBeenCalledTimes(1);
            expect(maybeNotifyRecordingStop).toHaveBeenCalledTimes(1);
        });

        it('does not announce a transcriber which only provides subtitles', () => {
            createApp()({ transcribing: true });

            expect(maybeNotifyRecordingStart).not.toHaveBeenCalled();
            expect(notifyTranscribingStatusChanged).toHaveBeenCalledExactlyOnceWith(true);
        });
    });

    describe('external API', () => {
        it('notifies once for every change', () => {
            const update = createApp();

            update({ transcribing: true });
            update({ transcribing: true });
            update({ transcribing: false });

            expect(notifyTranscribingStatusChanged.mock.calls).toStrictEqual([ [ true ], [ false ] ]);
        });

        it.each([
            [ 'nothing', false, false, false, 'stream' ],
            [ 'a recording', true, false, true, 'file' ],
            [ 'a live stream', false, true, true, 'stream' ],
            [ 'a recording and a live stream', true, true, true, 'file' ]
        ])('reports the recording status while %s is running', (_, recording, streaming, on, mode) => {
            vi.mocked(isRecordingRunning).mockReturnValue(recording);
            vi.mocked(isLiveStreamingRunning).mockReturnValue(streaming);

            createApp()({ transcribing: true });

            expect(notifyRecordingStatusChanged).toHaveBeenCalledExactlyOnceWith(on, mode, undefined, true);
        });

        it.each([
            [ 'file', 'on', 0 ],
            [ 'file', 'pending', 0 ],
            [ 'file', 'off', 1 ],
            [ 'stream', 'on', 1 ]
        ])('leaves the recording status to an active file session (%s, %s)', (mode, status, times) => {
            createApp()({
                sessionDatas: [ {
                    mode,
                    status
                } ],
                transcribing: true
            });

            expect(notifyRecordingStatusChanged).toHaveBeenCalledTimes(times);
            expect(notifyTranscribingStatusChanged).toHaveBeenCalledExactlyOnceWith(true);
        });

        it('is not required', () => {
            vi.stubGlobal('APP', undefined);

            createApp()({
                recorderTranscriptions: true,
                transcribing: true
            });

            expect(maybeNotifyRecordingStart).toHaveBeenCalledTimes(1);
            expect(notifyTranscribingStatusChanged).not.toHaveBeenCalled();
        });
    });
});
