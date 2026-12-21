// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { joinConference } from '../../actions.web';

import Prejoin from './Prejoin';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('tss-react/mui', () => ({ makeStyles: () => () => () => ({ classes: {}, cx: () => '' }) }));
vi.mock('../../../base/avatar/components/Avatar', () => ({ default: () => null }));
vi.mock('../../../base/config/functions.web', () => ({ isNameReadOnly: () => false }));
vi.mock('../../../base/config/functions.any', () => ({ getDialOutUrl: () => undefined }));
vi.mock('../../../base/conference/functions', () => ({}));
vi.mock('../../../base/dialog/actions', () => ({}));
vi.mock('../../../base/dialog/functions', () => ({ isAnyDialogOpen: () => false }));
vi.mock('../../../base/flags/functions', () => ({}));
vi.mock('../../../base/icons/components/Icon', () => ({ default: () => null }));
vi.mock('../../../base/icons/svg', () => ({
    IconArrowDown: 'down',
    IconPhoneRinging: 'phone',
    IconVolumeOff: 'mute'
}));
vi.mock('../../../base/media/functions', () => ({ isVideoMutedByUser: () => true }));
vi.mock('../../../base/participants/functions', () => ({ getLocalParticipant: () => undefined }));
vi.mock('../../../base/popover/components/Popover.web', () => ({
    default: ({ children }: { children: React.ReactNode; }) => children
}));
vi.mock('../../../base/premeeting/components/web/ConnectionStatus', () => ({ default: () => null }));
vi.mock('../../../base/premeeting/components/web/PreMeetingScreen', () => ({
    default: ({ children }: { children: React.ReactNode; }) => children
}));
vi.mock('../../../base/premeeting/functions', () => ({ isPreCallTestEnabled: () => false }));
vi.mock('../../../base/settings/functions.web', () => ({
    getDisplayName: (state: { name: string; }) => state.name
}));
vi.mock('../../../base/tracks/functions.web', () => ({ getLocalJitsiVideoTrack: () => undefined }));
vi.mock('../../../base/ui/components/web/ContextMenu', () => ({ default: () => null }));
vi.mock('../../../base/ui/components/web/ContextMenuItem', () => ({ default: () => null }));
vi.mock('../../../base/util/isInsecureRoomName', () => ({ default: () => false }));
vi.mock('../../../device-selection/components/AudioTest.web', () => ({ default: () => null }));
vi.mock('../../../device-selection/functions.web', () => ({ shouldShowAudioTestOnPrejoin: () => false }));
vi.mock('../../../display-name/actions', () => ({}));
vi.mock('../../../invite/actions.web', () => ({}));
vi.mock('../../../lobby/functions', () => ({}));
vi.mock('../../../toolbox/functions.web', () => ({ showOverflowDrawer: () => false }));
vi.mock('../../actions.web', () => ({
    joinConference: vi.fn(() => ({ type: 'JOIN' })),
    joinConferenceWithoutAudio: vi.fn(),
    setJoinByPhoneDialogVisiblity: vi.fn()
}));
vi.mock('../../functions', async () => ({
    ...await import('../../functions.any'),
    isDeviceStatusVisible: () => false,
    isPrejoinPhoneAudioAvailable: () => false
}));
vi.mock('../../logger', () => ({ default: { info: vi.fn() } }));
vi.mock('./dialogs/JoinByPhoneDialog', () => ({ default: () => null }));
vi.mock('./dialogs/PhoneAudioDialog', () => ({ default: () => null }));

let root: Root;

/**
 * Renders the name field and join buttons with the specified display name policy.
 *
 * @param {string} name - The current display name.
 * @param {boolean} requireDisplayName - Whether a name is required.
 * @returns {Object}
 */
function renderPrejoin(name: string, requireDisplayName: boolean) {
    const store = createStore(() => ({
        'features/base/conference': {},
        'features/base/config': { prejoinConfig: { disableAudioChoice: true }, requireDisplayName },
        'features/base/premeeting': {},
        'features/prejoin': {},
        name
    }));
    const container = document.createElement('div');

    root = createRoot(container);
    flushSync(() => root.render(<Provider store = { store }><Prejoin /></Provider>));

    const input = container.querySelector('input')!;
    const join = container.querySelector<HTMLButtonElement>('[data-testid="prejoin.joinMeeting"]')!;
    const options = container.querySelector<HTMLButtonElement>('[data-testid="prejoin.joinOptions"]')!;
    const pressEnter = () => input.dispatchEvent(new KeyboardEvent('keypress', {
        bubbles: true,
        charCode: 13,
        key: 'Enter'
    }));

    return { input, join, options, pressEnter };
}

describe('Prejoin display name', () => {
    afterEach(() => {
        root.unmount();
        vi.clearAllMocks();
    });

    it.each([ '', '   ' ])('blocks Enter and both join buttons for a required blank name "%s"', name => {
        const { input, join, options, pressEnter } = renderPrejoin(name, true);

        pressEnter();

        expect(joinConference).not.toHaveBeenCalled();
        expect(join.disabled).toBe(true);
        expect(options.disabled).toBe(true);
        expect(input.required).toBe(true);
        expect(input.getAttribute('aria-invalid')).toBe('true');
        expect(input.getAttribute('aria-describedby')).toBe('prejoin-error-missing-name');
    });

    it.each([
        { name: 'Ada Lovelace', required: true },
        { name: '', required: false }
    ])('joins once on Enter with name "$name" and required=$required', ({ name, required }) => {
        const { input, join, options, pressEnter } = renderPrejoin(name, required);

        expect(input.required).toBe(required);
        expect(input.hasAttribute('aria-invalid')).toBe(false);
        expect(join.disabled).toBe(false);
        expect(options.disabled).toBe(false);
        pressEnter();
        expect(joinConference).toHaveBeenCalledTimes(1);
    });
});
