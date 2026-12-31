// @vitest-environment jsdom

import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, applyMiddleware, combineReducers, createStore } from 'redux';
import thunk from 'redux-thunk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openDialog } from '../../../../base/dialog/actions';
import '../../../../base/dialog/reducer';
import ReducerRegistry from '../../../../base/redux/ReducerRegistry';
import { setPendingConsent } from '../../../actions.any';
import '../../../reducer';

import RecordingConsentDialog from './RecordingConsentDialog';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../../base/ui/components/web/BaseDialog', () => ({
    default: ({ children }: { children: React.ReactNode; }) => <div>{ children }</div>
}));
vi.mock('../../../../base/media/actions', () => {
    const create = (type: string) => (value: unknown) => ({ type, value });

    return {
        setAudioMuted: create('audioMuted'),
        setAudioUnmutePermissions: create('audioBlocked'),
        setVideoMuted: create('videoMuted'),
        setVideoUnmutePermissions: create('videoBlocked')
    };
});
vi.mock('../../../actions.any', () => ({
    setPendingConsent: (pendingConsent?: Object) => ({ pendingConsent, type: 'SET_PENDING_CONSENT' })
}));
vi.mock('..', () => ({ RecordingTranscriptionDialog: () => null }));

const consentProps = { audioWasMuted: false, videoWasMuted: true };
const elements = ReducerRegistry._elements as any;

let container: HTMLElement;
let root: Root;

/**
 * Renders the open consent dialog, with its request stored as unanswered.
 *
 * @returns {Object} The actions dispatched after that, and every state in which the request looked unanswered while no
 * dialog was open, i.e. in which it would be asked again.
 */
function renderDialog() {
    const actions: AnyAction[] = [];
    const askedAgain: unknown[] = [];
    const store = createStore(combineReducers({
        'features/base/config': (state = {}) => state,
        'features/base/dialog': elements['features/base/dialog'],
        'features/recording': elements['features/recording']
    }), applyMiddleware(thunk, () => next => action => {
        actions.push(action);

        return next(action);
    }));

    store.dispatch(openDialog('RecordingConsentDialog', RecordingConsentDialog, consentProps));
    store.dispatch(setPendingConsent(consentProps));
    actions.length = 0;

    store.subscribe(() => {
        const state = store.getState() as any;

        if (state['features/recording'].pendingConsent && !state['features/base/dialog'].component) {
            askedAgain.push(state);
        }
    });

    flushSync(() => root.render(
        <Provider store = { store }>
            <RecordingConsentDialog />
        </Provider>
    ));

    return { actions, askedAgain, store: store as any };
}

const clickButton = (label: string) =>
    container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)?.click();

describe('RecordingConsentDialog', () => {
    beforeEach(() => {
        vi.stubGlobal('APP', { API: { notifyRecordingConsentDialogOpen: vi.fn() } });
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        flushSync(() => root.unmount());
        container.remove();
        vi.unstubAllGlobals();
    });

    it.each([
        [ 'dialog.Understand', [] ],
        [ 'dialog.UnderstandAndUnmute', [
            { type: 'audioMuted', value: false },
            { type: 'videoMuted', value: true }
        ] ]
    ])('is answered and closed by "%s", without being asked again', (label, muteActions) => {
        const { actions, askedAgain, store } = renderDialog();

        clickButton(label);

        expect(actions).toContainEqual({ type: 'audioBlocked', value: false });
        expect(actions).toContainEqual({ type: 'videoBlocked', value: false });
        expect(actions.filter(({ type }) => type.endsWith('Muted'))).toEqual(muteActions);
        expect(store.getState()['features/recording'].pendingConsent).toBeUndefined();
        expect(store.getState()['features/base/dialog'].component).toBeUndefined();
        expect(askedAgain).toEqual([]);
    });
});
