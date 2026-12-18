export const SETTINGS_TABS = {
    AUDIO: 'audio_tab',
    CALENDAR: 'calendar_tab',
    EXPERIMENTAL: 'experimental_tab',
    MORE: 'more_tab',
    MODERATOR: 'moderator-tab',
    NOTIFICATIONS: 'notifications_tab',
    PROFILE: 'profile_tab',
    SHORTCUTS: 'shortcuts_tab',
    VIDEO: 'video_tab',
    VIRTUAL_BACKGROUND: 'virtual-background_tab'
};

/**
 * Default frame rate to be used for capturing screenshare.
 */
export const SS_DEFAULT_FRAME_RATE = 5;

/**
 * Supported framerates to be used for capturing screenshare.
 */
export const SS_SUPPORTED_FRAMERATES = [ 5, 15, 30 ];

/**
 * The moderator settings props (as returned by {@code getModeratorTabProps}) that hold the value of a permission
 * toggle.
 */
export type ModeratorPermissionPropKey = 'breakoutRoomJoinWithPermissionsEnabled' | 'chatWithPermissionsEnabled'
    | 'privateChatWithPermissionsEnabled' | 'sharedVideoWithPermissionsEnabled';

/**
 * The values of the permission toggles, keyed by their props key.
 */
export type ModeratorPermissionValues = Partial<Record<ModeratorPermissionPropKey, boolean>>;

/**
 * The moderator settings props that decide whether a permission toggle is shown.
 */
export interface IModeratorPermissionVisibilityProps {
    hideChatWithPermissions: boolean;
    showBreakoutRoomJoinWithPermissions: boolean;
    showSharedVideoWithPermissions: boolean;
}

/**
 * The definition of a moderator setting that is saved into the {@code permissions} conference metadata.
 */
export interface IModeratorPermissionSetting {

    /**
     * Returns whether the toggle is shown.
     */
    isShown: (props: IModeratorPermissionVisibilityProps) => boolean;

    /**
     * The translation key of the toggle's label.
     */
    labelKey: string;

    /**
     * The key of the {@code permissions} conference metadata the value is saved into.
     */
    metadataKey: 'breakoutRoomJoinRestricted' | 'groupChatRestricted' | 'privateChatRestricted'
        | 'sharedVideoRestricted';

    /**
     * The name of the toggle's form element (web).
     */
    name: string;

    /**
     * The key of the moderator settings props holding the toggle's value.
     */
    propKey: ModeratorPermissionPropKey;
}

/**
 * The moderator permission toggles, in the order in which they are displayed.
 */
export const MODERATOR_PERMISSION_SETTINGS: ReadonlyArray<IModeratorPermissionSetting> = [
    {
        isShown: ({ hideChatWithPermissions }) => !hideChatWithPermissions,
        labelKey: 'settings.chatWithPermissions',
        metadataKey: 'groupChatRestricted',
        name: 'chat-with-permissions',
        propKey: 'chatWithPermissionsEnabled'
    },
    {
        isShown: ({ hideChatWithPermissions }) => !hideChatWithPermissions,
        labelKey: 'settings.privateChatWithPermissions',
        metadataKey: 'privateChatRestricted',
        name: 'private-chat-with-permissions',
        propKey: 'privateChatWithPermissionsEnabled'
    },
    {
        isShown: ({ showSharedVideoWithPermissions }) => showSharedVideoWithPermissions,
        labelKey: 'settings.sharedVideoWithPermissions',
        metadataKey: 'sharedVideoRestricted',
        name: 'shared-video-with-permissions',
        propKey: 'sharedVideoWithPermissionsEnabled'
    },
    {
        isShown: ({ showBreakoutRoomJoinWithPermissions }) => showBreakoutRoomJoinWithPermissions,
        labelKey: 'settings.breakoutRoomJoinWithPermissions',
        metadataKey: 'breakoutRoomJoinRestricted',
        name: 'breakout-room-join-with-permissions',
        propKey: 'breakoutRoomJoinWithPermissionsEnabled'
    }
];
