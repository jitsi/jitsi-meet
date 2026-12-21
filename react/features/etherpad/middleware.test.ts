import { createStore } from 'redux';
import { afterEach, assert, describe, expect, it, vi } from 'vitest';

import { CONFERENCE_JOIN_IN_PROGRESS } from '../base/conference/actionTypes';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';

const { registeredListeners } = vi.hoisted(() => ({
    registeredListeners: [] as Array<{ listener: Function; selector: Function; }>
}));

vi.mock('../base/conference/functions', () => ({
    getCurrentConference: vi.fn()
}));

vi.mock('../base/redux/StateListenerRegistry', () => ({
    default: {
        register: (selector: Function, listener: Function) => {
            registeredListeners.push({
                selector,
                listener
            });
        }
    }
}));

import { SET_DOCUMENT_EDITING_STATUS, SET_DOCUMENT_URL } from './actionTypes';
import './middleware';

describe('etherpad middleware', () => {
    const { listener } = registeredListeners[registeredListeners.length - 1];

    afterEach(() => {
        delete (globalThis as any).APP;
    });

    const receiveCommand = (etherpadBase?: string) => {
        const listeners = new Map<string, (command: { value: string; }) => void>();
        const conference = { addCommandListener: listeners.set.bind(listeners) };
        const recordAction = vi.fn();
        const initEtherpad = vi.fn();
        const store = createStore(() => ({
            'features/base/config': { etherpad_base: etherpadBase, openSharedDocumentOnJoin: true }
        }), MiddlewareRegistry.applyMiddleware(() => next => action => {
            recordAction(action);

            return next(action);
        }));

        (globalThis as any).APP = { UI: { initEtherpad } };
        store.dispatch({ type: CONFERENCE_JOIN_IN_PROGRESS, conference });
        recordAction.mockClear();
        const onCommand = listeners.get('etherpad');

        assert.isDefined(onCommand);
        onCommand({ value: 'meeting-notes' });

        return { dispatch: recordAction, initEtherpad };
    };

    it('ignores the document command when no Etherpad base is configured', () => {
        const { dispatch, initEtherpad } = receiveCommand();

        expect(initEtherpad).not.toHaveBeenCalled();
        expect(dispatch).not.toHaveBeenCalled();
    });

    it('sets the document URL with configured options before initializing Etherpad', () => {
        const { dispatch, initEtherpad } = receiveCommand('https://pad.example.com/p/?showChat=false');

        expect(dispatch).toHaveBeenCalledWith({
            type: SET_DOCUMENT_URL,
            documentUrl: 'https://pad.example.com/p/meeting-notes?showChat=false'
        });
        expect(initEtherpad).toHaveBeenCalledTimes(1);
        expect(dispatch).toHaveBeenCalledBefore(initEtherpad);
    });

    it('resets the shared document and removes the web frame when the conference changes', () => {
        const dispatch = vi.fn();
        const disposeEtherpad = vi.fn();

        (globalThis as any).APP = { UI: { disposeEtherpad } };

        listener({ id: 'breakout' }, { dispatch }, { id: 'main' });

        expect(dispatch).toHaveBeenCalledWith({
            type: SET_DOCUMENT_URL,
            documentUrl: undefined
        });
        expect(dispatch).toHaveBeenCalledWith({
            type: SET_DOCUMENT_EDITING_STATUS,
            editing: false
        });
        expect(disposeEtherpad).toHaveBeenCalledTimes(1);
    });

    it('does nothing on the first conference', () => {
        const dispatch = vi.fn();
        const disposeEtherpad = vi.fn();

        (globalThis as any).APP = { UI: { disposeEtherpad } };

        listener({ id: 'main' }, { dispatch }, undefined);

        expect(dispatch).not.toHaveBeenCalled();
        expect(disposeEtherpad).not.toHaveBeenCalled();
    });

    it('resets the shared document without APP (native)', () => {
        const dispatch = vi.fn();

        listener(undefined, { dispatch }, { id: 'main' });

        expect(dispatch).toHaveBeenCalledTimes(2);
    });
});
