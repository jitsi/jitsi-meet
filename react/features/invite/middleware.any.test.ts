// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

const { middlewares } = vi.hoisted(() => ({
    middlewares: [] as Function[]
}));

vi.mock('../base/redux/MiddlewareRegistry', () => ({
    default: {
        register: (mw: Function) => {
            middlewares.push(mw);
        }
    }
}));

vi.mock('../base/sounds/actions', () => ({
    playSound: (soundId: string) => ({
        type: 'PLAY_SOUND',
        soundId
    }),
    registerSound: vi.fn(),
    stopSound: (soundId: string) => ({
        type: 'STOP_SOUND',
        soundId
    }),
    unregisterSound: vi.fn()
}));

vi.mock('../base/participants/actions', () => ({
    pinParticipant: vi.fn()
}));

vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: vi.fn(),
    getParticipantPresenceStatus: (state: any, id: string) => state['features/base/participants'][id]?.presence
}));

vi.mock('../base/i18n/i18next', () => ({
    default: { t: (k: string) => k }
}));
vi.mock('../base/i18n/languageDetector.web', () => ({ default: {} }));
vi.mock('../base/environment/environment', () => ({}));
vi.mock('../base/lib-jitsi-meet/functions.any', () => ({}));
vi.mock('../base/lib-jitsi-meet/_.web', () => ({ default: { events: { track: {} } } }));
vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiRecordingConstants: {
        status: {
            OFF: 'off',
            PENDING: 'pending',
            ON: 'on'
        }
    },
    JitsiTrackErrors: {}
}));
vi.mock('../../../modules/UI/videolayout/LargeVideoManager', () => ({}));
vi.mock('../../../modules/UI/videolayout/VideoContainer', () => ({}));

import './middleware.any';

describe('invite middleware', () => {
    it('plays ringtone when participant joins with ringing presence', () => {
        const mw = middlewares[middlewares.length - 1];
        let currentState: any = {
            'features/base/participants': {},
            'features/invite': {}
        };
        const dispatch = vi.fn();
        const getState = () => currentState;
        const next = vi.fn((action: any) => {
            if (action.type === 'PARTICIPANT_JOINED') {
                currentState = {
                    ...currentState,
                    'features/base/participants': {
                        [action.participant.id]: action.participant
                    }
                };
            }
        });

        mw({
            dispatch,
            getState
        })(next)({
            type: 'PARTICIPANT_JOINED',
            participant: {
                id: 'callee-1',
                presence: 'ringing'
            }
        });

        expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'PLAY_SOUND' }));
    });
});

