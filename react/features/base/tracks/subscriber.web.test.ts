import { AnyAction, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../participants/testMocks';
import { IReduxState } from '../../app/types';
import { MEDIA_TYPE, VIDEO_TYPE } from '../media/constants';
import StateListenerRegistry from '../redux/StateListenerRegistry';

import './subscriber.web';
import { ITrack } from './types';

const mocks = vi.hoisted(() => ({
    getAutoPinSetting: vi.fn(() => false),
    notifyParticipantMuted: vi.fn(),
    notifySharingParticipantsChanged: vi.fn(),
    notifyVideoMutedStatusChanged: vi.fn(),
    updateLargeVideo: vi.fn()
}));

vi.mock('../../../../modules/UI/videolayout/VideoLayout', () => ({
    default: {
        updateLargeVideo: mocks.updateLargeVideo
    }
}));
vi.mock('../../video-layout/functions.any', () => ({
    getAutoPinSetting: mocks.getAutoPinSetting
}));
vi.mock('./functions', () => ({
    isLocalTrackMuted: () => false
}));

interface ITestState {
    'features/base/participants': IReduxState['features/base/participants'];
    'features/base/tracks': ITrack[];
    'features/large-video': {
        participantId?: string;
    };
    unrelated: number;
}

const UNRELATED_ACTION = 'UNRELATED_ACTION';
const SET_TRACKS = 'SET_TRACKS';

const createTrack = (partial: Partial<ITrack>): ITrack => partial as ITrack;

/**
 * Creates a Redux store wired to {@link StateListenerRegistry} for tests.
 *
 * @param {ITrack[]} initialTracks - Initial tracks slice.
 * @param {string} [largeVideoParticipantId] - Participant currently on large video.
 * @returns {Store}
 */
function createTestStore(initialTracks: ITrack[] = [], largeVideoParticipantId?: string) {
    const initialState: ITestState = {
        'features/base/participants': {
            remote: new Map()
        } as unknown as IReduxState['features/base/participants'],
        'features/base/tracks': initialTracks,
        'features/large-video': {
            participantId: largeVideoParticipantId
        },
        unrelated: 0
    };

    const reducer = (state: ITestState = initialState, action: AnyAction): ITestState => {
        switch (action.type) {
        case UNRELATED_ACTION:
            return {
                ...state,
                unrelated: state.unrelated + 1
            };
        case SET_TRACKS:
            return {
                ...state,
                'features/base/tracks': action.tracks
            };
        }

        return state;
    };

    const store = createStore(reducer);

    StateListenerRegistry.subscribe(store);

    return store;
}

describe('base/tracks subscriber.web screenshare listener', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.getAutoPinSetting.mockReturnValue(false);
        vi.stubGlobal('APP', {
            API: {
                notifyParticipantMuted: mocks.notifyParticipantMuted,
                notifySharingParticipantsChanged: mocks.notifySharingParticipantsChanged,
                notifyVideoMutedStatusChanged: mocks.notifyVideoMutedStatusChanged
            }
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('does not re-run the listener on unrelated Redux actions or unchanged screenshare track updates', () => {
        const store = createTestStore([]);

        // Initial evaluation runs once when prevSelection transitions from undefined -> [].
        store.dispatch({ type: UNRELATED_ACTION });

        expect(mocks.getAutoPinSetting).toHaveBeenCalledTimes(1);
        expect(mocks.notifySharingParticipantsChanged).not.toHaveBeenCalled();

        mocks.getAutoPinSetting.mockClear();

        for (let i = 0; i < 5; i++) {
            store.dispatch({ type: UNRELATED_ACTION });
        }

        expect(mocks.getAutoPinSetting).not.toHaveBeenCalled();
        expect(mocks.notifySharingParticipantsChanged).not.toHaveBeenCalled();

        // New tracks array reference (e.g. non-screenshare TRACK_UPDATED) while screensharers stay empty.
        store.dispatch({
            type: SET_TRACKS,
            tracks: [
                createTrack({
                    mediaType: MEDIA_TYPE.AUDIO,
                    muted: false,
                    participantId: 'p1'
                })
            ]
        });

        expect(mocks.getAutoPinSetting).not.toHaveBeenCalled();
        expect(mocks.notifySharingParticipantsChanged).not.toHaveBeenCalled();

        // Start a screenshare, then dispatch a non-screenshare track update (new tracks array, same sharers).
        const desktopTrack = createTrack({
            mediaType: MEDIA_TYPE.VIDEO,
            muted: false,
            participantId: 'p1',
            videoType: VIDEO_TYPE.DESKTOP
        });

        store.dispatch({
            type: SET_TRACKS,
            tracks: [ desktopTrack ]
        });

        expect(mocks.getAutoPinSetting).toHaveBeenCalledTimes(1);
        expect(mocks.notifySharingParticipantsChanged).toHaveBeenCalledWith([ 'p1' ]);

        mocks.getAutoPinSetting.mockClear();
        mocks.notifySharingParticipantsChanged.mockClear();

        store.dispatch({
            type: SET_TRACKS,
            tracks: [
                desktopTrack,
                createTrack({
                    mediaType: MEDIA_TYPE.VIDEO,
                    muted: true,
                    participantId: 'p2',
                    videoType: VIDEO_TYPE.CAMERA
                })
            ]
        });

        expect(mocks.getAutoPinSetting).not.toHaveBeenCalled();
        expect(mocks.notifySharingParticipantsChanged).not.toHaveBeenCalled();
    });

    it('notifies sharing changes on add, mute, unmute, and remove, and auto-pins on large video', () => {
        mocks.getAutoPinSetting.mockReturnValue(true);

        const store = createTestStore([], 'p1');
        const desktopTrack = createTrack({
            mediaType: MEDIA_TYPE.VIDEO,
            muted: false,
            participantId: 'p1',
            videoType: VIDEO_TYPE.DESKTOP
        });

        store.dispatch({ type: UNRELATED_ACTION });
        vi.clearAllMocks();

        // Adding unmuted desktop track for the participant on large video triggers notification and auto-pin.
        store.dispatch({
            type: SET_TRACKS,
            tracks: [ desktopTrack ]
        });

        expect(mocks.updateLargeVideo).toHaveBeenCalledWith('p1', true);
        expect(mocks.notifySharingParticipantsChanged).toHaveBeenCalledWith([ 'p1' ]);

        vi.clearAllMocks();

        // Muting desktop track removes participant from sharing list.
        store.dispatch({
            type: SET_TRACKS,
            tracks: [ { ...desktopTrack, muted: true } ]
        });

        expect(mocks.updateLargeVideo).not.toHaveBeenCalled();
        expect(mocks.notifySharingParticipantsChanged).toHaveBeenCalledWith([]);

        vi.clearAllMocks();

        // Unmuting desktop track restores participant and auto-pins.
        store.dispatch({
            type: SET_TRACKS,
            tracks: [ { ...desktopTrack, muted: false } ]
        });

        expect(mocks.updateLargeVideo).toHaveBeenCalledWith('p1', true);
        expect(mocks.notifySharingParticipantsChanged).toHaveBeenCalledWith([ 'p1' ]);

        vi.clearAllMocks();

        // Removing desktop track notifies empty sharing list.
        store.dispatch({
            type: SET_TRACKS,
            tracks: []
        });

        expect(mocks.updateLargeVideo).not.toHaveBeenCalled();
        expect(mocks.notifySharingParticipantsChanged).toHaveBeenCalledWith([]);
    });

    it('handles an initial evaluation with non-empty screenshare tracks and undefined previousParticipantIDs', () => {
        mocks.getAutoPinSetting.mockReturnValue(true);

        const store = createTestStore([
            createTrack({
                mediaType: MEDIA_TYPE.VIDEO,
                muted: false,
                participantId: 'p1',
                videoType: VIDEO_TYPE.DESKTOP
            })
        ], 'p1');

        store.dispatch({ type: UNRELATED_ACTION });

        expect(mocks.updateLargeVideo).toHaveBeenCalledWith('p1', true);
        expect(mocks.notifySharingParticipantsChanged).toHaveBeenCalledWith([ 'p1' ]);
    });
});
