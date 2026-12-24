// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { joinConference } from '../../actions.web';

import Prejoin from './Prejoin';

vi.mock('../../../base/avatar/components/Avatar', () => ({ default: () => null }));
vi.mock('../../../base/config/functions.web', () => ({ isNameReadOnly: () => false }));
vi.mock('../../../base/config/functions.any', () => ({ getDialOutUrl: () => undefined }));
vi.mock('../../../base/conference/functions', () => ({}));
vi.mock('../../../base/dialog/functions', () => ({ isAnyDialogOpen: () => false }));
vi.mock('../../../base/icons/svg', () => {
    const Icon = () => <svg />;

    return { IconArrowDown: Icon, IconPhoneRinging: Icon, IconVolumeOff: Icon };
});
vi.mock('../../../base/media/functions', () => ({ isVideoMutedByUser: () => true }));
vi.mock('../../../base/participants/functions', () => ({ getLocalParticipant: () => undefined }));
vi.mock('../../../base/popover/components/Popover.web', () => ({
    default: ({ children }: { children: React.ReactNode; }) => children
}));
vi.mock('../../../base/premeeting/components/web/ConnectionStatus', () => ({ default: () => null }));
vi.mock('../../../base/premeeting/components/web/PreMeetingScreen', () => ({
    default: ({ children }: { children: React.ReactNode; }) => children
}));
vi.mock('../../../base/settings/functions.web', () => ({
    getDisplayName: (state: { name: string; }) => state.name
}));
vi.mock('../../../base/tracks/functions.web', () => ({ getLocalJitsiVideoTrack: () => undefined }));
vi.mock('../../../device-selection/components/AudioTest.web', () => ({ default: () => null }));
vi.mock('../../../device-selection/functions.web', () => ({ shouldShowAudioTestOnPrejoin: () => false }));
vi.mock('../../../display-name/actions', () => ({}));
vi.mock('../../../invite/actions.web', () => ({}));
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
    const pressEnter = (eventOptions: KeyboardEventInit = {}) => input.dispatchEvent(new KeyboardEvent('keydown', {
        bubbles: true,
        key: 'Enter',
        ...eventOptions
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

    it('ignores Enter during IME composition', () => {
        const { pressEnter } = renderPrejoin('Ada Lovelace', true);

        pressEnter({ isComposing: true });
        pressEnter({ keyCode: 229 });

        expect(joinConference).not.toHaveBeenCalled();
    });

    it('ignores repeated Enter keydown events', () => {
        const { pressEnter } = renderPrejoin('Ada Lovelace', true);

        pressEnter();
        pressEnter({ repeat: true });

        expect(joinConference).toHaveBeenCalledTimes(1);
    });
});
