import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockRTCStats, mockSendGetCustomerIdRequest } = vi.hoisted(() => ({
    mockRTCStats: {
        init: vi.fn(),
        sendE2ERTTData: vi.fn(),
        sendFaceLandmarksData: vi.fn(),
        sendIdentityData: vi.fn()
    },
    mockSendGetCustomerIdRequest: vi.fn()
}));

vi.mock('./RTCStats', () => ({
    default: mockRTCStats
}));

vi.mock('../jaas/functions', () => ({
    sendGetCustomerIdRequest: mockSendGetCustomerIdRequest
}));

import { CONFERENCE_JOINED, E2E_RTT_CHANGED } from '../base/conference/actionTypes';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import { TRACK_UPDATED } from '../base/tracks/actionTypes';
import { ADD_FACE_LANDMARKS } from '../face-landmarks/actionTypes';

import './middleware';

const middleware = MiddlewareRegistry._elements[MiddlewareRegistry._elements.length - 1];

const runAction = (config: Record<string, any>, action: any) => {
    const state = { 'features/base/config': config };
    const passedToNext: Array<any> = [];

    middleware({ dispatch: vi.fn(), getState: () => state } as any)((a: any) => {
        passedToNext.push(a);

        return a;
    })(action);

    return passedToNext;
};

describe('rtcstats middleware', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('CONFERENCE_JOINED', () => {
        it('initializes RTCStats and sends customerId when rtcstatsEnabled is true', async () => {
            const conference = { id: 'conf-1' };

            mockSendGetCustomerIdRequest.mockResolvedValue({ customerId: 'cust-99' });

            const nextActions = runAction(
                { analytics: { rtcstatsEnabled: true } },
                { type: CONFERENCE_JOINED, conference }
            );

            expect(nextActions).toEqual([ { type: CONFERENCE_JOINED, conference } ]);
            expect(mockRTCStats.init).toHaveBeenCalledTimes(1);
            expect(mockSendGetCustomerIdRequest).toHaveBeenCalledWith(conference, {
                'features/base/config': { analytics: { rtcstatsEnabled: true } }
            });

            await vi.waitFor(() => {
                expect(mockRTCStats.sendIdentityData).toHaveBeenCalledWith({ customerId: 'cust-99' });
            });
        });

        it('does not initialize RTCStats when rtcstatsEnabled is false', () => {
            runAction({ analytics: { rtcstatsEnabled: false } }, { type: CONFERENCE_JOINED, conference: {} });

            expect(mockRTCStats.init).not.toHaveBeenCalled();
            expect(mockSendGetCustomerIdRequest).not.toHaveBeenCalled();
        });
    });

    describe('TRACK_UPDATED', () => {
        it('sends camera-off / camera-on for local camera tracks when rtcstats is enabled', () => {
            const config = { analytics: { rtcstatsEnabled: true } };

            runAction(config, {
                type: TRACK_UPDATED,
                track: {
                    jitsiTrack: { conference: {}, isLocal: () => true, videoType: 'camera' },
                    muted: true
                }
            });

            expect(mockRTCStats.sendFaceLandmarksData).toHaveBeenCalledWith(
                expect.objectContaining({ duration: 0, faceLandmarks: 'camera-off' })
            );

            runAction(config, {
                type: TRACK_UPDATED,
                track: {
                    jitsiTrack: { conference: {}, isLocal: () => true, videoType: 'camera' },
                    muted: false
                }
            });

            expect(mockRTCStats.sendFaceLandmarksData).toHaveBeenCalledWith(
                expect.objectContaining({ duration: 0, faceLandmarks: 'camera-on' })
            );
        });

        it('ignores non-camera, remote, or unattached tracks', () => {
            const config = { analytics: { rtcstatsEnabled: true } };

            runAction(config, {
                type: TRACK_UPDATED,
                track: {
                    jitsiTrack: { conference: {}, isLocal: () => false, videoType: 'camera' },
                    muted: true
                }
            });
            runAction(config, {
                type: TRACK_UPDATED,
                track: {
                    jitsiTrack: { conference: {}, isLocal: () => true, videoType: 'desktop' },
                    muted: false
                }
            });

            expect(mockRTCStats.sendFaceLandmarksData).not.toHaveBeenCalled();
        });
    });

    describe('E2E_RTT_CHANGED', () => {
        it('sends E2E RTT data when rtcstats is enabled', () => {
            const participant = {
                getId: () => 'p-remote-1',
                getProperty: vi.fn(() => 'eu-central')
            };

            runAction(
                { analytics: { rtcstatsEnabled: true } },
                { type: E2E_RTT_CHANGED, e2eRtt: { participant, rtt: 42 } }
            );

            expect(participant.getProperty).toHaveBeenCalledWith('region');
            expect(mockRTCStats.sendE2ERTTData).toHaveBeenCalledWith({
                remoteEndpointId: 'p-remote-1',
                remoteRegion: 'eu-central',
                rtt: 42
            });
        });
    });

    describe('ADD_FACE_LANDMARKS', () => {
        it('sends rounded duration and expression only when faceLandmarks.enableRTCStats and rtcstatsEnabled are true', () => {
            runAction(
                { analytics: { rtcstatsEnabled: true }, faceLandmarks: { enableRTCStats: false } },
                { type: ADD_FACE_LANDMARKS, faceLandmarks: { duration: 2600, faceExpression: 'happy', timestamp: 1000 } }
            );
            expect(mockRTCStats.sendFaceLandmarksData).not.toHaveBeenCalled();

            runAction(
                { analytics: { rtcstatsEnabled: true }, faceLandmarks: { enableRTCStats: true } },
                { type: ADD_FACE_LANDMARKS, faceLandmarks: { duration: 2600, faceExpression: 'happy', timestamp: 1000 } }
            );
            expect(mockRTCStats.sendFaceLandmarksData).toHaveBeenCalledWith({
                duration: 3,
                faceLandmarks: 'happy',
                timestamp: 1000
            });
        });
    });
});
