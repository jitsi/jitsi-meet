// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

import { MEETING_PASSWORD_ENABLED } from '../base/flags/constants';
import { renderHookWithStore, unmountRenderedHooks } from '../base/redux/testUtils.web';

import { useSecurityDialogButton } from './hooks.web';

interface ITestState {
    'features/base/conference': {
        conference: {
            isLobbySupported: () => boolean;
        };
    };
    'features/base/config': {
        securityUi?: {
            hideLobbyButton?: boolean;
        };
    };
    flags: {
        [flag: string]: boolean;
    };
}

vi.mock('../base/flags/functions', () => ({
    getFeatureFlag: (state: ITestState, flag: string, defaultValue: boolean) => state.flags[flag] ?? defaultValue
}));
vi.mock('../base/lib-jitsi-meet', () => ({}));
vi.mock('../base/participants/functions', () => ({ isLocalParticipantModerator: () => true }));
vi.mock('./components/security-dialog/web/SecurityDialogButton', () => ({ default: 'SecurityDialogButton' }));

/**
 * The state of a meeting where the config has no securityUi, which is the default.
 */
const INITIAL_STATE: ITestState = {
    'features/base/conference': {
        conference: {
            isLobbySupported: () => true
        }
    },
    'features/base/config': {},
    flags: {}
};

afterEach(unmountRenderedHooks);

describe('useSecurityDialogButton', () => {
    it('does not render again on an action which changes nothing for the button', () => {
        const { dispatchUnrelatedActions, result } = renderHookWithStore(useSecurityDialogButton, INITIAL_STATE);

        expect(result.value).toMatchObject({ key: 'security' });

        const { renders } = result;

        dispatchUnrelatedActions();

        expect(result.renders).toBe(renders);
    });

    it('still hides the button when the lobby button is hidden and there is no meeting password', () => {
        const { result, updateState } = renderHookWithStore(useSecurityDialogButton, INITIAL_STATE);

        updateState({ flags: { [MEETING_PASSWORD_ENABLED]: false } });

        // The lobby alone still shows the button.
        expect(result.value).toMatchObject({ key: 'security' });

        updateState({ 'features/base/config': { securityUi: { hideLobbyButton: true } } });

        expect(result.value).toBeUndefined();
    });
});
