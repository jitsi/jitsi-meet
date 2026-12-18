import { describe, expect, it, vi } from 'vitest';

import { haveModeratorPermissionsChanged, setModeratorPermissions } from './functions.any';

// Only the two permission helpers are tested, so the rest of the imports are stubbed out.
vi.mock('../av-moderation/constants', () => ({}));
vi.mock('../av-moderation/functions', () => ({}));
vi.mock('../base/config/functions.any', () => ({}));
vi.mock('../base/connection/functions', () => ({}));
vi.mock('../base/flags/constants', () => ({}));
vi.mock('../base/flags/functions', () => ({}));
vi.mock('../base/i18n/i18next', () => ({}));
vi.mock('../base/participants/functions', () => ({}));
vi.mock('../base/redux/functions', () => ({}));
vi.mock('../base/settings/functions.any', () => ({}));
vi.mock('../base/util/uri', () => ({}));
vi.mock('../breakout-rooms/constants', () => ({}));
vi.mock('../breakout-rooms/functions', () => ({}));
vi.mock('../chat/constants', () => ({}));
vi.mock('../filmstrip/functions', () => ({}));
vi.mock('../follow-me/functions', () => ({}));
vi.mock('../reactions/functions.any', () => ({}));
vi.mock('../shared-video/constants', () => ({}));
vi.mock('../shared-video/functions', () => ({}));
vi.mock('../subtitles/functions.any', () => ({}));
vi.mock('../visitors/functions', () => ({}));
vi.mock('./functions', () => ({}));

describe('setModeratorPermissions', () => {
    it('saves all the toggles in one update and keeps the other permissions', () => {
        const setMetadata = vi.fn();
        const conference: any = {
            getMetadataHandler: () => ({
                getMetadata: () => ({ permissions: { groupChatRestricted: false,
                    otherPermission: true } }),
                setMetadata
            })
        };

        setModeratorPermissions(conference, {
            breakoutRoomJoinWithPermissionsEnabled: false,
            chatWithPermissionsEnabled: true,
            privateChatWithPermissionsEnabled: false,
            sharedVideoWithPermissionsEnabled: true
        });

        expect(setMetadata.mock.calls).toEqual([ [ 'permissions', {
            breakoutRoomJoinRestricted: false,
            groupChatRestricted: true,
            otherPermission: true,
            privateChatRestricted: false,
            sharedVideoRestricted: true
        } ] ]);
    });
});

describe('haveModeratorPermissionsChanged', () => {
    it('is true only when a toggle value differs', () => {
        const current = { chatWithPermissionsEnabled: false };

        expect(haveModeratorPermissionsChanged({ chatWithPermissionsEnabled: false }, current)).toBe(false);
        expect(haveModeratorPermissionsChanged({ chatWithPermissionsEnabled: true }, current)).toBe(true);
    });
});
