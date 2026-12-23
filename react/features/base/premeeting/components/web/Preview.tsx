import React, { ReactNode, useEffect } from 'react';
import { connect } from 'react-redux';

import { IReduxState } from '../../../../app/types';
import Avatar from '../../../avatar/components/Avatar';
import Video from '../../../media/components/web/Video';
import { getLocalParticipant } from '../../../participants/functions';
import { getDisplayName } from '../../../settings/functions.web';
import { getLocalVideoTrack, shouldMirrorLocalVideo } from '../../../tracks/functions.web';

export interface IProps {

    /**
     * Local participant id.
     */
    _participantId: string;

    /**
     * Shown over the video or the avatar.
     */
    children?: ReactNode;

    /**
     * Flag controlling whether the video should be flipped or not.
     */
    flipVideo: boolean;

    /**
     * The name of the user that is about to join.
     */
    name: string;

    /**
     * Flag signaling the visibility of camera preview.
     */
    videoMuted: boolean;

    /**
     * The JitsiLocalTrack to display.
     */
    videoTrack?: Object;
}

/**
 * Component showing the video preview and device status.
 *
 * @param {IProps} props - The props of the component.
 * @returns {ReactElement}
 */
function Preview(props: IProps) {
    const { _participantId, children, flipVideo, name, videoMuted, videoTrack } = props;
    const className = flipVideo ? 'flipVideoX' : '';

    useEffect(() => {
        APP.API.notifyPrejoinVideoVisibilityChanged(Boolean(!videoMuted && videoTrack));
    }, [ videoMuted, videoTrack ]);

    useEffect(() => {
        APP.API.notifyPrejoinLoaded();

        return () => APP.API.notifyPrejoinVideoVisibilityChanged(false);
    }, []);

    return (
        <div id = 'preview'>
            {!videoMuted && videoTrack
                ? (
                    <Video
                        className = { className }
                        id = 'prejoinVideo'
                        videoTrack = {{ jitsiTrack: videoTrack }} />
                )
                : (
                    <Avatar
                        accessibilityAnnounceName = { true }
                        className = 'premeeting-screen-avatar'
                        displayName = { name }
                        participantId = { _participantId }
                        size = { 200 } />
                )}
            {children}
        </div>
    );
}

/**
 * Maps part of the Redux state to the props of this component.
 *
 * @param {Object} state - The Redux state.
 * @param {IProps} ownProps - The own props of the component.
 * @returns {IProps}
 */
function _mapStateToProps(state: IReduxState, ownProps: any) {
    const name = getDisplayName(state);
    const { id: _participantId } = getLocalParticipant(state) ?? {};
    const localVideoTrack = getLocalVideoTrack(state['features/base/tracks'])?.jitsiTrack;

    return {
        _participantId: _participantId ?? '',
        flipVideo: shouldMirrorLocalVideo(state['features/base/settings'].localFlipX, localVideoTrack),
        name,
        videoMuted: ownProps.videoTrack ? ownProps.videoMuted : state['features/base/media'].video.muted,
        videoTrack: ownProps.videoTrack || localVideoTrack
    };
}

export default connect(_mapStateToProps)(Preview);
