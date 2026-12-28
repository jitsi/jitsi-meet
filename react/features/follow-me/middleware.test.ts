import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
    mockAddStageParticipant,
    mockGetCurrentConference,
    mockGetParticipantById,
    mockGetPinnedActiveParticipants,
    mockGetPinnedParticipant,
    mockIsFollowMeActive,
    mockPinParticipant,
    mockSetFilmstripVisible,
    mockSetFollowMeMaxStageParticipants,
    mockSetFollowMeModerator,
    mockSetFollowMeState,
    mockSetTileView,
    mockTogglePinStageParticipant
} = vi.hoisted(() => ({
    mockAddStageParticipant: vi.fn((id: string) => ({ type: 'ADD_STAGE_PARTICIPANT', id })),
    mockGetCurrentConference: vi.fn(),
    mockGetParticipantById: vi.fn(),
    mockGetPinnedActiveParticipants: vi.fn(() => []),
    mockGetPinnedParticipant: vi.fn(() => undefined),
    mockIsFollowMeActive: vi.fn(() => false),
    mockPinParticipant: vi.fn((id: string | null) => ({ type: 'PIN_PARTICIPANT', id })),
    mockSetFilmstripVisible: vi.fn((visible: boolean) => ({ type: 'SET_FILMSTRIP_VISIBLE', visible })),
    mockSetFollowMeMaxStageParticipants: vi.fn((max?: number) => ({ type: 'SET_FOLLOW_ME_MAX_STAGE', max })),
    mockSetFollowMeModerator: vi.fn((id?: string, recorder?: boolean) => ({
        type: 'SET_FOLLOW_ME_MODERATOR',
        id,
        recorder
    })),
    mockSetFollowMeState: vi.fn((state: any) => ({ type: 'SET_FOLLOW_ME_STATE', state })),
    mockSetTileView: vi.fn((enabled: boolean) => ({ type: 'SET_TILE_VIEW', enabled })),
    mockTogglePinStageParticipant: vi.fn((id: string) => ({ type: 'TOGGLE_PIN_STAGE', id }))
}));

vi.mock('../base/conference/functions', () => ({
    getCurrentConference: mockGetCurrentConference
}));

vi.mock('../base/participants/actions', () => ({
    pinParticipant: mockPinParticipant
}));

vi.mock('../base/participants/functions', () => ({
    getParticipantById: mockGetParticipantById,
    getPinnedParticipant: mockGetPinnedParticipant
}));

vi.mock('../filmstrip/actions', () => ({
    addStageParticipant: mockAddStageParticipant,
    setFilmstripVisible: mockSetFilmstripVisible,
    togglePinStageParticipant: mockTogglePinStageParticipant
}));

vi.mock('../filmstrip/functions', () => ({
    getPinnedActiveParticipants: mockGetPinnedActiveParticipants
}));

vi.mock('../video-layout/actions.any', () => ({
    setTileView: mockSetTileView
}));

vi.mock('./actions', () => ({
    setFollowMeMaxStageParticipants: mockSetFollowMeMaxStageParticipants,
    setFollowMeModerator: mockSetFollowMeModerator,
    setFollowMeState: mockSetFollowMeState
}));

vi.mock('./functions', async importOriginal => {
    const actual = await importOriginal<typeof import('./functions')>();

    return {
        ...actual,
        isFollowMeActive: mockIsFollowMeActive
    };
});

vi.mock('./subscriber', () => ({}));

import { CONFERENCE_JOIN_IN_PROGRESS, CONFERENCE_LEFT } from '../base/conference/actionTypes';
import { PARTICIPANT_LEFT } from '../base/participants/actionTypes';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';

import { FOLLOW_ME_COMMAND } from './constants';
import './middleware';

const middleware = MiddlewareRegistry._elements[MiddlewareRegistry._elements.length - 1];

const createStore = (initialState: Record<string, any> = {}) => {
    let state = {
        'features/base/conference': {},
        'features/base/config': {},
        'features/etherpad': { editing: false },
        'features/follow-me': {},
        ...initialState
    };
    const dispatched: Array<any> = [];
    const passedToNext: Array<any> = [];

    const store = {
        dispatch: vi.fn((action: any) => {
            dispatched.push(action);

            return action;
        }),
        getState: () => state,
        setState: (next: Record<string, any>) => {
            state = { ...state, ...next };
        }
    };

    const run = (action: any) => middleware(store as any)(a => {
        passedToNext.push(a);

        return a;
    })(action);

    return { dispatched, passedToNext, run, store };
};

describe('follow-me middleware', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockIsFollowMeActive.mockReturnValue(false);
        mockGetPinnedParticipant.mockReturnValue(undefined);
        mockGetPinnedActiveParticipants.mockReturnValue([]);
    });

    it('registers FOLLOW_ME_COMMAND listener on CONFERENCE_JOIN_IN_PROGRESS and applies moderator state', () => {
        let listener: ((cmd: any, id: string) => void) | undefined;
        const conference = {
            addCommandListener: vi.fn((cmd: string, cb: any) => {
                if (cmd === FOLLOW_ME_COMMAND) {
                    listener = cb;
                }
            })
        };

        mockGetCurrentConference.mockReturnValue(conference);
        mockGetParticipantById.mockReturnValue({ id: 'mod-1', local: false, role: 'moderator' });

        const { dispatched, passedToNext, run } = createStore();
        const joinAction = { type: CONFERENCE_JOIN_IN_PROGRESS, conference };

        run(joinAction);
        expect(passedToNext).toContainEqual(joinAction);
        expect(conference.addCommandListener).toHaveBeenCalledWith(FOLLOW_ME_COMMAND, expect.any(Function));

        listener?.({
            attributes: {
                filmstripVisible: 'false',
                nextOnStage: 'p2',
                tileViewEnabled: 'true'
            }
        }, 'mod-1');

        expect(dispatched).toContainEqual({ type: 'SET_FOLLOW_ME_MODERATOR', id: 'mod-1', recorder: undefined });
        expect(dispatched).toContainEqual({
            type: 'SET_FOLLOW_ME_STATE',
            state: {
                filmstripVisible: 'false',
                nextOnStage: 'p2',
                tileViewEnabled: 'true'
            }
        });
        expect(dispatched).toContainEqual({ type: 'SET_FILMSTRIP_VISIBLE', visible: false });
        expect(dispatched).toContainEqual({ type: 'SET_TILE_VIEW', enabled: true });
        expect(dispatched).toContainEqual({ type: 'PIN_PARTICIPANT', id: 'p2' });
    });

    it('ignores commands from local participant, non-moderator, or recorder-only when not recorder', () => {
        let listener: ((cmd: any, id: string) => void) | undefined;
        const conference = {
            addCommandListener: vi.fn((_cmd: string, cb: any) => {
                listener = cb;
            })
        };

        mockGetCurrentConference.mockReturnValue(conference);
        const { dispatched, run } = createStore();

        run({ type: CONFERENCE_JOIN_IN_PROGRESS, conference });

        mockGetParticipantById.mockReturnValue({ id: 'local', local: true, role: 'moderator' });
        listener?.({ attributes: { tileViewEnabled: 'true' } }, 'local');

        mockGetParticipantById.mockReturnValue({ id: 'p2', local: false, role: 'participant' });
        listener?.({ attributes: { tileViewEnabled: 'true' } }, 'p2');

        mockGetParticipantById.mockReturnValue({ id: 'mod-1', local: false, role: 'moderator' });
        listener?.({ attributes: { recorder: 'true', tileViewEnabled: 'true' } }, 'mod-1');

        // Only SET_FOLLOW_ME_MODERATOR could fire before recorder check? Wait: recorder check is after off,
        // and setFollowMeState/setTileView must NOT be dispatched.
        expect(mockSetFollowMeState).not.toHaveBeenCalled();
        expect(mockSetTileView).not.toHaveBeenCalled();
        expect(dispatched.some(a => a.type === 'SET_FOLLOW_ME_STATE')).toBe(false);
    });

    it('turns off follow-me on attributes.off without setting follow-me state', () => {
        let listener: ((cmd: any, id: string) => void) | undefined;
        const conference = {
            addCommandListener: vi.fn((_cmd: string, cb: any) => {
                listener = cb;
            })
        };

        mockGetCurrentConference.mockReturnValue(conference);
        mockGetParticipantById.mockReturnValue({ id: 'mod-1', local: false, role: 'moderator' });
        mockIsFollowMeActive.mockReturnValue(true);

        const { dispatched, run } = createStore();

        run({ type: CONFERENCE_JOIN_IN_PROGRESS, conference });
        listener?.({ attributes: { off: 'true' } }, 'mod-1');

        expect(dispatched).toContainEqual({ type: 'SET_FOLLOW_ME_MODERATOR', id: undefined, recorder: undefined });
        expect(mockSetFollowMeState).not.toHaveBeenCalled();
    });

    it('updates maxStageParticipants for valid values and clears when removed', () => {
        let listener: ((cmd: any, id: string) => void) | undefined;
        const conference = {
            addCommandListener: vi.fn((_cmd: string, cb: any) => {
                listener = cb;
            })
        };

        mockGetCurrentConference.mockReturnValue(conference);
        mockGetParticipantById.mockReturnValue({ id: 'mod-1', local: false, role: 'moderator' });
        mockIsFollowMeActive.mockReturnValue(true);

        const { dispatched, run, store } = createStore({
            'features/follow-me': { moderator: 'mod-1', state: {} }
        });

        run({ type: CONFERENCE_JOIN_IN_PROGRESS, conference });
        listener?.({ attributes: { maxStageParticipants: '4' } }, 'mod-1');

        expect(dispatched).toContainEqual({ type: 'SET_FOLLOW_ME_MAX_STAGE', max: 4 });

        store.setState({
            'features/follow-me': {
                maxStageParticipants: 4,
                moderator: 'mod-1',
                state: { maxStageParticipants: '4' }
            }
        });
        listener?.({ attributes: {} }, 'mod-1');

        expect(dispatched).toContainEqual({ type: 'SET_FOLLOW_ME_MAX_STAGE', max: undefined });
    });

    it('clears follow-me moderator when the moderator leaves or conference leaves', () => {
        const conference = { id: 'conf-1' };

        mockGetCurrentConference.mockReturnValue(conference);
        mockIsFollowMeActive.mockReturnValue(true);

        const { dispatched, run } = createStore({
            'features/follow-me': { moderator: 'mod-1' }
        });

        run({ type: PARTICIPANT_LEFT, participant: { id: 'other' } });
        expect(mockSetFollowMeModerator).not.toHaveBeenCalled();

        run({ type: PARTICIPANT_LEFT, participant: { id: 'mod-1' } });
        expect(dispatched).toContainEqual({ type: 'SET_FOLLOW_ME_MODERATOR', id: undefined, recorder: undefined });

        vi.clearAllMocks();
        run({ type: CONFERENCE_LEFT, conference });
        expect(mockSetFollowMeModerator).toHaveBeenCalledTimes(1);
    });
});
