import { vi } from 'vitest';

import { IReduxState } from '../../app/types';
import { IStateful } from '../app/types';

// Keep the import graph away from i18n, lib-jitsi-meet globals, and unrelated features during unit tests.
vi.mock('../i18n/i18next', () => ({
    default: {
        t: (k: string) => k
    }
}));

vi.mock('../../filmstrip/functions', () => ({
    isStageFilmstripAvailable: () => false
}));

vi.mock('../tracks/functions.any', () => ({
    getScreenShareTrack: () => undefined,
    isLocalTrackMuted: () => false
}));

vi.mock('../conference/functions', () => ({
    getCurrentConference: (stateful: IStateful) => {
        let state: IReduxState | undefined;

        if (typeof stateful === 'function') {
            state = stateful();
        } else if (stateful && 'getState' in stateful) {
            state = stateful.getState();
        } else {
            state = stateful;
        }

        return state?.['features/base/conference']?.conference;
    }
}));

vi.mock('../../chat/functions', () => ({
    isSendPrivateChatDisabled: () => false,
    isVisitorChatParticipant: () => false
}));

vi.mock('../../invite/functions', () => ({
    isAddPeopleEnabled: () => false,
    isDialOutEnabled: () => false
}));

vi.mock('../../visitors/functions', () => ({
    iAmVisitor: () => false
}));

vi.mock('../lib-jitsi-meet/_', () => {
    const dummyFn = () => false;
    const mock = {
        analytics: {},
        constants: {
            iceRestartReason: {},
            recording: { status: {} }
        },
        errors: {
            audioTranslation: {},
            conference: {},
            connection: {},
            track: {}
        },
        events: {
            conference: {},
            connection: {},
            track: {}
        },
        util: {
            browser: {
                isChrome: dummyFn,
                isChromiumBased: dummyFn,
                isElectron: dummyFn,
                isFirefox: dummyFn,
                isSafari: dummyFn,
                isVersionLessThan: dummyFn,
                isWebKitBased: dummyFn
            }
        }
    };

    (globalThis as Record<string, unknown>).JitsiMeetJS = mock;
    (globalThis as Record<string, unknown>).interfaceConfig = {};

    return { default: mock };
});
