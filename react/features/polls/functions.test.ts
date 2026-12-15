import { describe, expect, it, vi } from 'vitest';

// These imports pull in i18n, which is not initialized in a unit test. The size check does not use them.
vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: () => undefined,
    isLocalParticipantModerator: () => false
}));

vi.mock('../base/jwt/functions', () => ({
    isJwtFeatureEnabled: () => false
}));

vi.mock('../base/connection/functions', () => ({
    isServerFeatureSupported: () => false
}));

vi.mock('../visitors/functions', () => ({
    iAmVisitor: () => false
}));

import { POLL_PAYLOAD_LIMIT } from './constants';
import { isPollPayloadTooLarge } from './functions';
import { IAnswerData } from './types';

function newPollBody(question: string, answer: string): string {
    const answers: IAnswerData[] = [
        { name: answer },
        { name: `${answer}2` }
    ];

    return JSON.stringify({
        answers,
        command: 'new-poll',
        pollId: 'poll',
        question,
        type: 'polls'
    });
}

function textOfByteLength(unit: string, target: number): { answer: string; question: string; } {
    const answer = unit;
    let question = '';
    const size = () => new TextEncoder().encode(newPollBody(question, answer)).length;
    const step = new TextEncoder().encode(unit).length;

    // A 3-byte character can jump over the target, so the last bytes are ASCII.
    while (size() + step <= target) {
        question += unit;
    }

    while (size() < target) {
        question += 'x';
    }

    return { answer,
        question };
}

describe('isPollPayloadTooLarge', () => {
    it.each([
        [ 'ASCII', 'a' ],
        [ '3-byte characters', 'あ' ]
    ])('is false just under 1024 bytes and true at 1024 bytes for %s', (_label, unit) => {
        const under = textOfByteLength(unit, POLL_PAYLOAD_LIMIT - 1);
        const atLimit = textOfByteLength(unit, POLL_PAYLOAD_LIMIT);
        const underBody = newPollBody(under.question, under.answer);
        const atLimitBody = newPollBody(atLimit.question, atLimit.answer);

        expect(new TextEncoder().encode(underBody).length).toBe(POLL_PAYLOAD_LIMIT - 1);
        expect(new TextEncoder().encode(atLimitBody).length).toBe(POLL_PAYLOAD_LIMIT);
        expect(isPollPayloadTooLarge('poll', under.question, [
            { name: under.answer },
            { name: `${under.answer}2` }
        ])).toBe(false);
        expect(isPollPayloadTooLarge('poll', atLimit.question, [
            { name: atLimit.answer },
            { name: `${atLimit.answer}2` }
        ])).toBe(true);
    });
});
