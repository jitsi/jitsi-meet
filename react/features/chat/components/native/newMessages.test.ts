import { describe, expect, it } from 'vitest';

import { MESSAGE_TYPE_LOCAL, MESSAGE_TYPE_REMOTE } from '../../constants';

import { getFirstIncomingMessageId } from './newMessages';

describe('getFirstIncomingMessageId', () => {
    const old = { messageId: 'old', messageType: MESSAGE_TYPE_REMOTE };
    const first = { messageId: 'first', messageType: MESSAGE_TYPE_REMOTE };
    const latest = { messageId: 'latest', messageType: MESSAGE_TYPE_REMOTE };

    it('returns the oldest new remote message in a newest-first list', () => {
        expect(getFirstIncomingMessageId([ old ], [ latest, first, old ])).toBe('first');
    });

    it('ignores existing messages when their contents change', () => {
        expect(getFirstIncomingMessageId([ old ], [ { ...old } ])).toBeUndefined();
    });

    it('ignores locally sent messages', () => {
        const local = { messageId: 'local', messageType: MESSAGE_TYPE_LOCAL };

        expect(getFirstIncomingMessageId([ old ], [ local, old ])).toBeUndefined();
        expect(getFirstIncomingMessageId([ old ], [ local, first, old ])).toBe('first');
    });

    it('returns nothing for an empty list', () => {
        expect(getFirstIncomingMessageId([ old ], [])).toBeUndefined();
    });
});
