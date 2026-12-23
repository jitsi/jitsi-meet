import { isEqual } from 'lodash-es';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { getParticipantCount, isLocalParticipantModerator } from '../base/participants/functions';

import { FOLLOW_ME_COMMAND } from './constants';
import './subscriber';

const { registeredListeners } = vi.hoisted(() => ({
    registeredListeners: [] as Array<{ listener: Function; options?: { deepEquals?: boolean; }; selector: Function; }>
}));

vi.mock('../base/redux/StateListenerRegistry', () => ({
    default: {
        register: (selector: Function, listener: Function, options?: { deepEquals?: boolean; }) => {
            registeredListeners.push({
                listener,
                options,
                selector
            });
        }
    }
}));
vi.mock('../base/flags/functions', () => ({ getFeatureFlag: () => true }));
vi.mock('../base/participants/actions', () => ({ pinParticipant: vi.fn() }));
vi.mock('../base/participants/functions', () => ({
    getParticipantCount: vi.fn(),
    getPinnedParticipant: vi.fn(),
    isLocalParticipantModerator: vi.fn()
}));
vi.mock('../filmstrip/functions', () => ({
    getPinnedActiveParticipants: vi.fn(() => []),
    isStageFilmstripEnabled: vi.fn(() => false),
    isTileViewModeDisabled: vi.fn(() => false)
}));
vi.mock('../shared-video/functions', () => ({ isVideoPlaying: () => false }));
vi.mock('../video-quality/functions', () => ({}));
vi.mock('../video-quality/selector', () => ({}));

const createConference = () => {
    return {
        sendCommand: vi.fn(),
        sendCommandOnce: vi.fn()
    };
};

const createState = (followMeEnabled: boolean, conferenceState: {
    conference?: ReturnType<typeof createConference>;
    joining?: ReturnType<typeof createConference>;
}) => {
    return {
        'features/base/conference': conferenceState,
        'features/base/config': {},
        'features/etherpad': { editing: false },
        'features/filmstrip': { visible: true },
        'features/follow-me': { followMeEnabled },
        'features/base/settings': {},
        'features/video-layout': {}
    } as unknown as IReduxState;
};

describe('follow-me subscriber', () => {
    let prevSelections: Map<unknown, unknown>;

    beforeEach(() => {
        prevSelections = new Map();
        vi.mocked(getParticipantCount).mockReset().mockReturnValue(2);
        vi.mocked(isLocalParticipantModerator).mockReset().mockReturnValue(true);
    });

    const run = (state: IReduxState) => {
        for (const registration of registeredListeners) {
            const selection = registration.selector(state);

            if (!prevSelections.has(registration)) {
                prevSelections.set(registration, selection);
                continue;
            }

            const prev = prevSelections.get(registration);
            const changed = registration.options?.deepEquals ? !isEqual(prev, selection) : prev !== selection;

            if (changed) {
                prevSelections.set(registration, selection);
                registration.listener(selection, { getState: () => state }, prev);
            }
        }
    };

    it('sends the new layout when the displayed tile view changes', () => {
        const conference = createConference();
        const state = createState(true, { conference });

        run(state);
        vi.mocked(getParticipantCount).mockReturnValue(3);
        run(state);

        expect(conference.sendCommand).toHaveBeenCalledTimes(1);
        expect(conference.sendCommand).toHaveBeenCalledWith(FOLLOW_ME_COMMAND, {
            attributes: expect.objectContaining({ tileViewEnabled: true })
        });

        vi.mocked(getParticipantCount).mockReturnValue(2);
        run(state);

        expect(conference.sendCommand).toHaveBeenCalledTimes(2);
        expect(conference.sendCommand).toHaveBeenLastCalledWith(FOLLOW_ME_COMMAND, {
            attributes: expect.objectContaining({ tileViewEnabled: false })
        });
    });

    it('sends again when the conference changes while enabled', () => {
        const first = createConference();
        const second = createConference();

        run(createState(true, { conference: first }));
        run(createState(true, { conference: second }));

        expect(second.sendCommand).toHaveBeenCalledTimes(1);
    });

    it('waits until the conference is joined before sending the layout', () => {
        const conference = createConference();
        const joiningState = createState(true, { joining: conference });

        vi.mocked(getParticipantCount).mockReturnValue(1);
        run(createState(true, {}));
        run(joiningState);

        expect(conference.sendCommand).not.toHaveBeenCalled();

        vi.mocked(getParticipantCount).mockReturnValue(3);
        run(joiningState);

        expect(conference.sendCommand).not.toHaveBeenCalled();

        run(createState(true, { conference }));

        expect(conference.sendCommand).toHaveBeenCalledTimes(1);
        expect(conference.sendCommand).toHaveBeenCalledWith(FOLLOW_ME_COMMAND, {
            attributes: expect.objectContaining({ tileViewEnabled: true })
        });
    });

    it('sends when the local participant becomes a moderator', () => {
        const conference = createConference();
        const state = createState(true, { conference });

        vi.mocked(isLocalParticipantModerator).mockReturnValue(false);
        run(state);
        vi.mocked(isLocalParticipantModerator).mockReturnValue(true);
        run(state);

        expect(conference.sendCommand).toHaveBeenCalledTimes(1);
    });

    it('sends off once when follow me is turned off', () => {
        const conference = createConference();

        run(createState(true, { conference }));
        run(createState(false, { conference }));

        expect(conference.sendCommandOnce).toHaveBeenCalledTimes(1);
        expect(conference.sendCommandOnce).toHaveBeenCalledWith(FOLLOW_ME_COMMAND, { attributes: { off: true } });
        expect(conference.sendCommand).not.toHaveBeenCalled();
    });

    it('sends nothing while follow me is disabled', () => {
        const conference = createConference();
        const state = createState(false, { conference });

        run(state);
        vi.mocked(getParticipantCount).mockReturnValue(3);
        run(state);

        expect(conference.sendCommand).not.toHaveBeenCalled();
        expect(conference.sendCommandOnce).not.toHaveBeenCalled();
    });

    it('sends nothing when the layout changes for a non moderator', () => {
        const conference = createConference();
        const state = createState(true, { conference });

        run(state);
        vi.mocked(isLocalParticipantModerator).mockReturnValue(false);
        vi.mocked(getParticipantCount).mockReturnValue(3);
        run(state);

        expect(conference.sendCommand).not.toHaveBeenCalled();
    });
});
