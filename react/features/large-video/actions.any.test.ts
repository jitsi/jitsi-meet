import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { isStageFilmstripAvailable } from '../filmstrip/functions';
import { getAutoPinSetting } from '../video-layout/functions';

import { SELECT_LARGE_VIDEO_PARTICIPANT } from './actionTypes';
import { selectParticipantInLargeVideo } from './actions.any';

vi.mock('../base/conference/functions', () => ({ getCurrentConference: vi.fn() }));
vi.mock('../base/i18n/i18next', () => ({ default: { t: (key: string) => key } }));
vi.mock('../base/tracks/functions.any', () => ({
    getScreenShareTrack: (tracks: any[], id: string) =>
        tracks.find(track => track.participantId === id && track.videoType === 'desktop'),
    isLocalTrackMuted: () => false
}));
vi.mock('../chat/functions', () => ({}));
vi.mock('../filmstrip/functions', () => ({ isStageFilmstripAvailable: vi.fn() }));
vi.mock('../invite/functions', () => ({}));
vi.mock('../share-room/actions', () => ({}));
vi.mock('../video-layout/functions', () => ({ getAutoPinSetting: vi.fn() }));
vi.mock('../visitors/functions', () => ({}));

interface IStateOptions {
    current?: string;
    dominantSpeaker?: string;
    editing?: boolean;
    local?: object | null;
    localScreenShare?: { id: string; };
    pinnedParticipant?: string;
    remote?: Array<{ botType?: string; id: string; }>;
    remoteScreenShares?: string[];
    tracks?: object[];
}

const select = ({
    current,
    dominantSpeaker,
    editing = false,
    local = {
        id: 'local',
        local: true
    },
    localScreenShare,
    pinnedParticipant,
    remote = [],
    remoteScreenShares,
    tracks = []
}: IStateOptions, participant?: string) => {
    const dispatch = vi.fn();

    selectParticipantInLargeVideo(participant)(dispatch, () => ({
        'features/base/participants': {
            dominantSpeaker,
            local,
            localScreenShare,
            pinnedParticipant,
            remote: new Map(remote.map(p => [ p.id, p ]))
        },
        'features/base/tracks': tracks,
        'features/etherpad': { editing },
        'features/large-video': { participantId: current },
        'features/video-layout': { remoteScreenShares }
    }) as unknown as IReduxState);

    return dispatch;
};

const expectSelected = (dispatch: ReturnType<typeof select>, participantId?: string) =>
    expect(dispatch).toHaveBeenCalledExactlyOnceWith({
        participantId,
        type: SELECT_LARGE_VIDEO_PARTICIPANT
    });

const alice = { id: 'alice' };
const bob = { id: 'bob' };
const videoTrack = (participantId: string, overrides = {}) => ({
    local: false,
    mediaType: 'video',
    participantId,
    ...overrides
});

describe('selectParticipantInLargeVideo', () => {
    beforeEach(() => {
        vi.mocked(isStageFilmstripAvailable).mockReturnValue(false);
        vi.mocked(getAutoPinSetting).mockReturnValue('remote-only');
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    it('selects the requested participant over any elected one', () => {
        expectSelected(select({
            pinnedParticipant: 'alice',
            remote: [ alice, bob ]
        }, 'bob'), 'bob');
    });

    it('does nothing when the stage filmstrip handles the stage', () => {
        vi.mocked(isStageFilmstripAvailable).mockImplementation((_state, minParticipants) => minParticipants === 2);

        expect(select({}, 'bob')).not.toHaveBeenCalled();
    });

    it('keeps the document which is being edited open', () => {
        expect(select({ editing: true }, 'bob')).not.toHaveBeenCalled();
    });

    it('does not select the current participant again', () => {
        expect(select({ current: 'bob' }, 'bob')).not.toHaveBeenCalled();
    });

    it('selects the latest screen share again even when it is already on stage', () => {
        const remoteScreenShares = [ 'share-1', 'share-2' ];

        expectSelected(select({
            current: 'share-2',
            remoteScreenShares
        }, 'share-2'), 'share-2');
        expect(select({
            current: 'share-1',
            remoteScreenShares
        }, 'share-1')).not.toHaveBeenCalled();
    });

    describe('election order', () => {
        // Every candidate is present, so dropping them one by one reveals the next in line.
        const everyone: IStateOptions = {
            dominantSpeaker: 'alice',
            localScreenShare: { id: 'local-share' },
            pinnedParticipant: 'bob',
            remote: [ alice, bob, { id: 'carol' }, { id: 'dave' } ],
            remoteScreenShares: [ 'share-1', 'share-2' ],
            tracks: [ videoTrack('carol') ]
        };
        const withoutPin = {
            ...everyone,
            pinnedParticipant: undefined
        };
        const withoutShares = {
            ...withoutPin,
            remoteScreenShares: []
        };
        const withoutSpeaker = {
            ...withoutShares,
            dominantSpeaker: undefined
        };

        it.each([
            [ 'the pinned participant', everyone, 'bob' ],
            [ 'the latest remote screen share', withoutPin, 'share-2' ],
            [ 'the dominant speaker', withoutShares, 'alice' ],
            [ 'the participant with the latest video track', withoutSpeaker, 'carol' ],
            [ 'the participant who joined last', {
                ...withoutSpeaker,
                tracks: []
            }, 'dave' ],
            [ 'the local participant', {}, 'local' ]
        ])('elects %s', (_, options, expected) => {
            expectSelected(select(options), expected);
        });

        it.each([
            [ true, 'local-share' ],
            [ 'remote-only', 'share-2' ],
            [ false, 'alice' ]
        ])('respects the auto pin setting %j for screen shares', (setting, expected) => {
            vi.mocked(getAutoPinSetting).mockReturnValue(setting as any);

            expectSelected(select(withoutPin), expected);
        });
    });

    it('elects the screen share of the dominant speaker when screen shares are not pinned', () => {
        vi.mocked(getAutoPinSetting).mockReturnValue(false as any);

        expectSelected(select({
            dominantSpeaker: 'alice',
            remote: [ alice, { id: 'alice-v1' } ],
            tracks: [ videoTrack('alice', {
                jitsiTrack: { getSourceName: () => 'alice-v1' },
                videoType: 'desktop'
            }) ]
        }), 'alice-v1');
    });

    it('does not elect the local participant as dominant speaker while others are present', () => {
        expectSelected(select({
            dominantSpeaker: 'local',
            remote: [ alice ]
        }), 'alice');
    });

    it('ignores tracks which are local, not video or without a known participant', () => {
        expectSelected(select({
            remote: [ alice, bob ],
            tracks: [
                videoTrack('alice'),
                videoTrack('bob', { mediaType: 'audio' }),
                videoTrack('gone'),
                videoTrack('local', { local: true })
            ]
        }), 'alice');
    });

    it('elects a bot only through its video', () => {
        const bot = {
            botType: 'poltergeist',
            id: 'bot'
        };

        expectSelected(select({ remote: [ alice, bot ] }), 'alice');
        expectSelected(select({ remote: [ bot ] }), 'local');
        expectSelected(select({
            remote: [ alice, bot ],
            tracks: [ videoTrack('bot') ]
        }), 'bot');
    });

    it('clears the stage when there is nobody to elect', () => {
        expectSelected(select({
            current: 'gone',
            local: null
        }), undefined);
    });
});
