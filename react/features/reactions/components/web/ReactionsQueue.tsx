import React, { useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { removeReactions } from '../../actions.any';
import { getReactionsQueue } from '../../functions.any';

import ReactionEmoji from './ReactionEmoji';

/**
 * How long a reaction is displayed, in milliseconds. Matches the duration of the CSS animations of the reactions.
 */
const REACTION_DURATION = 5000;

/**
 * Displays the queued reactions and removes them from the queue when their animations are over.
 *
 * @returns {ReactElement}
 */
const ReactionsQueue = () => {
    const dispatch = useDispatch();
    const queue = useSelector(getReactionsQueue);
    const scheduled = useRef(new Set<string>());

    useEffect(() => {
        const added = queue.map(({ uid }) => uid).filter(uid => !scheduled.current.has(uid));

        if (!added.length) {
            return;
        }

        added.forEach(uid => scheduled.current.add(uid));

        // One timer for all the reactions which arrived together, so that they are removed with a single store update.
        // It is not cleared on unmount, because the reactions have to leave the queue even if they aren't displayed.
        setTimeout(() => {
            added.forEach(uid => scheduled.current.delete(uid));
            dispatch(removeReactions(added));
        }, REACTION_DURATION);
    }, [ dispatch, queue ]);

    return (
        <>
            {queue.map(({ reaction, uid }, index) => (<ReactionEmoji
                index = { index }
                key = { uid }
                reaction = { reaction }
                uid = { uid } />))}
        </>
    );
};

export default ReactionsQueue;
