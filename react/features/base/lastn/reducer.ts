import { CONFERENCE_WILL_JOIN } from '../conference/actionTypes';
import ReducerRegistry from '../redux/ReducerRegistry';

import { SET_LAST_N } from './actionTypes';

export interface ILastNState {
    lastN?: number;
    preferredLastN?: number;
}

ReducerRegistry.register<ILastNState>('features/base/lastn', (state = {}, action): ILastNState => {
    switch (action.type) {
    case CONFERENCE_WILL_JOIN:
        return {};

    case SET_LAST_N: {
        const { lastN } = action;

        return {
            ...state,
            ...action.userSelected && { preferredLastN: lastN },
            lastN
        };
    }
    }

    return state;
});
