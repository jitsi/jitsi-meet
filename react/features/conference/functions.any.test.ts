import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';

import { arePollsDisabled, shouldDisplayNotifications } from './functions.any';

const inviteState = (calleeInfoVisible: boolean) => ({
    'features/invite': {
        calleeInfoVisible
    }
}) as unknown as IReduxState;

const pollsState = (isSupported: boolean | undefined, disablePolls?: boolean) => ({
    'features/base/conference': {
        conference: {
            getPolls: () => (isSupported === undefined ? undefined : {
                isSupported: () => isSupported
            })
        }
    },
    'features/base/config': disablePolls === undefined ? {} : { disablePolls }
}) as unknown as IReduxState;

describe('features/conference functions.any', () => {
    describe('shouldDisplayNotifications', () => {
        it('returns true when calleeInfoVisible is false', () => {
            expect(shouldDisplayNotifications(inviteState(false))).toBe(true);
        });

        it('returns false when calleeInfoVisible is true', () => {
            expect(shouldDisplayNotifications(inviteState(true))).toBe(false);
        });

        it('accepts a getState function', () => {
            expect(shouldDisplayNotifications(() => inviteState(false))).toBe(true);
        });
    });

    describe('arePollsDisabled', () => {
        it('returns true when conference is undefined', () => {
            const state = {
                'features/base/conference': {},
                'features/base/config': { disablePolls: false }
            } as unknown as IReduxState;

            expect(arePollsDisabled(state)).toBe(true);
        });

        it('returns true when getPolls() returns undefined', () => {
            expect(arePollsDisabled(pollsState(undefined, false))).toBe(true);
        });

        it('returns true when polls are not supported by the conference', () => {
            expect(arePollsDisabled(pollsState(false, false))).toBe(true);
        });

        it('returns true when disablePolls is true in config', () => {
            expect(arePollsDisabled(pollsState(true, true))).toBe(true);
        });

        it('returns false when polls are supported and disablePolls is false', () => {
            expect(arePollsDisabled(pollsState(true, false))).toBe(false);
        });

        it('returns false when polls are supported and disablePolls is not set', () => {
            expect(arePollsDisabled(() => pollsState(true))).toBe(false);
        });
    });
});
