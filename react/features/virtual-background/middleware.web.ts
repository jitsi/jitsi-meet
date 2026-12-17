import { MEDIA_TYPE, VIDEO_TYPE } from '../base/media/constants';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import { TRACK_ADDED } from '../base/tracks/actionTypes';
import { showWarningNotification } from '../notifications/actions';
import { NOTIFICATION_TIMEOUT_TYPE } from '../notifications/constants';

import { backgroundEffectFailed } from './actions';
import { isBackgroundTypeSupported } from './functions';
import logger from './logger';

/**
 * Warns when a camera track (on join, a camera switch, etc.) is added without the background it should carry.
 */
MiddlewareRegistry.register(store => next => action => {
    const result = next(action);

    if (action.type !== TRACK_ADDED) {
        return result;
    }

    const { jitsiTrack, local, mediaType, videoType } = action.track;
    const state = store.getState();
    const background = state['features/virtual-background'];

    if (!local || mediaType !== MEDIA_TYPE.VIDEO || videoType !== VIDEO_TYPE.CAMERA
            || !background.backgroundEffectEnabled || jitsiTrack?._streamEffect) {
        return result;
    }

    if (isBackgroundTypeSupported(state, background.backgroundType)) {
        // Keep the saved choice after a temporary failure, so the next camera track or join retries.
        logger.warn('[VirtualBackground] Camera track added without its background effect');
        store.dispatch(showWarningNotification(
            { titleKey: 'virtualBackground.backgroundEffectError' },
            NOTIFICATION_TIMEOUT_TYPE.LONG
        ));
    } else {
        store.dispatch(backgroundEffectFailed(undefined, `${background.backgroundType} background not supported`));
    }

    return result;
});
