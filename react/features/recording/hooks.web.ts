import { useSelector } from 'react-redux';

import { IReduxState } from '../app/types';
import { MEET_FEATURES } from '../base/jwt/constants';
import { isJwtFeatureEnabled } from '../base/jwt/functions';
import { isInBreakoutRoom } from '../breakout-rooms/functions';

import LiveStreamButton from './components/LiveStream/web/LiveStreamButton';
import RecordButton from './components/Recording/web/RecordButton';
import { getRecordButtonProps, isLiveStreamingButtonVisible } from './functions';


const recording = {
    key: 'recording',
    Content: RecordButton,
    group: 2
};

const livestreaming = {
    key: 'livestreaming',
    Content: LiveStreamButton,
    group: 2
};

/**
 * A hook that returns the recording button if it is enabled and undefined otherwise.
 *
 *  @returns {Object | undefined}
 */
export function useRecordingButton() {
    // Select only the flag: getRecordButtonProps returns a new object on every call, which would re-render the
    // toolbox on every redux action.
    const recordingButtonVisible = useSelector((state: IReduxState) => getRecordButtonProps(state).visible);
    const toolbarButtons = useSelector((state: IReduxState) => state['features/toolbox'].toolbarButtons);

    if (toolbarButtons?.includes('recording') && recordingButtonVisible) {
        return recording;
    }

}

/**
 * A hook that returns the livestreaming button if it is enabled and undefined otherwise.
 *
 *  @returns {Object | undefined}
 */
export function useLiveStreamingButton() {
    const toolbarButtons = useSelector((state: IReduxState) => state['features/toolbox'].toolbarButtons);
    // Read the flag from the config: getLiveStreaming builds a new object, a RegExp and sanitized URLs on every
    // call, and a new object would re-render the toolbox on every redux action.
    const liveStreamingEnabled = useSelector((state: IReduxState) =>
        Boolean(state['features/base/config'].liveStreaming?.enabled));
    const liveStreamingAllowed = useSelector((state: IReduxState) =>
        isJwtFeatureEnabled(state, MEET_FEATURES.LIVESTREAMING, false));
    const _isInBreakoutRoom = useSelector(isInBreakoutRoom);

    if (toolbarButtons?.includes('recording')
            && isLiveStreamingButtonVisible({
                liveStreamingAllowed,
                liveStreamingEnabled,
                isInBreakoutRoom: _isInBreakoutRoom
            })) {
        return livestreaming;
    }
}
