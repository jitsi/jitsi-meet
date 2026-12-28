import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { IReduxState, IStore } from '../app/types';
import { IJitsiConference } from '../base/conference/reducer';
import JitsiMeetJS from '../base/lib-jitsi-meet';

import { enableReceiver, stopReceiver } from './actions';
import { EVENTS, REMOTE_CONTROL_MESSAGE_NAME } from './constants';
import {
    getKey,
    getModifiers,
    isRemoteControlEnabled,
    onRemoteControlAPIEvent,
    sendRemoteControlEndpointMessage
} from './functions';
import logger from './logger';

vi.mock('../../../modules/UI/videolayout/VideoLayout', () => ({
    default: {
        getLargeVideoWrapper: vi.fn()
    }
}));
vi.mock('../base/lib-jitsi-meet', () => ({
    default: {
        isDesktopSharingEnabled: vi.fn()
    }
}));
vi.mock('./actions', () => ({
    enableReceiver: vi.fn(() => ({ type: 'ENABLE_RECEIVER' })),
    stopReceiver: vi.fn(() => ({ type: 'STOP_RECEIVER' }))
}));
vi.mock('./logger', () => ({
    default: {
        error: vi.fn(),
        log: vi.fn(),
        warn: vi.fn()
    }
}));

const mockedIsDesktopSharingEnabled = vi.mocked(JitsiMeetJS.isDesktopSharingEnabled);

describe('remote-control functions', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    describe('isRemoteControlEnabled', () => {
        it('returns true only when disableRemoteControl is falsy and desktop sharing is enabled', () => {
            mockedIsDesktopSharingEnabled.mockReturnValue(true);

            expect(isRemoteControlEnabled({
                'features/base/config': {}
            } as unknown as IReduxState)).toBe(true);

            expect(isRemoteControlEnabled({
                'features/base/config': { disableRemoteControl: true }
            } as unknown as IReduxState)).toBe(false);

            mockedIsDesktopSharingEnabled.mockReturnValue(false);

            expect(isRemoteControlEnabled({
                'features/base/config': {}
            } as unknown as IReduxState)).toBe(false);
        });
    });

    describe('sendRemoteControlEndpointMessage', () => {
        it('warns and returns false without calling conference when recipient is missing', () => {
            const sendEndpointMessage = vi.fn();
            const conference = { sendEndpointMessage } as unknown as IJitsiConference;

            expect(sendRemoteControlEndpointMessage(conference, undefined, { type: 'mousemove' })).toBe(false);
            expect(sendEndpointMessage).not.toHaveBeenCalled();
            expect(logger.warn).toHaveBeenCalledTimes(1);
        });

        it('sends endpoint message with REMOTE_CONTROL_MESSAGE_NAME and returns true', () => {
            const sendEndpointMessage = vi.fn();
            const conference = { sendEndpointMessage } as unknown as IJitsiConference;

            expect(sendRemoteControlEndpointMessage(conference, 'p2', { type: 'mousedown' })).toBe(true);
            expect(sendEndpointMessage).toHaveBeenCalledWith('p2', {
                name: REMOTE_CONTROL_MESSAGE_NAME,
                type: 'mousedown'
            });
        });

        it('logs error and returns false when sendEndpointMessage throws', () => {
            const err = new Error('send failed');
            const conference = {
                sendEndpointMessage: vi.fn(() => {
                    throw err;
                })
            } as unknown as IJitsiConference;

            expect(sendRemoteControlEndpointMessage(conference, 'p2', { type: 'mouseup' })).toBe(false);
            expect(logger.error).toHaveBeenCalledWith('Failed to send EndpointMessage via the datachannels', err);
        });
    });

    describe('onRemoteControlAPIEvent', () => {
        it('dispatches enableReceiver on EVENTS.supported only when remote control is enabled', () => {
            const dispatch = vi.fn();

            mockedIsDesktopSharingEnabled.mockReturnValue(true);
            const enabledStore = {
                dispatch,
                getState: () => ({ 'features/base/config': {} }) as unknown as IReduxState
            } as unknown as IStore;

            onRemoteControlAPIEvent({ type: EVENTS.supported }, enabledStore);
            expect(enableReceiver).toHaveBeenCalledTimes(1);
            expect(dispatch).toHaveBeenCalledWith({ type: 'ENABLE_RECEIVER' });

            dispatch.mockClear();
            mockedIsDesktopSharingEnabled.mockReturnValue(false);
            onRemoteControlAPIEvent({ type: EVENTS.supported }, enabledStore);
            expect(dispatch).not.toHaveBeenCalled();
            expect(logger.log).toHaveBeenCalledWith('Remote Control disabled.');
        });

        it('dispatches stopReceiver on EVENTS.stop and ignores unknown events', () => {
            const dispatch = vi.fn();
            const store = {
                dispatch,
                getState: () => ({}) as unknown as IReduxState
            } as unknown as IStore;

            onRemoteControlAPIEvent({ type: EVENTS.stop }, store);
            expect(stopReceiver).toHaveBeenCalledTimes(1);
            expect(dispatch).toHaveBeenCalledWith({ type: 'STOP_RECEIVER' });

            dispatch.mockClear();
            onRemoteControlAPIEvent({ type: 'unknown-event' }, store);
            expect(dispatch).not.toHaveBeenCalled();
        });
    });

    describe('getKey and getModifiers', () => {
        it('maps keyboard key codes via getKey', () => {
            expect(getKey({ which: 13 } as React.KeyboardEvent)).toBe('enter');
            expect(getKey({ which: 65 } as React.KeyboardEvent)).toBe('a');
            expect(getKey({ which: 48 } as React.KeyboardEvent)).toBe('0');
            expect(getKey({ which: 999 } as React.KeyboardEvent)).toBeUndefined();
        });

        it('extracts pressed modifier keys in fixed order', () => {
            expect(getModifiers({} as React.KeyboardEvent)).toStrictEqual([]);
            expect(getModifiers({
                altKey: true,
                ctrlKey: true,
                metaKey: true,
                shiftKey: true
            } as React.KeyboardEvent)).toStrictEqual([ 'shift', 'control', 'alt', 'command' ]);
            expect(getModifiers({
                altKey: false,
                ctrlKey: true,
                metaKey: false,
                shiftKey: false
            } as React.KeyboardEvent)).toStrictEqual([ 'control' ]);
        });
    });
});
