import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { SET_DYNAMIC_BRANDING_DATA } from './actionTypes';
import './reducer';

const reducer = ReducerRegistry._elements['features/dynamic-branding'];

describe('dynamic-branding reducer', () => {
    it('keeps the default transcription language from the branding data', () => {
        const action = {
            type: SET_DYNAMIC_BRANDING_DATA,
            value: { defaultTranscriptionLanguage: 'de' }
        };
        const state: IReduxState['features/dynamic-branding'] = reducer(undefined, action);

        expect(state.defaultTranscriptionLanguage).toBe('de');
    });

    it('leaves the default transcription language unset when the branding data has none', () => {
        const action = {
            type: SET_DYNAMIC_BRANDING_DATA,
            value: {}
        };
        const state: IReduxState['features/dynamic-branding'] = reducer(undefined, action);

        expect(state.defaultTranscriptionLanguage).toBeUndefined();
    });
});
