import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';

import { arePollsDisabled, shouldDisplayNotifications } from './functions.any';

describe('features/conference functions.any', () => {
    describe('shouldDisplayNotifications', () => {
        it('returns true when calleeInfoVisible is false', () => {
            const state = {
                'features/invite': {
                    calleeInfoVisible: false
                }
            } as unknown as IReduxState;

            expect(shouldDisplayNotifications(state)).toBe(true);
        });

        it('returns false when calleeInfoVisible is true', () => {
            const state = {
                'features/invite': {
                    calleeInfoVisible: true
                }
            } as unknown as IReduxState;

            expect(shouldDisplayNotifications(state)).toBe(false);
        });

        it('accepts a getState function', () => {
            const state = {
                'features/invite': {
                    calleeInfoVisible: false
                }
            } as unknown as IReduxState;

            expect(shouldDisplayNotifications(() => state)).toBe(true);
        });
    });

    describe('arePollsDisabled', () => {
        it('returns true when conference is undefined', () => {
            const state = {
                'features/base/conference': {},
                'features/base/config': {
                    disablePolls: false
                }
            } as unknown as IReduxState;

            expect(arePollsDisabled(state)).toBe(true);
        });

        it('returns true when polls are not supported by the conference', () => {
            const state = {
                'features/base/conference': {
                    conference: {
                        getPolls: () => ({
                            isSupported: () => false
                        })
                    }
                },
                'features/base/config': {
                    disablePolls: false
                }
            } as unknown as IReduxState;

            expect(arePollsDisabled(state)).toBe(true);
        });

        it('returns true when disablePolls is true in config', () => {
            const state = {
                'features/base/conference': {
                    conference: {
                        getPolls: () => ({
                            isSupported: () => true
                        })
                    }
                },
                'features/base/config': {
                    disablePolls: true
                }
            } as unknown as IReduxState;

            expect(arePollsDisabled(state)).toBe(true);
        });

        it('returns false when polls are supported and disablePolls is false', () => {
            const state = {
                'features/base/conference': {
                    conference: {
                        getPolls: () => ({
                            isSupported: () => true
                        })
                    }
                },
                'features/base/config': {
                    disablePolls: false
                }
            } as unknown as IReduxState;

            expect(arePollsDisabled(state)).toBe(false);
        });

        it('returns undefined when polls are supported and disablePolls is not set', () => {
            const state = {
                'features/base/conference': {
                    conference: {
                        getPolls: () => ({
                            isSupported: () => true
                        })
                    }
                },
                'features/base/config': {}
            } as unknown as IReduxState;

            expect(arePollsDisabled(() => state)).toBeUndefined();
        });
    });
});

