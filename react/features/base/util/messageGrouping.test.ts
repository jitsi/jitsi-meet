import { describe, expect, it } from 'vitest';

import { groupMessagesBySender } from './messageGrouping';

describe('groupMessagesBySender', () => {
    it('groups consecutive messages of the same sender', () => {
        const groups = groupMessagesBySender([
            { participantId: 'a1b2c3d4' },
            { participantId: 'a1b2c3d4' },
            { participantId: 'e5f6a7b8' }
        ]);

        expect(groups.map(group => [ group.senderId, group.messages.length ])).toEqual([
            [ 'a1b2c3d4', 2 ],
            [ 'e5f6a7b8', 1 ]
        ]);
    });

    it('does not put a message from a visitor in the group of a participant with the same id', () => {
        const groups = groupMessagesBySender([
            { participantId: 'visitor:Alice' },
            { isFromVisitor: true, participantId: 'visitor:Alice' },
            { isFromVisitor: true, participantId: 'visitor:Alice' },
            { isFromVisitor: false, participantId: 'visitor:Alice' }
        ]);

        expect(groups.map(group => [ Boolean(group.messages[0].isFromVisitor), group.messages.length ])).toEqual([
            [ false, 1 ],
            [ true, 2 ],
            [ false, 1 ]
        ]);
    });
});
