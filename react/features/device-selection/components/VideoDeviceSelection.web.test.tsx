// @vitest-environment jsdom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createLocalTrack } from '../../base/lib-jitsi-meet/functions.web';
import logger from '../logger';

import VideoDeviceSelection, { IProps } from './VideoDeviceSelection.web';

// The installed React types still declare act only in react-dom/test-utils.
const { act } = React as typeof React & { act: typeof import('react-dom/test-utils').act; };

vi.mock('react-redux', () => ({ connect: () => (component: React.ComponentType) => component }));
vi.mock('tss-react/mui', () => ({
    withStyles: Object.assign((component: React.ComponentType) => component, { getClasses: () => ({}) })
}));
vi.mock('../../base/devices/actions.web', () => ({ getAvailableDevices: vi.fn() }));
vi.mock('../../base/i18n/functions', () => ({ translate: (component: React.ComponentType) => component }));
vi.mock('../../base/lib-jitsi-meet/functions.web', () => ({ createLocalTrack: vi.fn() }));
vi.mock('../../base/ui/components/web/Checkbox', () => ({ default: () => null }));
vi.mock('../../base/ui/components/web/Select', () => ({ default: () => null }));
vi.mock('../logger', () => ({ default: { warn: vi.fn() } }));
vi.mock('./DeviceSelector.web', () => ({ default: () => null }));
vi.mock('./VideoInputPreview', () => ({
    default: ({ error, track }: { error: string | null; track: ReturnType<typeof camera> | null; }) =>
        error ?? track?.getDeviceId() ?? null
}));

/**
 * A preview track with its own camera and disposal spy.
 *
 * @param {string} id - The camera device id.
 * @returns {Object}
 */
function camera(id: string) {
    return { dispose: vi.fn().mockResolvedValue(undefined), getDeviceId: () => id };
}

describe('VideoDeviceSelection', () => {
    let container: HTMLDivElement;
    let root: ReturnType<typeof createRoot>;

    beforeEach(() => {
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        vi.mocked(createLocalTrack).mockReset();
        vi.mocked(logger.warn).mockClear();
        container = document.createElement('div');
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        vi.unstubAllGlobals();
    });

    /**
     * Updates the camera selected in the Video tab.
     *
     * @param {string} selectedVideoInputId - Selected camera.
     * @param {boolean} hasVideoPermission - Whether the user granted camera access.
     * @returns {Promise<void>}
     */
    async function selectCamera(selectedVideoInputId: string, hasVideoPermission = true) {
        const props = {
            availableDevices: {},
            dispatch: vi.fn(),
            hasVideoPermission,
            hideAdditionalSettings: true,
            selectedVideoInputId,
            t: (key: string) => key
        } as unknown as IProps;

        await act(async () => root.render(<VideoDeviceSelection { ...props } />));
    }

    it('releases a late camera without replacing the selected preview', async () => {
        const pending = Promise.withResolvers<ReturnType<typeof camera>>();
        const first = camera('first');
        const second = camera('second');

        vi.mocked(createLocalTrack).mockReturnValueOnce(pending.promise).mockResolvedValueOnce(second);
        await selectCamera('first');
        await selectCamera('second');
        await act(async () => pending.resolve(first));

        expect(container.textContent).toBe('second');
        expect(first.dispose).toHaveBeenCalledTimes(1);
        expect(second.dispose).not.toHaveBeenCalled();
        act(() => root.unmount());
        expect(second.dispose).toHaveBeenCalledTimes(1);
    });

    it('keeps the new preview when the earlier camera fails', async () => {
        const pending = Promise.withResolvers<never>();

        vi.mocked(createLocalTrack).mockReturnValueOnce(pending.promise).mockResolvedValueOnce(camera('second'));
        await selectCamera('first');
        await selectCamera('second');
        await act(async () => pending.reject(new Error('Camera unavailable')));

        expect(container.textContent).toBe('second');
    });

    it('does not open another camera if the tab closes while disposing the old one', async () => {
        const closing = Promise.withResolvers<void>();
        const first = camera('first');

        first.dispose.mockReturnValue(closing.promise);
        vi.mocked(createLocalTrack).mockResolvedValueOnce(first);
        await selectCamera('first');
        await selectCamera('second');
        act(() => root.unmount());
        await act(async () => closing.resolve());

        expect(createLocalTrack).toHaveBeenCalledTimes(1);
        expect(first.dispose).toHaveBeenCalledTimes(1);
    });

    it('waits for the first camera to close when the selection changes twice', async () => {
        const closing = Promise.withResolvers<void>();
        const first = camera('first');
        const third = camera('third');

        first.dispose.mockReturnValue(closing.promise);
        vi.mocked(createLocalTrack).mockResolvedValueOnce(first).mockResolvedValueOnce(third);
        await selectCamera('first');
        await selectCamera('second');
        await selectCamera('third');
        expect(createLocalTrack).toHaveBeenCalledTimes(1);

        await act(async () => closing.resolve());

        expect(createLocalTrack).toHaveBeenCalledTimes(2);
        expect(createLocalTrack).toHaveBeenLastCalledWith('video', 'third', 5000);
        expect(container.textContent).toBe('third');
        expect(first.dispose).toHaveBeenCalledTimes(1);
        expect(third.dispose).not.toHaveBeenCalled();
    });

    it('opens the next cameras after the earlier one fails to close', async () => {
        const error = new Error('Dispose failed');
        const first = camera('first');

        first.dispose.mockRejectedValue(error);
        vi.mocked(createLocalTrack).mockResolvedValueOnce(first)
            .mockResolvedValueOnce(camera('second'))
            .mockResolvedValueOnce(camera('third'));
        await selectCamera('first');
        await selectCamera('second');
        expect(container.textContent).toBe('second');
        expect(logger.warn).toHaveBeenCalledWith(expect.any(String), error);

        await selectCamera('third');
        expect(container.textContent).toBe('third');
    });

    it('logs a warning when the camera fails to close on unmount', async () => {
        const error = new Error('Dispose failed');
        const first = camera('first');

        first.dispose.mockRejectedValue(error);
        vi.mocked(createLocalTrack).mockResolvedValueOnce(first);
        await selectCamera('first');
        await act(async () => root.unmount());

        expect(first.dispose).toHaveBeenCalledTimes(1);
        expect(logger.warn).toHaveBeenCalledWith(expect.any(String), error);
    });

    it('requests the new camera once when permission and selection change together', async () => {
        vi.mocked(createLocalTrack).mockRejectedValueOnce(new Error('Permission denied'))
            .mockResolvedValueOnce(camera('second'));
        await selectCamera('first', false);
        expect(container.textContent).toBe('deviceSelection.previewUnavailable');

        await selectCamera('second');
        expect(createLocalTrack).toHaveBeenCalledTimes(2);
        expect(createLocalTrack).toHaveBeenLastCalledWith('video', 'second', 5000);
        expect(container.textContent).toBe('second');
    });
});
