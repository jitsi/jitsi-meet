import { beforeEach, describe, expect, it, vi } from 'vitest';

import { setRequestingSubtitles } from '../../../subtitles/actions.any';
import { updateRecordingMetadata } from '../../actions';

import AbstractStopRecordingDialog, { IProps } from './AbstractStopRecordingDialog';

vi.mock('../../../analytics/AnalyticsEvents', () => ({
    createRecordingDialogEvent: vi.fn()
}));
vi.mock('../../../analytics/functions', () => ({
    sendAnalytics: vi.fn()
}));
vi.mock('../../../base/lib-jitsi-meet', () => ({
    JitsiRecordingConstants: {
        mode: { FILE: 'file' },
        status: { OFF: 'off', ON: 'on', PENDING: 'pending' }
    }
}));
vi.mock('../../../base/media/actions', () => ({
    setVideoMuted: vi.fn()
}));
vi.mock('../../../subtitles/actions.any', () => ({
    setRequestingSubtitles: vi.fn(() => ({ type: 'SET_REQUESTING_SUBTITLES' }))
}));
vi.mock('../../../transcribing/functions', () => ({
    isRecorderTranscriptionsRunning: vi.fn()
}));
vi.mock('../../actions', () => ({
    setStopRecordingIntent: vi.fn(() => ({ type: 'SET_STOP_RECORDING_INTENT' })),
    stopLocalVideoRecording: vi.fn(() => ({ type: 'STOP_LOCAL_RECORDING' })),
    updateRecordingMetadata: vi.fn(changes => ({ type: 'UPDATE_RECORDING_METADATA', changes }))
}));
vi.mock('../../functions', () => ({
    getActiveSession: vi.fn()
}));
vi.mock('./LocalRecordingManager', () => ({
    default: { isRecordingLocally: vi.fn() }
}));

const submit = (props: Partial<IProps>) => {
    const dispatch = vi.fn();
    const setMetadata = vi.fn();
    const dialog = new AbstractStopRecordingDialog({
        _conference: { getMetadataHandler: () => ({ setMetadata }), stopRecording: vi.fn() },
        _displaySubtitles: false,
        _localRecording: false,
        _subtitlesLanguage: null,
        _transcriptionRunning: false,
        dispatch,
        stopMode: 'recording',
        ...props
    } as unknown as IProps);

    dialog._onSubmit();

    return setMetadata;
};

describe('AbstractStopRecordingDialog', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('only changes isRecordingRequested when stopping the file recording', () => {
        submit({ _fileRecordingSession: { id: 'session' } as IProps['_fileRecordingSession'] });

        expect(updateRecordingMetadata).toHaveBeenCalledExactlyOnceWith({ isRecordingRequested: false });
    });

    it('does not write metadata when stopping a local recording', () => {
        const setMetadata = submit({ _localRecording: true });

        expect(updateRecordingMetadata).not.toHaveBeenCalled();
        expect(setMetadata).not.toHaveBeenCalled();
    });

    it('only changes isTranscribingEnabled when stopping the transcription while a recording runs', () => {
        submit({
            _fileRecordingSession: { id: 'session' } as IProps['_fileRecordingSession'],
            _transcriptionRunning: true,
            stopMode: 'transcription'
        });

        expect(setRequestingSubtitles).toHaveBeenCalledWith(false, false, null, true, false, true);
        expect(updateRecordingMetadata).toHaveBeenCalledExactlyOnceWith({ isTranscribingEnabled: false });
    });

    it('clears isTranscribingEnabled itself when stopping the transcription with no recording', () => {
        submit({ _transcriptionRunning: true, stopMode: 'transcription' });

        expect(setRequestingSubtitles).toHaveBeenCalledWith(false, false, null, true, false, true);
        expect(updateRecordingMetadata).toHaveBeenCalledExactlyOnceWith({ isTranscribingEnabled: false });
    });

    it('clears isTranscribingEnabled when the captions are shown and there is no recording', () => {
        submit({
            _displaySubtitles: true,
            _subtitlesLanguage: 'en',
            _transcriptionRunning: true,
            stopMode: 'transcription'
        });

        expect(setRequestingSubtitles).toHaveBeenCalledWith(true, true, 'en', true, false, true);
        expect(updateRecordingMetadata).toHaveBeenCalledExactlyOnceWith({ isTranscribingEnabled: false });
    });
});
