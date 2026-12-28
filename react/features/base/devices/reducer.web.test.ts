import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib-jitsi-meet', () => ({
    default: {
        mediaDevices: {
            getAudioOutputDevice: vi.fn(() => 'default-out')
        }
    }
}));

vi.mock('../sounds/functions.web', () => ({
    setNewAudioOutputDevice: vi.fn()
}));

import ReducerRegistry from '../redux/ReducerRegistry';

import {
    ADD_PENDING_DEVICE_REQUEST,
    DEVICE_PERMISSIONS_CHANGED,
    DEVICE_PERMISSION_STATUS_CHANGED,
    REMOVE_PENDING_DEVICE_REQUESTS,
    SET_AUDIO_INPUT_DEVICE,
    SET_VIDEO_INPUT_DEVICE,
    UPDATE_DEVICE_LIST
} from './actionTypes';
import './reducer.web';
// eslint-disable-next-line no-duplicate-imports
import type { IDevicesState } from './types';

const reducer = ReducerRegistry._elements['features/base/devices'];

const deepFreeze = <T>(obj: T): T => {
    if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
        Object.freeze(obj);
        Object.values(obj).forEach(val => deepFreeze(val));
    }

    return obj;
};

describe('base/devices reducer.web', () => {
    it('returns default initial state for unknown actions', () => {
        expect(reducer(undefined, { type: 'UNKNOWN' })).toEqual({
            availableDevices: {
                audioInput: [],
                audioOutput: [],
                videoInput: []
            },
            pendingRequests: [],
            permissionStatus: {},
            permissions: {
                audio: false,
                video: false
            }
        });
    });

    it('groups devices by kind on UPDATE_DEVICE_LIST', () => {
        const state = deepFreeze(reducer(undefined, { type: 'INIT' })) as IDevicesState;
        const devices = [
            { deviceId: 'mic1', kind: 'audioinput', label: 'Mic 1', groupId: 'g1' },
            { deviceId: 'spk1', kind: 'audiooutput', label: 'Speaker 1', groupId: 'g1' },
            { deviceId: 'cam1', kind: 'videoinput', label: 'Cam 1', groupId: 'g2' }
        ];

        const next = reducer(state, { type: UPDATE_DEVICE_LIST, devices });

        expect(next.availableDevices).toEqual({
            audioInput: [ devices[0] ],
            audioOutput: [ devices[1] ],
            videoInput: [ devices[2] ]
        });
    });

    it('adds and clears pending device requests without mutating state', () => {
        const req1 = { types: [ 'audio' ] };
        const req2 = { types: [ 'video' ] };
        let state = deepFreeze(reducer(undefined, { type: 'INIT' })) as IDevicesState;

        state = deepFreeze(reducer(state, { type: ADD_PENDING_DEVICE_REQUEST, request: req1 }));
        state = deepFreeze(reducer(state, { type: ADD_PENDING_DEVICE_REQUEST, request: req2 }));
        expect(state.pendingRequests).toEqual([ req1, req2 ]);

        const cleared = reducer(state, { type: REMOVE_PENDING_DEVICE_REQUESTS });

        expect(cleared.pendingRequests).toEqual([]);
    });

    it('updates permissions and permissionStatus', () => {
        const state = deepFreeze(reducer(undefined, { type: 'INIT' })) as IDevicesState;

        const withPerms = reducer(state, {
            type: DEVICE_PERMISSIONS_CHANGED,
            permissions: { audio: true, video: false }
        });

        expect(withPerms.permissions).toEqual({ audio: true, video: false });

        const withStatus = reducer(withPerms, {
            type: DEVICE_PERMISSION_STATUS_CHANGED,
            permissionStatus: { audio: 'granted', video: 'prompt' }
        });

        expect(withStatus.permissionStatus).toEqual({ audio: 'granted', video: 'prompt' });
    });

    it('returns state unchanged for SET_AUDIO_INPUT_DEVICE and SET_VIDEO_INPUT_DEVICE', () => {
        const state = deepFreeze(reducer(undefined, { type: 'INIT' })) as IDevicesState;

        expect(reducer(state, { type: SET_AUDIO_INPUT_DEVICE, deviceId: 'mic1' })).toBe(state);
        expect(reducer(state, { type: SET_VIDEO_INPUT_DEVICE, deviceId: 'cam1' })).toBe(state);
    });
});
