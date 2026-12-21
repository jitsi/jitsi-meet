import { isEqual } from 'lodash-es';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
vi.mock('../base/conference/functions', () => ({
    getCurrentConference: vi.fn()
}));
vi.mock('../base/participants/functions', () => ({
    getPinnedParticipant: vi.fn(),
    isLocalParticipantModerator: vi.fn()
}));
vi.mock('../filmstrip/functions', () => ({
    getPinnedActiveParticipants: vi.fn(() => []),
    isStageFilmstripEnabled: vi.fn(() => false)
}));
vi.mock('../video-layout/functions', () => ({
    shouldDisplayTileView: vi.fn()
}));

import { getCurrentConference } from '../base/conference/functions';
import { isLocalParticipantModerator } from '../base/participants/functions';
import { shouldDisplayTileView } from '../video-layout/functions';

import { FOLLOW_ME_COMMAND } from './constants';
import './subscriber';

const createConference = () => {
    return {
        sendCommand: vi.fn(),
        sendCommandOnce: vi.fn()
    };
};

const createState = (followMeEnabled?: boolean) => {
    return {
        'features/etherpad': { editing: false },
        'features/filmstrip': { visible: true },
        'features/follow-me': { followMeEnabled },
        'features/base/settings': {},
        'features/video-layout': {}
    } as any;
};

describe('follow-me subscriber', () => {
    let prevSelections: Map<unknown, unknown>;

    beforeEach(() => {
        prevSelections = new Map();
        vi.mocked(getCurrentConference).mockReset();
        vi.mocked(isLocalParticipantModerator).mockReset().mockReturnValue(true);
        vi.mocked(shouldDisplayTileView).mockReset().mockReturnValue(false);
    });

    const run = (conference: any, state: any) => {
        vi.mocked(getCurrentConference).mockReturnValue(conference);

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
        const state = createState(true);

        run(conference, state);
        vi.mocked(shouldDisplayTileView).mockReturnValue(true);
        run(conference, state);

        expect(conference.sendCommand).toHaveBeenCalledTimes(1);
        expect(conference.sendCommand).toHaveBeenCalledWith(FOLLOW_ME_COMMAND, {
            attributes: expect.objectContaining({ tileViewEnabled: true })
        });
    });

    it('sends again when the conference changes while enabled', () => {
        const state = createState(true);
        const first = createConference();
        const second = createConference();

        run(first, state);
        run(second, state);

        expect(second.sendCommand).toHaveBeenCalledTimes(1);
    });

    it('sends when the local participant becomes a moderator', () => {
        const conference = createConference();
        const state = createState(true);

        vi.mocked(isLocalParticipantModerator).mockReturnValue(false);
        run(conference, state);
        vi.mocked(isLocalParticipantModerator).mockReturnValue(true);
        run(conference, state);

        expect(conference.sendCommand).toHaveBeenCalledTimes(1);
    });

    it('sends off once when follow me is turned off', () => {
        const conference = createConference();

        run(conference, createState(true));
        run(conference, createState(false));

        expect(conference.sendCommandOnce).toHaveBeenCalledTimes(1);
        expect(conference.sendCommandOnce).toHaveBeenCalledWith(FOLLOW_ME_COMMAND, { attributes: { off: true } });
        expect(conference.sendCommand).not.toHaveBeenCalled();
    });

    it('sends nothing while follow me is disabled', () => {
        const conference = createConference();
        const state = createState(false);

        run(conference, state);
        vi.mocked(shouldDisplayTileView).mockReturnValue(true);
        run(conference, state);

        expect(conference.sendCommand).not.toHaveBeenCalled();
        expect(conference.sendCommandOnce).not.toHaveBeenCalled();
    });

    it('sends nothing when the layout changes for a non moderator', () => {
        const conference = createConference();
        const state = createState(true);

        run(conference, state);
        vi.mocked(isLocalParticipantModerator).mockReturnValue(false);
        vi.mocked(shouldDisplayTileView).mockReturnValue(true);
        run(conference, state);

        expect(conference.sendCommand).not.toHaveBeenCalled();
    });
});
