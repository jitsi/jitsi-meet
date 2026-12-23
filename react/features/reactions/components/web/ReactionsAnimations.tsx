import React from 'react';
import { useSelector } from 'react-redux';

import { isReactionsEnabled, shouldDisplayReactionsButtons } from '../../functions.any';

import ReactionsQueue from './ReactionsQueue';

/**
 * Renders the reactions animations in the case when there is no buttons displayed.
 *
 * @returns {ReactNode}
 */
export default function ReactionAnimations() {
    const _shouldDisplayReactionsButtons = useSelector(shouldDisplayReactionsButtons);
    const reactionsEnabled = useSelector(isReactionsEnabled);

    if (reactionsEnabled && !_shouldDisplayReactionsButtons) {
        return (<div className = 'reactions-animations-container'>
            <ReactionsQueue />
        </div>);
    }

    return null;
}
