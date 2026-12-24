import { AnyAction } from 'redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CONNECTION_FAILED } from '../base/connection/actionTypes';
import { hangup } from '../base/connection/actions.web';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';

import './middleware.web';

vi.mock('i18next', () => ({ default: { t: (key: string) => key } }));
vi.mock('../base/connection/actions.web', () => ({
    hangup: vi.fn(() => ({ type: 'HANGUP' }))
}));
vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiConnectionErrors: { PASSWORD_REQUIRED: 'connection.passwordRequired' }
}));
vi.mock('../base/participants/functions', () => ({}));
vi.mock('../base/tracks/actions.web', () => ({}));
vi.mock('../prejoin/functions', () => ({
    isPrejoinPageVisible: (state: any) => state['features/prejoin'].showPrejoin
}));
vi.mock('./middleware.any', () => ({}));

/**
 * Runs a CONNECTION_FAILED action through the middleware.
 *
 * @param {Object} options - The error name, the jwt and whether the prejoin page is visible.
 * @returns {Array<string>} The types of the actions, in the order they were handled.
 */
function failConnection({ jwt, name = 'connection.passwordRequired', showPrejoin = false }: {
    jwt?: string; name?: string; showPrejoin?: boolean;
}) {
    const handled: string[] = [];
    const store: any = {
        dispatch: (action: AnyAction) => handled.push(action.type),
        getState: () => ({
            'features/base/jwt': { jwt },
            'features/prejoin': { showPrejoin }
        })
    };
    const next: any = (action: AnyAction) => {
        handled.push(action.type);

        return action;
    };

    (MiddlewareRegistry as any)._elements.reduceRight(
        (chain: any, middleware: any) => middleware(store)(chain), next)({
        error: { name },
        type: CONNECTION_FAILED
    });

    return handled;
}

describe('conference middleware on CONNECTION_FAILED', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('leaves the meeting with a reason when the token is rejected', () => {
        expect(failConnection({ jwt: 'token' })).toEqual([ CONNECTION_FAILED, 'HANGUP' ]);
        expect(hangup).toHaveBeenCalledWith(true, 'dialog.tokenAuthFailed', true);
    });

    it.each([
        [ 'there is no token', {} ],
        [ 'the connection failed for another reason', { jwt: 'token', name: 'connection.otherError' } ],
        [ 'the prejoin page is visible', { jwt: 'token', showPrejoin: true } ]
    ])('stays when %s', (_, options) => {
        expect(failConnection(options)).toEqual([ CONNECTION_FAILED ]);
        expect(hangup).not.toHaveBeenCalled();
    });
});
