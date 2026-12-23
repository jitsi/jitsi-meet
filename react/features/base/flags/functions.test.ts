import { describe, expect, it } from 'vitest';

import { IReduxState } from '../../app/types';

import { getFeatureFlag } from './functions';

describe('flags functions', () => {
    it('returns the flag value from redux state when defined, including false', () => {
        const state = {
            'features/base/app': { app: undefined },
            'features/base/flags': {
                'chat.enabled': false,
                'invite.enabled': true
            }
        } as unknown as IReduxState;

        expect(getFeatureFlag(state, 'chat.enabled', true)).toBe(false);
        expect(getFeatureFlag(state, 'invite.enabled', false)).toBe(true);
    });

    it('falls back to app props flags when not set in redux state', () => {
        const state = {
            'features/base/app': {
                app: {
                    props: {
                        flags: {
                            'pip.enabled': true
                        }
                    }
                }
            },
            'features/base/flags': {}
        } as unknown as IReduxState;

        expect(getFeatureFlag(state, 'pip.enabled', false)).toBe(true);
    });

    it('returns false from app props instead of falling back to defaultValue', () => {
        const state = {
            'features/base/app': {
                app: {
                    props: {
                        flags: {
                            'pip.enabled': false
                        }
                    }
                }
            },
            'features/base/flags': {}
        } as unknown as IReduxState;

        expect(getFeatureFlag(state, 'pip.enabled', true)).toBe(false);
    });

    it('prefers the redux state value over app props when both define the flag', () => {
        const state = {
            'features/base/app': {
                app: {
                    props: {
                        flags: {
                            'pip.enabled': false
                        }
                    }
                }
            },
            'features/base/flags': {
                'pip.enabled': true
            }
        } as unknown as IReduxState;

        expect(getFeatureFlag(state, 'pip.enabled', false)).toBe(true);
    });

    it('returns defaultValue when flag is missing from both redux state and app props', () => {
        const state = {
            'features/base/app': { app: undefined },
            'features/base/flags': {}
        } as unknown as IReduxState;

        expect(getFeatureFlag(state, 'missing.flag', true)).toBe(true);
        expect(getFeatureFlag(state, 'missing.flag', false)).toBe(false);
        expect(getFeatureFlag(state, 'missing.flag')).toBeUndefined();
    });
});
