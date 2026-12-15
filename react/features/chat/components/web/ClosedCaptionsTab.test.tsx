// @vitest-environment happy-dom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { applyMiddleware, createStore } from 'redux';
import thunk from 'redux-thunk';
import { expect, it, vi } from 'vitest';

import ReducerRegistry from '../../../base/redux/ReducerRegistry';
import { SET_REQUESTING_SUBTITLES } from '../../../subtitles/actionTypes';
import { setRequestingSubtitles, setSubtitlesError } from '../../../subtitles/actions.any';
import '../../../subtitles/reducer';
import { ChatTabs } from '../../constants';

import ClosedCaptionsTab from './ClosedCaptionsTab';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../base/i18n/i18next', () => ({ DEFAULT_LANGUAGE: 'en' }));
vi.mock('../../../base/icons/svg', () => ({ IconSubtitles: () => null }));
vi.mock('../../../base/tooltip/components/Tooltip', () => ({ default: () => null }));
vi.mock('../../../e2ee/functions', () => ({ isE2EEOnInMeeting: () => false }));
vi.mock('../../../jaas/actions', () => ({ maybeShowPremiumFeatureDialog: () => () => false }));
vi.mock('../../../recording/components/Recording', () => ({ RecordingTranscriptionDialog: () => null }));
vi.mock('../../../subtitles/components/web/LanguageSelector', () => ({ default: () => null }));
vi.mock('../../../subtitles/functions.any', () => ({ canStartSubtitles: () => true }));
vi.mock('../../../transcribing/functions', () => ({ isTranscribing: () => false }));
vi.mock('../../functions', () => ({ getFocusedTab: () => ChatTabs.CLOSED_CAPTIONS }));
vi.mock('./SubtitlesMessagesContainer', () => ({ SubtitlesMessagesContainer: () => null }));

// @types/react 17 does not declare act.
const { act } = React as unknown as { act: (callback: () => void) => void; };

it('requests captions once on double click and allows a retry after a failed start', ({ onTestFinished }) => {
    const store = createStore(ReducerRegistry.combineReducers({
        'features/base/conference': () => ({})
    }), applyMiddleware(thunk));
    const dispatch = vi.spyOn(store, 'dispatch');
    const starts = () => dispatch.mock.calls.filter(([ action ]) => action.type === SET_REQUESTING_SUBTITLES
        && action.enabled);
    const container = document.createElement('div');
    const root = createRoot(container);

    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    onTestFinished(() => {
        act(() => root.unmount());
        vi.unstubAllGlobals();
    });
    act(() => root.render(
        <Provider store = { store }>
            <ClosedCaptionsTab />
        </Provider>
    ));

    const button = container.querySelector('button') as HTMLButtonElement;

    act(() => button.click());
    act(() => button.click());
    expect(starts()).toHaveLength(1);
    expect(button.disabled).toBe(true);

    act(() => {
        store.dispatch(setRequestingSubtitles(false, false, null));
        store.dispatch(setSubtitlesError(true));
    });
    expect(button.disabled).toBe(false);

    act(() => button.click());
    expect(starts()).toHaveLength(2);
    expect(button.disabled).toBe(true);
});
