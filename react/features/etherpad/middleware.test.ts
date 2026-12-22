import { afterEach, describe, expect, it, vi } from 'vitest';

const { registeredListeners } = vi.hoisted(() => ({
    registeredListeners: [] as Array<{ listener: Function; selector: Function; }>
}));

vi.mock('../base/conference/functions', () => ({
    getCurrentConference: vi.fn()
}));
vi.mock('../base/util/uri', () => ({
    sanitizeUrl: vi.fn()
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
