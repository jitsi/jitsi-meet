import { useEffect, useRef } from 'react';
import { useDispatch } from 'react-redux';

import { resetUnreadPollsCount, setPollFormOpen } from './actions';

/**
 * Records that the form which creates or edits a poll is shown in place of the list, so that the polls which arrive
 * meanwhile stay unread.
 *
 * @param {boolean} open - Whether the form is shown.
 * @returns {void}
 */
export function usePollFormOpen(open: boolean) {
    const dispatch = useDispatch();
    const wasOpen = useRef(false);

    useEffect(() => {
        if (open) {
            dispatch(setPollFormOpen(true));

            return () => {
                dispatch(setPollFormOpen(false));
            };
        }
    }, [ open ]);

    // Save and Cancel bring the list back, with the polls which arrived while the form was open.
    useEffect(() => {
        if (wasOpen.current && !open) {
            dispatch(resetUnreadPollsCount());
        }

        wasOpen.current = open;
    }, [ open ]);
}
