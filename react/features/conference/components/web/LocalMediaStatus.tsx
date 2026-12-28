import React from 'react';
import { useSelector } from 'react-redux';

import { IReduxState } from '../../../app/types';
import { getIsLobbyVisible } from '../../../lobby/functions';
import { isPrejoinPageVisible } from '../../../prejoin/functions.web';

import LocalTrackStatus from './LocalTrackStatus';

/**
 * Mount the live regions only inside the active meeting.
 *
 * @returns {ReactElement | null}
 */
export default function LocalMediaStatus() {
    const inMeeting = useSelector((state: IReduxState) =>
        Boolean(state['features/base/conference'].conference) && !getIsLobbyVisible(state) && !isPrejoinPageVisible(state));

    return inMeeting ? (
        <>
            <LocalTrackStatus mediaType = 'audio' />
            <LocalTrackStatus mediaType = 'video' />
        </>
    ) : null;
}
