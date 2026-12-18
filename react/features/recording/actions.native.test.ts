import { beforeEach, describe, expect, it, vi } from 'vitest';

import { screen } from '../mobile/navigation/routes';

import { openRecordingTranscriptionDialog } from './actions.native';

const { navigate } = vi.hoisted(() => {
    return {
        navigate: vi.fn()
    };
});

vi.mock('../mobile/navigation/components/conference/ConferenceNavigationContainerRef', () => {
    return {
        navigate
    };
});
vi.mock('../base/dialog/actions', () => {
    return {
        openSheet: vi.fn()
    };
});
vi.mock('./actions.any', () => {
    return {
        showStartRecordingNotificationWithCallback: vi.fn()
    };
});
vi.mock('./components/Recording/native/HighlightDialog', () => {
    return {
        default: () => null
    };
});

describe('openRecordingTranscriptionDialog', () => {
    beforeEach(() => {
        navigate.mockClear();
    });

    it('navigates to the recording screen instead of opening a dialog', () => {
        openRecordingTranscriptionDialog()();

        expect(navigate).toHaveBeenCalledTimes(1);
        expect(navigate).toHaveBeenCalledWith(screen.conference.recording, undefined);
    });

    it('passes the screen parameters to the navigator', () => {
        openRecordingTranscriptionDialog({ recordAudioAndVideo: false })();

        expect(navigate).toHaveBeenCalledWith(screen.conference.recording, { recordAudioAndVideo: false });
    });
});
