// @vitest-environment happy-dom

import { createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../../app/types';
import { CONFERENCE_LEFT, CONFERENCE_WILL_JOIN } from '../conference/actionTypes';
import '../conference/reducer';
import { SET_CONFIG } from '../config/actionTypes';
import { IConfig } from '../config/configType';
import '../config/reducer';
import { CONNECTION_ESTABLISHED, SET_LOCATION_URL } from '../connection/actionTypes';
import '../connection/reducer';
import { participantUpdated } from '../participants/actions';
import { getLocalParticipant } from '../participants/functions';
import '../participants/reducer';
import MiddlewareRegistry from '../redux/MiddlewareRegistry';
import ReducerRegistry from '../redux/ReducerRegistry';
import StateListenerRegistry from '../redux/StateListenerRegistry';
import { encodeToBase64URL } from '../util/httpUtils';

import { setJWT } from './actions';
import logger from './logger';
import './middleware.any';
import './reducer';

// None of these are used by the tests, but loading the real ones pulls in the UI and lib-jitsi-meet.
vi.mock('../../app/actions.any', () => ({}));
vi.mock('../../invite/functions', () => ({}));
vi.mock('../../visitors/actions', () => ({}));
vi.mock('../conference/actions', () => ({}));
vi.mock('../connection/actions', () => ({}));
vi.mock('../i18n/i18next', () => ({ default: {} }));
vi.mock('../lib-jitsi-meet', () => ({ default: {} }));
vi.mock('../tracks/actions.any', () => ({}));
vi.mock('../tracks/functions', () => ({}));

vi.mock('./logger', () => ({ default: { error: vi.fn(), info: vi.fn() } }));

const AVATAR_URL = 'https://example.com/alice.png';
const FEATURES = { recording: true };
const LOCAL_PARTICIPANT = Object.freeze({
    id: 'local',
    local: true,
    name: 'Saved name'
});

const createToken = (payload: object) =>
    `${encodeToBase64URL('{"alg":"none"}')}.${encodeToBase64URL(JSON.stringify(payload))}.signature`;

const METADATA = {
    callee: { name: 'Carol' },
    group: 'group',
    issuer: 'issuer',
    server: 'server',
    tenant: 'tenant',
    user: {
        id: 'jid',
        name: 'Alice'
    }
};
const { issuer, ...METADATA_CONTEXT } = METADATA;
const METADATA_TOKEN = createToken({
    context: {
        ...METADATA_CONTEXT,
        features: FEATURES
    },
    iss: issuer
});

const SERVER_FEATURES_UPDATE = {
    features: FEATURES,
    id: 'local',
    local: true
};

const setUp = (config: IConfig = {}, knownAvatarUrl?: string) => {
    const store = createStore(
        ReducerRegistry.combineReducers(),
        {
            'features/base/config': config,
            'features/base/jwt': { knownAvatarUrl },
            'features/base/participants': {
                local: LOCAL_PARTICIPANT,
                remote: new Map()
            }
        },
        MiddlewareRegistry.applyMiddleware());

    StateListenerRegistry.subscribe(store);

    const getState = () => store.getState() as IReduxState;

    return {
        dispatch: store.dispatch,
        getLocal: () => getLocalParticipant(getState),
        getState
    };
};

describe('jwt middleware', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('token features', () => {
        const openRoom = (path: string, context: object, config: IConfig) => {
            const store = setUp(config);

            store.dispatch({
                locationURL: new URL(`https://meet.example.com/${path}#jwt="${createToken({ context })}"`),
                type: SET_LOCATION_URL
            });

            return store;
        };

        it('are dropped when the token is for another tenant', () => {
            const { getLocal } = openRoom(
                'acme/room', { features: FEATURES, tenant: 'other' }, { tokenRespectTenant: true });

            expect(getLocal()?.features).toEqual({});
        });

        it.each([
            [ 'the tenant matches the URL', 'acme/room', 'acme', true ],
            [ 'the URL has no tenant', 'room', 'acme', true ],
            [ 'the token has no tenant', 'acme/room', undefined, true ],
            [ 'the meeting is a vpaas one', 'vpaas-magic-cookie-1234/room', 'other', true ],
            [ 'tokenRespectTenant is off', 'acme/room', 'other', false ]
        ])('are kept when %s', (_, path, tenant, tokenRespectTenant) => {
            const { getLocal } = openRoom(path, { features: FEATURES, tenant }, { tokenRespectTenant });

            expect(getLocal()?.features).toEqual(FEATURES);
        });

        it('are dropped once a config with tokenRespectTenant is loaded after the URL', () => {
            const { dispatch, getLocal } = openRoom('acme/room', { features: FEATURES, tenant: 'other' }, {});

            expect(getLocal()?.features).toEqual(FEATURES);

            dispatch({
                config: { tokenRespectTenant: true },
                type: SET_CONFIG
            });

            expect(getLocal()?.features).toEqual({});
        });
    });

    describe('visitor role', () => {
        it('makes the connection prefer joining as a visitor', () => {
            const { dispatch, getState } = setUp();

            dispatch(setJWT(createToken({ context: { user: { role: 'visitor' } } })));

            expect(getState()['features/base/connection'].preferVisitor).toBe(true);
        });

        it('is forgotten when a later token has another role', () => {
            const { dispatch, getState } = setUp();

            dispatch(setJWT(createToken({ context: { user: { role: 'visitor' } } })));
            dispatch(setJWT(createToken({ context: { user: { role: 'moderator' } } })));

            expect(getState()['features/base/connection'].preferVisitor).toBeUndefined();
        });
    });

    describe('avatar', () => {
        const token = createToken({
            context: {
                user: {
                    avatar: AVATAR_URL,
                    name: 'Alice'
                }
            }
        });

        it.each([
            [ 'no avatar', undefined ],
            [ 'another avatar', 'https://example.com/old.png' ]
        ])('is not loaded until the connection is established when %s was verified before', (_, knownAvatarUrl) => {
            const { dispatch, getLocal, getState } = setUp({}, knownAvatarUrl);

            dispatch(setJWT(token));

            expect(getLocal()?.name).toBe('Alice');
            expect(getLocal()?.avatarURL).toBeUndefined();

            dispatch({ type: CONNECTION_ESTABLISHED });

            expect(getLocal()?.avatarURL).toBe(AVATAR_URL);
            expect(getState()['features/base/jwt'].delayedLoadOfAvatarUrl).toBeUndefined();
            expect(getState()['features/base/jwt'].knownAvatarUrl).toBe(AVATAR_URL);
        });

        it('is loaded right away when it was verified before', () => {
            const { dispatch, getLocal } = setUp({}, AVATAR_URL);

            dispatch(setJWT(token));

            expect(getLocal()?.avatarURL).toBe(AVATAR_URL);
        });

        const otherAvatarURL = 'https://example.com/bob.png';

        it.each([
            [ 'cleared', undefined, undefined ],
            [ 'replaced by one with no avatar', createToken({ context: { user: { name: 'Bob' } } }), undefined ],
            [ 'replaced by a malformed one', 'malformed', undefined ],
            [
                'replaced by one with another avatar',
                createToken({ context: { user: { avatar: otherAvatarURL } } }),
                otherAvatarURL
            ]
        ])('is not loaded by a later connection when the token is %s first', (_, nextToken, expected) => {
            const { dispatch, getLocal, getState } = setUp();

            dispatch(setJWT(token));
            dispatch(setJWT(nextToken));
            dispatch({ type: CONNECTION_ESTABLISHED });

            expect(getLocal()?.avatarURL).toBe(expected);
            expect(getState()['features/base/jwt'].knownAvatarUrl).toBe(expected);
        });

        it('is not loaded by a later connection when the conference ends first', () => {
            const conference = {};
            const { dispatch, getLocal } = setUp();

            dispatch({
                conference,
                type: CONFERENCE_WILL_JOIN
            });
            dispatch(setJWT(token));
            dispatch({
                conference,
                type: CONFERENCE_LEFT
            });
            dispatch({ type: CONNECTION_ESTABLISHED });

            expect(getLocal()?.avatarURL).toBeUndefined();
        });
    });

    it('logs a malformed token and leaves the local participant unchanged', () => {
        const { dispatch, getLocal } = setUp();

        expect(() => dispatch(setJWT('malformed'))).not.toThrow();
        expect(logger.error).toHaveBeenCalledTimes(1);
        expect(getLocal()).toEqual(LOCAL_PARTICIPANT);
    });

    // APP is undefined here, like on mobile, the only platform where the local participant is reset.
    describe('clearing the token', () => {
        const token = createToken({
            context: {
                features: FEATURES,
                user: {
                    avatar: AVATAR_URL,
                    email: 'alice@example.com',
                    name: 'Alice'
                }
            }
        });

        it('clears the features and the user info set by the token', () => {
            const { dispatch, getLocal } = setUp({}, AVATAR_URL);

            dispatch(setJWT(token));

            expect(getLocal()).toEqual({
                ...LOCAL_PARTICIPANT,
                avatarURL: AVATAR_URL,
                email: 'alice@example.com',
                features: FEATURES,
                name: 'Alice'
            });

            dispatch(setJWT());

            expect(getLocal()).toEqual({
                id: 'local',
                local: true
            });
        });

        it('keeps the user info changed after the token was set', () => {
            const changed = {
                avatarURL: 'https://example.com/bob.png',
                email: 'bob@example.com',
                id: 'local',
                local: true,
                name: 'Bob'
            };
            const { dispatch, getLocal } = setUp({}, AVATAR_URL);

            dispatch(setJWT(token));
            dispatch(participantUpdated(changed));
            dispatch(setJWT());

            expect(getLocal()).toEqual(changed);
        });

        it.each([
            [ 'no user', {} ],
            [ 'a user with no name, email or avatar', { user: { id: 'jid' } } ]
        ])('clears the features of a token with %s', (_, context) => {
            const { dispatch, getLocal } = setUp();

            dispatch(setJWT(createToken({
                context: {
                    ...context,
                    features: FEATURES
                }
            })));

            expect(getLocal()?.features).toEqual(FEATURES);

            dispatch(setJWT());

            expect(getLocal()?.features).toBeUndefined();
            expect(getLocal()?.name).toBe('Saved name');
        });

        it.each([
            [ 'keeps', 'no token was set', undefined, FEATURES ],
            [ 'clears', 'the token was malformed', 'malformed', undefined ],
            [ 'clears', 'the token had no features', createToken({ context: { user: { id: 'jid' } } }), undefined ]
        ])('%s the features from the server when %s', (_, __, previousToken, expected) => {
            const { dispatch, getLocal } = setUp();

            dispatch(setJWT(previousToken));
            dispatch(participantUpdated(SERVER_FEATURES_UPDATE));
            dispatch(setJWT());

            expect(getLocal()?.features).toEqual(expected);
        });

        it('keeps the features from the server when the token was already cleared', () => {
            const { dispatch, getLocal } = setUp();

            dispatch(setJWT(token));
            dispatch(setJWT());
            dispatch(participantUpdated(SERVER_FEATURES_UPDATE));
            dispatch(setJWT());

            expect(getLocal()?.features).toEqual(FEATURES);
        });

        it('clears the decoded token data', () => {
            const { dispatch, getState } = setUp();

            dispatch(setJWT(METADATA_TOKEN));

            expect(getState()['features/base/jwt']).toMatchObject(METADATA);

            dispatch(setJWT());

            expect(getState()['features/base/jwt']).toEqual({});
        });

        it('clears the login', () => {
            const { dispatch, getState } = setUp();

            dispatch(setJWT(createToken({ email: 'alice@example.com' })));

            expect(getState()['features/base/conference'].authLogin).toBe('alice@example.com');

            dispatch(setJWT());

            expect(getState()['features/base/conference'].authLogin).toBeUndefined();
        });
    });

    describe('replacing the token', () => {
        const token = createToken({
            context: {
                features: FEATURES,
                user: { name: 'Alice' }
            }
        });

        it.each([
            [ 'a token with no features', createToken({ context: { user: { id: 'jid' } } }) ],
            [ 'a malformed token', 'malformed' ]
        ])('with %s clears the features and the user info of the previous one', (_, nextToken) => {
            const { dispatch, getLocal } = setUp();

            dispatch(setJWT(token));
            dispatch(setJWT(nextToken));

            expect(getLocal()).toEqual({
                id: 'local',
                local: true
            });

            dispatch(setJWT());

            expect(getLocal()?.features).toBeUndefined();
        });

        it('sets the features and the user info of the new one', () => {
            const features = { transcription: true };
            const { dispatch, getLocal } = setUp();

            dispatch(setJWT(token));
            dispatch(setJWT(createToken({
                context: {
                    features,
                    user: { name: 'Bob' }
                }
            })));

            expect(getLocal()).toEqual({
                ...LOCAL_PARTICIPANT,
                features,
                name: 'Bob'
            });
        });

        it('keeps the user info changed after the previous one was set', () => {
            const { dispatch, getLocal } = setUp();

            dispatch(setJWT(token));
            dispatch(participantUpdated({
                id: 'local',
                local: true,
                name: 'Bob'
            }));
            dispatch(setJWT(createToken({ context: {} })));

            expect(getLocal()?.name).toBe('Bob');
        });

        it('with the same one keeps the features from the server', () => {
            const sameToken = createToken({ context: { user: { name: 'Alice' } } });
            const { dispatch, getLocal } = setUp();

            dispatch(setJWT(sameToken));
            dispatch(participantUpdated(SERVER_FEATURES_UPDATE));
            dispatch(setJWT(sameToken));

            expect(getLocal()).toEqual({
                ...LOCAL_PARTICIPANT,
                features: FEATURES,
                name: 'Alice'
            });
        });
    });

    describe('user id', () => {
        const token = createToken({
            context: {
                user: {
                    id: 'alice',
                    name: 'Alice'
                }
            }
        });

        it.each([
            [ 'is cleared with the token', undefined, undefined ],
            [ 'is cleared by a token with no user id', createToken({ context: { user: { name: 'Bob' } } }), undefined ],
            [ 'is cleared by a malformed token', 'malformed', undefined ],
            [
                'is replaced by the one of the next token',
                createToken({
                    context: {
                        user: {
                            id: 'bob',
                            name: 'Bob'
                        }
                    }
                }),
                'bob'
            ]
        ])('%s', (_, nextToken, expected) => {
            const { dispatch, getLocal } = setUp();

            dispatch(setJWT(token));

            expect(getLocal()?.jwtId).toBe('alice');

            dispatch(setJWT(nextToken));

            expect(getLocal()?.jwtId).toBe(expected);
        });
    });

    describe.each([
        [ 'mobile', undefined ],
        [ 'web', {} ]
    ])('replacing the token on %s', (_, app) => {
        beforeEach(() => {
            vi.stubGlobal('APP', app);
        });

        afterEach(() => {
            vi.unstubAllGlobals();
        });

        it.each([
            [ 'a malformed token', 'malformed', {} ],
            [ 'a token with no context', createToken({ iss: 'other issuer' }), { issuer: 'other issuer' } ],
            [
                'a token with other data',
                createToken({
                    context: {
                        group: 'other group',
                        user: { name: 'Bob' }
                    },
                    iss: 'other issuer'
                }),
                {
                    group: 'other group',
                    issuer: 'other issuer',
                    user: { name: 'Bob' }
                }
            ]
        ])('with %s keeps none of the decoded data of the previous one', (__, nextToken, expected) => {
            const { dispatch, getState } = setUp();

            dispatch(setJWT(METADATA_TOKEN));

            expect(getState()['features/base/jwt']).toMatchObject(METADATA);

            dispatch(setJWT(nextToken));

            expect(getState()['features/base/jwt']).toEqual({
                ...expected,
                jwt: nextToken
            });
        });
    });

    describe('on web', () => {
        beforeEach(() => {
            vi.stubGlobal('APP', {});
        });

        afterEach(() => {
            vi.unstubAllGlobals();
        });

        it.each([
            [ 'clearing', undefined ],
            [ 'replacing', createToken({ context: {} }) ]
        ])('%s the token clears its decoded data but does not reset the local participant', (_, nextToken) => {
            const { dispatch, getLocal, getState } = setUp();

            dispatch(setJWT(METADATA_TOKEN));

            const local = getLocal();

            expect(local).toMatchObject({
                features: FEATURES,
                name: 'Alice'
            });

            dispatch(setJWT(nextToken));

            expect(getLocal()).toEqual(local);
            expect(getState()['features/base/jwt']).toEqual({ jwt: nextToken });
        });
    });

    describe('user info outside the token context', () => {
        const userInfo = {
            email: 'alice@example.com',
            name: 'Alice',
            picture: AVATAR_URL
        };

        it('is used when tokenGetUserInfoOutOfContext is on', () => {
            const { dispatch, getLocal, getState } = setUp({ tokenGetUserInfoOutOfContext: true });

            dispatch(setJWT(createToken(userInfo)));

            expect(getLocal()).toEqual({
                ...LOCAL_PARTICIPANT,
                avatarURL: AVATAR_URL,
                email: 'alice@example.com',
                name: 'Alice'
            });
            expect(getState()['features/base/conference'].authLogin).toBe('alice@example.com');
        });

        it('only sets the login when tokenGetUserInfoOutOfContext is off', () => {
            const { dispatch, getLocal, getState } = setUp();

            dispatch(setJWT(createToken(userInfo)));

            expect(getLocal()).toEqual(LOCAL_PARTICIPANT);
            expect(getState()['features/base/conference'].authLogin).toBe('alice@example.com');
        });

        it('does not override the user in the context', () => {
            const { dispatch, getLocal } = setUp({ tokenGetUserInfoOutOfContext: true });

            dispatch(setJWT(createToken({
                ...userInfo,
                context: { user: { name: 'Bob' } }
            })));

            expect(getLocal()).toEqual({
                ...LOCAL_PARTICIPANT,
                name: 'Bob'
            });
        });
    });
});
