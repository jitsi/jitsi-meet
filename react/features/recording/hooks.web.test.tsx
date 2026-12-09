// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderHookWithStore, unmountRenderedHooks } from '../base/redux/testUtils.web';

import { useLiveStreamingButton, useRecordingButton } from './hooks.web';

interface ITestState {
    'features/base/config': {
        liveStreaming?: {
            enabled?: boolean;
            validatorRegExpString?: string;
        };
    };
    'features/toolbox': {
        toolbarButtons: string[];
    };
    recordButtonVisible: boolean;
}

// Like the real one, it returns a new object on every call.
vi.mock('./functions', () => ({
    getRecordButtonProps: (state: ITestState) => ({
        disabled: false,
        tooltip: 'dialog.startRecording',
        visible: state.recordButtonVisible
    }),
    isLiveStreamingButtonVisible: ({ liveStreamingEnabled }: { liveStreamingEnabled: boolean; }) => liveStreamingEnabled
}));
vi.mock('./components/LiveStream/web/LiveStreamButton', () => ({ default: 'LiveStreamButton' }));
vi.mock('./components/Recording/web/RecordButton', () => ({ default: 'RecordButton' }));
vi.mock('../base/jwt/functions', () => ({ isJwtFeatureEnabled: () => true }));
vi.mock('../breakout-rooms/functions', () => ({ isInBreakoutRoom: () => false }));

const INITIAL_STATE: ITestState = {
    'features/base/config': {
        liveStreaming: {
            enabled: true
        }
    },
    'features/toolbox': {
        toolbarButtons: [ 'recording' ]
    },
    recordButtonVisible: true
};

afterEach(unmountRenderedHooks);

describe('useRecordingButton', () => {
    it('does not render again on an action which changes nothing for the button', () => {
        const { dispatchUnrelatedActions, result } = renderHookWithStore(useRecordingButton, INITIAL_STATE);

        expect(result.value).toMatchObject({ key: 'recording' });

        const { renders } = result;

        dispatchUnrelatedActions();

        expect(result.renders).toBe(renders);
    });

    it('still hides the button when it is no longer visible', () => {
        const { result, updateState } = renderHookWithStore(useRecordingButton, INITIAL_STATE);

        updateState({ recordButtonVisible: false });

        expect(result.value).toBeUndefined();
    });
});

describe('useLiveStreamingButton', () => {
    it('does not render again on an action which changes nothing for the button', () => {
        const { dispatchUnrelatedActions, result } = renderHookWithStore(useLiveStreamingButton, INITIAL_STATE);

        expect(result.value).toMatchObject({ key: 'livestreaming' });

        const { renders } = result;

        dispatchUnrelatedActions();

        expect(result.renders).toBe(renders);
    });

    it('still hides the button when live streaming is disabled', () => {
        const { result, updateState } = renderHookWithStore(useLiveStreamingButton, INITIAL_STATE);

        updateState({ 'features/base/config': { liveStreaming: { enabled: false } } });

        expect(result.value).toBeUndefined();
    });

    it('does not throw when the config has an invalid validatorRegExpString', () => {
        const { result } = renderHookWithStore(useLiveStreamingButton, {
            ...INITIAL_STATE,
            'features/base/config': {
                liveStreaming: {
                    enabled: true,
                    validatorRegExpString: '('
                }
            }
        });

        expect(result.value).toMatchObject({ key: 'livestreaming' });
    });
});
