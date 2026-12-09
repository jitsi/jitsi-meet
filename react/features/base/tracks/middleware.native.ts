import { IStore } from '../../app/types';
import { SET_AUDIO_MUTED } from '../media/actionTypes';
import {
    CAMERA_FACING_MODE,
    MEDIA_TYPE,
    VIDEO_TYPE
} from '../media/constants';
import Platform from '../react/Platform.native';
import MiddlewareRegistry from '../redux/MiddlewareRegistry';
import StateListenerRegistry from '../redux/StateListenerRegistry';

import {
    TRACK_UPDATED
} from './actionTypes';
import {
    createLocalTracksA,
    toggleScreensharing,
    trackMuteUnmuteFailed
} from './actions.native';
import { getLocalJitsiVideoTrack, getLocalTrack, setTrackMuted } from './functions.any';
import logger from './logger';

import './middleware.any';

/**
 * Middleware that captures LIB_DID_DISPOSE and LIB_DID_INIT actions and,
 * respectively, creates/destroys local media tracks. Also listens to
 * media-related actions and performs corresponding operations with tracks.
 *
 * @param {Store} store - The redux store.
 * @returns {Function}
 */
MiddlewareRegistry.register(store => next => action => {
    switch (action.type) {
    case SET_AUDIO_MUTED: {
        _setMuted(store, action);
        break;
    }
    case TRACK_UPDATED: {
        const { jitsiTrack, local } = action.track;

        if (local && jitsiTrack.isMuted()
                    && jitsiTrack.type === MEDIA_TYPE.VIDEO && jitsiTrack.videoType === VIDEO_TYPE.DESKTOP) {
            store.dispatch(toggleScreensharing(false));
        }
        break;
    }
    }

    return next(action);
});

type NativeVideoEffectSelection = { effect: string; trackId: string; } | undefined;

/**
 * Applies the native video effect named by `nativeVideoEffect` to the local front camera track,
 * again whenever the track, the camera or the effect changes, unless `virtualBackground.disabled`.
 * The host app registers the processor with the SDK; react-native-webrtc chains it into the camera capturer.
 */
StateListenerRegistry.register(
    /* selector */ (state): NativeVideoEffectSelection => {
        const { nativeVideoEffect, virtualBackground } = state['features/base/config'];
        const frontCamera = state['features/base/media'].video.facingMode !== CAMERA_FACING_MODE.ENVIRONMENT;
        const effect = virtualBackground?.disabled || !frontCamera ? '' : nativeVideoEffect ?? '';
        const jitsiTrack = getLocalJitsiVideoTrack(state);
        const track = jitsiTrack?.videoType === VIDEO_TYPE.CAMERA ? jitsiTrack.getTrack() : undefined;

        return track ? { effect, trackId: track.id } : undefined;
    },
    /* listener */ (selection: NativeVideoEffectSelection, store, previousSelection: NativeVideoEffectSelection) => {
        if (!selection) {
            return;
        }

        // A new track starts without effects; only clear one that had an effect.
        if (!selection.effect && previousSelection?.trackId !== selection.trackId) {
            return;
        }
        const track = getLocalJitsiVideoTrack(store.getState())?.getTrack();

        if (typeof track?._setVideoEffects !== 'function') {
            logger.warn(`Cannot set native video effect "${selection.effect}" on track ${selection.trackId}`);

            return;
        }

        // Android: null removes the processor chain; iOS accepts only a list.
        const noEffects = Platform.OS === 'android' ? null : [];

        logger.info(selection.effect
            ? `Applying native video effect "${selection.effect}" to track ${selection.trackId}`
            : `Removing native video effect from track ${selection.trackId}`);
        track._setVideoEffects(selection.effect ? [ selection.effect ] : noEffects);
    },
    { deepEquals: true }
);

/**
 * Mutes or unmutes a local track with a specific media type.
 *
 * @param {Store} store - The redux store in which the specified action is dispatched.
 * @param {Action} action - The redux action dispatched in the specified store.
 * @private
 * @returns {void}
 */
function _setMuted(store: IStore, { ensureTrack, muted }: {
    ensureTrack: boolean; muted: boolean; }) {
    const { dispatch, getState } = store;
    const state = getState();
    const localTrack = getLocalTrack(state['features/base/tracks'], MEDIA_TYPE.AUDIO, /* includePending */ true);

    if (localTrack) {
        // The `jitsiTrack` property will have a value only for a localTrack for which `getUserMedia` has already
        // completed. If there's no `jitsiTrack`, then the `muted` state will be applied once the `jitsiTrack` is
        // created.
        const { jitsiTrack } = localTrack;

        if (jitsiTrack) {
            setTrackMuted(jitsiTrack, muted, state, dispatch)
                .catch(() => dispatch(trackMuteUnmuteFailed(localTrack, muted)));
        }
    } else if (!muted && ensureTrack) {
        dispatch(createLocalTracksA({ devices: [ MEDIA_TYPE.AUDIO ] }));
    }
}
