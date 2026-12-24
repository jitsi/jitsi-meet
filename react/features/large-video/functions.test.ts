import '../base/participants/testMocks';

import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import { IParticipant } from '../base/participants/types';

import { getLargeVideoParticipant } from './functions';

describe('getLargeVideoParticipant', () => {
    const local: IParticipant = {
        id: 'local1',
        local: true,
        name: 'Local'
    };
    const remote: IParticipant = {
        id: 'remote1',
        name: 'Remote'
    };
    const createState = (participantId?: string) => ({
        'features/base/participants': {
            local,
            remote: new Map([ [ remote.id, remote ] ])
        },
        'features/large-video': { participantId }
    }) as unknown as IReduxState;

    it('returns the selected remote participant', () => {
        expect(getLargeVideoParticipant(createState(remote.id))).toBe(remote);
    });

    it('returns the local participant when selected', () => {
        expect(getLargeVideoParticipant(createState(local.id))).toBe(local);
    });

    it('returns undefined when no participant is selected', () => {
        expect(getLargeVideoParticipant(createState())).toBeUndefined();
    });

    it('returns undefined when the selected participant is no longer in the meeting', () => {
        expect(getLargeVideoParticipant(createState('missing'))).toBeUndefined();
    });
});
