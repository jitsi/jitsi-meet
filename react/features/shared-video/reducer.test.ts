import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import { CONFERENCE_LEFT, UPDATE_CONFERENCE_METADATA } from '../base/conference/actionTypes';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    RESET_SHARED_VIDEO_STATUS,
    SET_ALLOWED_URL_DOMAINS,
    SET_CONFIRM_SHOW_VIDEO,
    SET_SHARED_VIDEO_STATUS
} from './actionTypes';
import { DEFAULT_ALLOWED_URL_DOMAINS, PLAYBACK_STATUSES } from './constants';
import './reducer';

type ISharedVideoState = IReduxState['features/shared-video'];

describe('Shared Video Reducer Unit Tests', () => {
    const reducer: Reducer<ISharedVideoState> = ReducerRegistry._elements['features/shared-video'];

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({
            allowedUrlDomains: DEFAULT_ALLOWED_URL_DOMAINS
        });
        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('handles SET_ALLOWED_URL_DOMAINS', () => {
        const state = reducer(undefined, {
            type: SET_ALLOWED_URL_DOMAINS,
            allowedUrlDomains: [ 'example.com' ]
        });

        expect(state.allowedUrlDomains).toEqual([ 'example.com' ]);
    });

    it('handles SET_SHARED_VIDEO_STATUS', () => {
        const initial: ISharedVideoState = Object.freeze({
            allowedUrlDomains: [ 'example.com' ],
            sharedVideoRestricted: true
        });
        const state = reducer(initial, {
            type: SET_SHARED_VIDEO_STATUS,
            muted: true,
            ownerId: 'p1',
            status: PLAYBACK_STATUSES.PLAYING,
            time: 15,
            videoUrl: 'https://example.com/v.mp4',
            volume: 0.5
        });

        expect(state).toEqual({
            allowedUrlDomains: [ 'example.com' ],
            muted: true,
            ownerId: 'p1',
            sharedVideoRestricted: true,
            status: PLAYBACK_STATUSES.PLAYING,
            time: 15,
            videoUrl: 'https://example.com/v.mp4',
            volume: 0.5
        });
    });

    it('preserves allowedUrlDomains and sharedVideoRestricted on RESET_SHARED_VIDEO_STATUS', () => {
        const activeState: ISharedVideoState = Object.freeze({
            allowedUrlDomains: [ 'example.com' ],
            muted: true,
            ownerId: 'p1',
            sharedVideoRestricted: true,
            status: PLAYBACK_STATUSES.PLAYING,
            time: 15,
            videoUrl: 'https://example.com/v.mp4',
            volume: 0.5
        });
        const reset = reducer(activeState, { type: RESET_SHARED_VIDEO_STATUS });

        expect(reset).toEqual({
            allowedUrlDomains: [ 'example.com' ],
            sharedVideoRestricted: true
        });
    });

    it('handles SET_CONFIRM_SHOW_VIDEO', () => {
        const state = reducer(undefined, {
            type: SET_CONFIRM_SHOW_VIDEO,
            value: true
        });

        expect(state.confirmShowVideo).toBe(true);
    });

    it('updates sharedVideoRestricted on UPDATE_CONFERENCE_METADATA', () => {
        const restricted = reducer(undefined, {
            type: UPDATE_CONFERENCE_METADATA,
            metadata: { permissions: { sharedVideoRestricted: true } }
        });

        expect(restricted.sharedVideoRestricted).toBe(true);

        const unrestricted = reducer(Object.freeze(restricted), {
            type: UPDATE_CONFERENCE_METADATA,
            metadata: {}
        });

        expect(unrestricted.sharedVideoRestricted).toBe(false);
    });

    it('clears sharedVideoRestricted on CONFERENCE_LEFT while preserving confirmShowVideo', () => {
        const activeState: ISharedVideoState = Object.freeze({
            allowedUrlDomains: DEFAULT_ALLOWED_URL_DOMAINS,
            confirmShowVideo: true,
            sharedVideoRestricted: true
        });
        const state = reducer(activeState, { type: CONFERENCE_LEFT });

        expect(state.sharedVideoRestricted).toBe(false);
        expect(state.confirmShowVideo).toBe(true);
    });
});
