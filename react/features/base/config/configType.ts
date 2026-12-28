import { ISystemWideUserNotificationConfig } from '../../system-wide-user-notification/types';
import { ToolbarButton } from '../../toolbox/types';
import { ILoggingConfig } from '../logging/types';
import { IAudioSettings } from '../settings/reducer';
import { DesktopSharingSourceType } from '../tracks/types';

type ButtonsWithNotifyClick = 'camera' |
    'chat' |
    'closedcaptions' |
    'desktop' |
    'download' |
    'embedmeeting' |
    'end-meeting' |
    'etherpad' |
    'feedback' |
    'filmstrip' |
    'fullscreen' |
    'hangup' |
    'hangup-menu' |
    'help' |
    'invite' |
    'livestreaming' |
    'microphone' |
    'mute-everyone' |
    'mute-video-everyone' |
    'participants-pane' |
    'profile' |
    'raisehand' |
    'recording' |
    'security' |
    'select-background' |
    'settings' |
    'shareaudio' |
    'sharedvideo' |
    'shortcuts' |
    'stats' |
    'tileview' |
    'toggle-camera' |
    'videoquality' |
    'add-passcode' |
    '__end';

type ParticipantMenuButtonsWithNotifyClick = 'allow-video' |
    'ask-unmute' |
    'conn-status' |
    'flip-local-video' |
    'grant-moderator' |
    'hide-self-view' |
    'kick' |
    'mute' |
    'mute-others' |
    'mute-others-video' |
    'mute-video' |
    'pinToStage' |
    'privateMessage' |
    'remote-control' |
    'send-participant-to-room' |
    'verify';

type NotifyClickButtonKey = string |
    ButtonsWithNotifyClick |
    ParticipantMenuButtonsWithNotifyClick;

export type NotifyClickButton = NotifyClickButtonKey |
{
    key: NotifyClickButtonKey;
    preventExecution: boolean;
};

export type Sounds = 'ASKED_TO_UNMUTE_SOUND' |
    'E2EE_OFF_SOUND' |
    'E2EE_ON_SOUND' |
    'INCOMING_MSG_SOUND' |
    'KNOCKING_PARTICIPANT_SOUND' |
    'LIVE_STREAMING_OFF_SOUND' |
    'LIVE_STREAMING_ON_SOUND' |
    'NO_AUDIO_SIGNAL_SOUND' |
    'NOISY_AUDIO_INPUT_SOUND' |
    'OUTGOING_CALL_EXPIRED_SOUND' |
    'OUTGOING_CALL_REJECTED_SOUND' |
    'OUTGOING_CALL_RINGING_SOUND' |
    'OUTGOING_CALL_START_SOUND' |
    'PARTICIPANT_JOINED_SOUND' |
    'PARTICIPANT_LEFT_SOUND' |
    'RAISE_HAND_SOUND' |
    'REACTION_SOUND' |
    'RECORDING_OFF_SOUND' |
    'RECORDING_ON_SOUND' |
    'TALK_WHILE_MUTED_SOUND';

export interface ICustomPanelConfig {
    advisorAvailabilityUrl?: string;
    enabled?: boolean;
    url?: string;
}

export interface IDeeplinkingPlatformConfig {
    appName: string;
    appScheme: string;
}

export interface IDeeplinkingMobileConfig extends IDeeplinkingPlatformConfig {
    appPackage?: string;
    downloadLink: string;
    fDroidUrl?: string;
}

export interface IDesktopDownloadConfig {
    linux?: string;
    macos?: string;
    windows?: string;
}

export interface IDeeplinkingDesktopConfig extends IDeeplinkingPlatformConfig {
    download?: IDesktopDownloadConfig;
    enabled: boolean;
}

export interface IDeeplinkingConfig {
    android?: IDeeplinkingMobileConfig;
    desktop?: IDeeplinkingDesktopConfig;
    disabled?: boolean;
    hideLogo?: boolean;
    ios?: IDeeplinkingMobileConfig;
}

export type PartialRecord<K extends keyof any, T> = {
    [P in K]?: T;
};

export interface INoiseSuppressionConfig {
    krisp?: {
        bufferOverflowMS?: number;
        bvc?: {
            allowedDevices?: string;
            allowedDevicesExt?: string;
        };
        debugLogs: boolean;
        enableSessionStats?: boolean;
        enabled: boolean;
        inboundModels?: PartialRecord<string, string>;
        logProcessStats?: boolean;
        models?: PartialRecord<string, string>;
        preloadInboundModels?: PartialRecord<string, string>;
        preloadModels?: PartialRecord<string, string>;
        useBVC?: boolean;
        useSharedArrayBuffer?: boolean;
    };
}

export interface IWhiteboardConfig {
    collabServerBaseUrl?: string;
    enabled?: boolean;
    limitUrl?: string;
    storageBackendUrl?: string;
    userLimit?: number;
}

export interface IWatchRTCConfiguration {
    allowBrowserLogCollection?: boolean;
    collectionInterval?: number;
    console?: {
        level: string;
        override: boolean;
    };
    debug?: boolean;
    keys?: any;
    logGetStats?: boolean;
    proxyUrl?: string;
    rtcApiKey: string;
    rtcPeerId?: string;
    rtcRoomId?: string;
    rtcTags?: string[];
    rtcToken?: string;
    wsUrl?: string;
}

export interface IVirtualBackgroundAdvancedConfig {
    edgeHigh?: number;
    edgeLow?: number;
    inferenceStride?: number;
    segmentationHeight?: number;
    segmentationWidth?: number;
    targetFps?: number;
    temporalBlendRatio?: number;
    testMode?: boolean;
    tierOverride?: 'high' | 'low' | 'medium';
    useInsertableStreams?: boolean;
}

export interface IVirtualBackgroundConfig {
    advanced?: IVirtualBackgroundAdvancedConfig;
    disableAddingImages?: boolean;
    disabled?: boolean;
    enableV2?: boolean;
}

export interface IConfig {
    _desktopSharingSourceDevice?: string;
    _immediateReloadThreshold?: string;
    _peerConnStatusOutOfLastNTimeout?: number;
    _peerConnStatusRtcMuteTimeout?: number;
    _screenshotHistoryRegionUrl?: number;
    analytics?: {
        amplitudeAPPKey?: string;
        blackListedEvents?: string[];
        disabled?: boolean;
        matomoEndpoint?: string;
        matomoSiteID?: string;
        obfuscateRoomName?: boolean;
        rtcstatsEnabled?: boolean;
        rtcstatsEndpoint?: string;
        rtcstatsLogFlushSizeBytes?: number;
        rtcstatsPollInterval?: number;
        rtcstatsSendSdp?: boolean;
        rtcstatsStoreLogs?: boolean;
        scriptURLs?: Array<string>;
        watchRTCEnabled?: boolean;
        whiteListedEvents?: string[];
    };
    apiLogLevels?: Array<'warn' | 'log' | 'error' | 'info' | 'debug'>;
    appId?: string;
    audioLevelsInterval?: number;
    audioOutput?: {
        manager?: boolean;
        switchTimeout?: number;
    };
    audioQuality?: {
        enableAdvancedAudioSettings?: boolean;
        opusMaxAverageBitrate?: number | null;
        stereo?: boolean;
    };

    /**
     * Configuration for AI audio translation. Requires a deployment with the
     * bridge translation backend; the toolbar control is only shown when enabled.
     */
    audioTranslation?: {
        duckedVolume?: number;
        enabled?: boolean;
        translationLanguages?: Array<string>;
        translationLanguagesHead?: Array<string>;
    };
    /**
     * @deprecated Use `transcription.autoTranscribeOnRecord` instead.
     */
    autoCaptionOnRecord?: boolean;

    /**
     * @deprecated Use `lobby.autoKnock` instead.
     */
    autoKnockLobby?: boolean;
    avgRtpStatsN?: number;
    backgroundAlpha?: number;
    bosh?: string;
    brandingDataUrl?: string;
    brandingRoomAlias?: string;
    breakoutRooms?: {
        hideAddRoomButton?: boolean;
        hideAutoAssignButton?: boolean;
        hideJoinRoomButton?: boolean;
    };
    bridgeChannel?: {
        ignoreDomain?: string;
        preferSctp?: boolean;
    };
    buttonsWithNotifyClick?: Array<ButtonsWithNotifyClick | {
        key: ButtonsWithNotifyClick;
        preventExecution: boolean;
    }>;
    callDisplayName?: string;
    callFlowsEnabled?: boolean;
    callHandle?: string;
    callUUID?: string;
    cameraFacingMode?: string;
    channelLastN?: number;
    chromeExtensionBanner?: {
        chromeExtensionsInfo?: Array<{ id: string; path: string; }>;
        edgeUrl?: string;
        url?: string;
    };
    conferenceInfo?: {
        alwaysVisible?: Array<string>;
        autoHide?: Array<string>;
    };
    conferenceRequestUrl?: string;
    connectionIndicators?: {
        autoHide?: boolean;
        autoHideTimeout?: number;
        disableDetails?: boolean;
        disabled?: boolean;
        inactiveDisabled?: boolean;
    };
    constraints?: {
        audio?: IAudioSettings;
        video?: {
            height?: {
                ideal?: number;
                max?: number;
                min?: number;
            };
        };
    };
    corsAvatarURLs?: Array<string>;
    customPanel?: ICustomPanelConfig;
    customParticipantMenuButtons?: Array<{ icon: string; id: string; text: string; }>;
    customToolbarButtons?: Array<{ backgroundColor?: string; icon: string; id: string; text: string; }>;
    deeplinking?: IDeeplinkingConfig;
    defaultLanguage?: string;
    defaultLocalDisplayName?: string;
    defaultLogoUrl?: string;
    defaultRemoteDisplayName?: string;
    deploymentInfo?: {
        envType?: string;
        environment?: string;
        product?: string;
        region?: string;
        shard?: string;
        userRegion?: string;
    };
    deploymentUrls?: {
        downloadAppsUrl?: string;
        userDocumentationURL?: string;
    };
    desktopSharingFrameRate?: {
        max?: number;
        min?: number;
    };
    desktopSharingMacOSSystemAudio?: boolean;
    desktopSharingSources?: Array<DesktopSharingSourceType>;
    dialInConfCodeUrl?: string;
    dialInNumbersUrl?: string;
    dialOutAuthUrl?: string;
    dialOutRegionUrl?: string;
    disable1On1Mode?: boolean | null;
    disableAEC?: boolean;
    disableAGC?: boolean;
    disableAP?: boolean;

    /**
     * @deprecated Use `virtualBackground.disableAddingImages` instead.
     */
    disableAddingBackgroundImages?: boolean;
    disableAudioLevels?: boolean;
    disableBeforeUnloadHandlers?: boolean;
    disableCameraTintForeground?: boolean;
    disableChat?: boolean;
    disableChatSmileys?: boolean;
    /**
     * @deprecated Use `deeplinking.disabled` instead.
     */
    disableDeepLinking?: boolean;
    disableFocus?: boolean;
    disableIframeAPI?: boolean;
    /**
     * @deprecated Use `disabledSounds` instead.
     */
    disableIncomingMessageSound?: boolean;
    disableInitialGUM?: boolean;
    disableInviteFunctions?: boolean;
    /**
     * @deprecated Use `disabledSounds` instead.
     */
    disableJoinLeaveSounds?: boolean;
    disableLocalVideoFlip?: boolean;
    disableModeratorIndicator?: boolean;
    disableNS?: boolean;
    disablePermissionGuidanceDialog?: boolean;
    disablePermissionPromptDialog?: boolean;
    disablePolls?: boolean;
    disableProfile?: boolean;
    disableReactions?: boolean;
    disableReactionsInChat?: boolean;
    disableReactionsModeration?: boolean;
    /**
     * @deprecated Use `disabledSounds` instead.
     */
    disableRecordAudioNotification?: boolean;
    disableRemoteControl?: boolean;
    disableRemoteMute?: boolean;
    /**
     * @deprecated Use `raisedHands.disableRemoveRaisedHandOnFocus` instead.
     */
    disableRemoveRaisedHandOnFocus?: boolean;
    disableResponsiveTiles?: boolean;
    disableRtx?: boolean;
    disableSelfDemote?: boolean;
    disableSelfView?: boolean;
    disableSelfViewSettings?: boolean;
    disableShortcuts?: boolean;
    disableShowMoreStats?: boolean;
    disableSimulcast?: boolean;
    /**
     * @deprecated Use `speakerStats.disableSearch` instead.
     */
    disableSpeakerStatsSearch?: boolean;
    disableThirdPartyRequests?: boolean;
    disableTileEnlargement?: boolean;
    disableTileView?: boolean;

    /**
     * @deprecated Use `virtualBackground.disabled` instead.
     */
    disableVirtualBackground?: boolean;
    disabledNotifications?: Array<string>;
    disabledSounds?: Array<Sounds>;
    displayJids?: boolean;
    doNotFlipLocalVideo?: boolean;
    doNotStoreRoom?: boolean;
    dropbox?: {
        appKey: string;
        redirectURI?: string;
    };
    dynamicBrandingUrl?: string;
    e2ee?: {
        disabled?: boolean;
        externallyManagedKey?: boolean;
        labels?: {
            description?: string;
            label?: string;
            tooltip?: string;
            warning?: string;
        };
    };
    e2eeLabels?: {
        description?: string;
        label?: string;
        tooltip?: string;
        warning?: string;
    };
    e2eping?: {
        enabled?: boolean;
        maxConferenceSize?: number;
        maxMessagesPerSecond?: number;
        numRequests?: number;
    };
    enableCalendarIntegration?: boolean;
    enableClosePage?: boolean;
    enableDisplayNameInStats?: boolean;
    enableEmailInStats?: boolean;
    enableEncodedTransformSupport?: boolean;
    enableForcedReload?: boolean;
    enableIceRestart?: boolean;
    enableIceRestartOnNetworkChange?: boolean;
    enableInsecureRoomNameWarning?: boolean;
    /**
     * @deprecated Use `lobby.enableChat` instead.
     */
    enableLobbyChat?: boolean;
    enableNoAudioDetection?: boolean;
    enableNoisyMicDetection?: boolean;
    enableOpusRed?: boolean;
    enableRemb?: boolean;
    enableSaveLogs?: boolean;
    enableTalkWhileMuted?: boolean;
    enableTcc?: boolean;
    /**
     * @deprecated Use `welcomePage.disabled` instead.
     */
    enableWelcomePage?: boolean;
    etherpad_base?: string;
    faceLandmarks?: {
        captureInterval?: number;
        enableDisplayFaceExpressions?: boolean;
        enableFaceCentering?: boolean;
        enableFaceExpressionsDetection?: boolean;
        enableRTCStats?: boolean;
        faceCenteringThreshold?: number;
    };
    feedbackPercentage?: number;
    /**
     * @deprecated Use `recordingService.enabled` instead.
     */
    fileRecordingsServiceEnabled?: boolean;

    /**
     * @deprecated Use `recordingService.sharingEnabled` instead.
     */
    fileRecordingsServiceSharingEnabled?: boolean;
    fileSharing?: {
        apiUrl?: string;
        enabled?: boolean;

        /**
         * Maximum file size limit in bytes (-1 disables the limit).
         */
        maxFileSize?: number;
    };
    filmstrip?: {
        alwaysShowResizeBar?: boolean;
        disableResizable?: boolean;
        disableStageFilmstrip?: boolean;
        disableTopPanel?: boolean;
        disabled?: boolean;
        initialWidth?: number;
        minParticipantCountForTopPanel?: number;
        stageFilmstripParticipants?: number;
    };
    flags?: {
        ssrcRewritingEnabled: boolean;
    };
    focusUserJid?: string;
    forceTurnRelay?: boolean;
    gatherStats?: boolean;
    giphy?: {
        displayMode?: 'all' | 'tile' | 'chat';
        enabled?: boolean;
        rating?: 'g' | 'pg' | 'pg-13' | 'r';
        sdkKey?: string;
        tileTime?: number;
    };
    googleApiApplicationClientID?: string;
    gravatar?: {
        baseUrl?: string;
        disabled?: boolean;
    };
    /**
     * @deprecated Use `gravatar.baseUrl` instead.
     */
    gravatarBaseURL?: string;
    guestDialOutStatusUrl?: string;
    guestDialOutUrl?: string;
    helpCentreURL?: string;
    hiddenDomain?: string;
    hiddenPremeetingButtons?: Array<'microphone' | 'camera' | 'select-background' | 'invite' | 'settings'>;
    /**
     * @deprecated Use `breakoutRooms.hideAddRoomButton` instead.
     */
    hideAddRoomButton?: boolean;
    hideConferenceSubject?: boolean;
    hideConferenceTimer?: boolean;
    hideDisplayName?: boolean;
    hideDominantSpeakerBadge?: boolean;
    hideEmailInSettings?: boolean;
    /**
     * @deprecated Use `securityUi.hideLobbyButton` instead.
     */
    hideLobbyButton?: boolean;
    hideLoginButton?: boolean;
    hideMissingCapabilityWarnings?: boolean;
    hideParticipantsStats?: boolean;
    hideRecordingLabel?: boolean;
    hosts?: {
        anonymousdomain?: string;
        authdomain?: string;
        domain: string;
        focus?: string;
        muc: string;
        visitorFocus?: string;
    };
    iAmRecorder?: boolean;
    iAmSipGateway?: boolean;
    iAmSpot?: boolean;
    ignoreStartMuted?: boolean;
    inviteAppName?: string | null;
    inviteServiceCallFlowsUrl?: string;
    inviteServiceUrl?: string;
    jaasActuatorUrl?: string;
    jaasConferenceCreatorUrl?: string;
    jaasFeedbackMetadataURL?: string;
    jaasTokenUrl?: string;
    legalUrls?: {
        helpCentre: string;
        privacy: string;
        security: string;
        terms: string;
    };
    liveStreaming?: {
        dataPrivacyLink?: string;
        enabled?: boolean;
        helpLink?: string;
        termsLink?: string;
        validatorRegExpString?: string;
    };
    /**
     * @deprecated Use `liveStreaming.enabled` instead.
     */
    liveStreamingEnabled?: boolean;
    lobby?: {
        autoKnock?: boolean;
        enableChat?: boolean;
        showHangUp?: boolean;
    };
    localRecording?: {
        disable?: boolean;
        disableSelfRecording?: boolean;
        notifyAllParticipants?: boolean;
    };
    localSubject?: string;
    locationURL?: URL;
    logging?: ILoggingConfig;
    mainToolbarButtons?: Array<Array<string>>;
    maxFullResolutionParticipants?: number;
    microsoftApiApplicationClientID?: string;
    moderatedRoomServiceUrl?: string;
    mouseMoveCallbackInterval?: number;

    /**
     * Mobile only: name of a native video frame processor, registered by the host app with the SDK,
     * to apply to the local front camera track. Empty or absent means no effect. Top-level, not in
     * `virtualBackground`, so a shallow `overwriteConfig` cannot drop `virtualBackground.disabled`.
     */
    nativeVideoEffect?: string;
    noiseSuppression?: INoiseSuppressionConfig;
    noticeMessage?: string;
    notificationTimeouts?: {
        extraLong?: number;
        long?: number;
        medium?: number;
        short?: number;
        sticky?: number;
    };
    notifications?: Array<string>;
    notifyOnConferenceDestruction?: boolean;
    openSharedDocumentOnJoin?: boolean;
    opusMaxAverageBitrate?: number;
    p2p?: {
        backToP2PDelay?: number;
        codecPreferenceOrder?: Array<string>;
        enabled?: boolean;
        iceTransportPolicy?: string;
        mobileCodecPreferenceOrder?: Array<string>;
        mobileScreenshareCodec?: string;
        stunServers?: Array<{ urls: string; }>;
    };
    participantMenuButtonsWithNotifyClick?: Array<string | ParticipantMenuButtonsWithNotifyClick | {
        key: string | ParticipantMenuButtonsWithNotifyClick;
        preventExecution: boolean;
    }>;
    participantsPane?: {
        enabled?: boolean;
        hideModeratorSettingsTab?: boolean;
        hideMoreActionsButton?: boolean;
        hideMuteAllButton?: boolean;
    };
    pcStatsInterval?: number;
    peopleSearchQueryTypes?: string[];
    peopleSearchTokenLocation?: string;
    peopleSearchUrl?: string;
    pip?: {
        disabled?: boolean;
        /**
         * Document Picture-in-Picture configuration.
         *
         * @see https://developer.chrome.com/docs/web-platform/document-picture-in-picture#methods
         */
        documentPiP?: {
            windowOptions?: {
                disallowReturnToOpener?: boolean;
                height?: number;
                preferInitialWindowPlacement?: boolean;
                width?: number;
            };
        };
        /**
         * Whether Picture-in-Picture is enabled for browser (non-Electron) meetings.
         * Opt-in: defaults to false.
         */
        enableBrowserPiP?: boolean;
        showOnPrejoin?: boolean;
        /**
         * Whether to show the Picture-in-Picture toolbar button when supported.
         */
        showToolbarButton?: boolean;
    };
    preferBosh?: boolean;
    preferVisitor?: boolean;
    /**
     * @deprecated Use `transcription.preferredLanguage` instead.
     */
    preferredTranscribeLanguage?: string;
    prejoinConfig?: {
        disableAudioChoice?: boolean;
        enabled?: boolean;
        hideDisplayName?: boolean;
        hideExtraJoinButtons?: Array<string>;
        preCallTestEnabled?: boolean;
        preCallTestHelpUrl?: string;
        preCallTestICEUrl?: string;
        showAudioTest?: boolean;
        showHangUp?: boolean;
    };
    raisedHands?: {
        disableLowerHandByModerator?: boolean;
        disableLowerHandNotification?: boolean;
        disableNextSpeakerNotification?: boolean;
        disableRemoveRaisedHandOnFocus?: boolean;
    };
    reactions?: {
        chat?: Array<string>;
        menu?: Array<string | {
            emoji?: string;
            label?: string;
            name: string;
            sound?: string;
        }>;
    };
    readOnlyName?: boolean;
    recordingService?: {
        enabled?: boolean;
        hideStorageWarning?: boolean;
        sharingEnabled?: boolean;
    };
    recordingSharingUrl?: string;
    recordings?: {
        consentLearnMoreLink?: string;
        recordAudioAndVideo?: boolean;
        requireConsent?: boolean;
        showPrejoinWarning?: boolean;
        showRecordingLink?: boolean;
        skipConsentInMeeting?: boolean;
        suggestRecording?: boolean;
    };
    reducedUIEnabled?: boolean;
    reducedUImainToolbarButtons?: Array<string>;
    remoteVideoMenu?: {
        disableDemote?: boolean;
        disableGrantModerator?: boolean;
        disableKick?: boolean;
        disablePrivateChat?: 'all' | 'allow-moderator-chat' | 'disable-visitor-chat';
        disabled?: boolean;
    };
    replaceParticipant?: string;
    requireDisplayName?: boolean;
    resolution?: number;
    roomPasswordNumberOfDigits?: number;
    salesforceUrl?: string;
    screenShareSettings?: {
        desktopDisplaySurface?: string;
        desktopPreferCurrentTab?: boolean;
        desktopSelfBrowserSurface?: string;
        desktopSurfaceSwitching?: string;
        desktopSystemAudio?: string;
    };
    screenshotCapture?: {
        enabled?: boolean;
        mode?: 'always' | 'recording';
    };

    /**
     * Multi-screen support. When enabled, an embedder can use the iframe External
     * API `setSecondScreen` command to render a meeting surface (the stage, the
     * screenshare, or a pinned participant) on a second display in its own
     * fullscreen window. Chromium-only; intended for managed/kiosk room
     * appliances. Disabled by default.
     */
    secondScreen?: {
        enabled?: boolean;
    };
    securityUi?: {
        disableLobbyPassword?: boolean;
        hideLobbyButton?: boolean;
    };
    serviceUrl?: string;
    sharedVideoAllowedURLDomains?: Array<string>;
    showBreakoutRoomJoinPermissionsModeratorSetting?: boolean;
    showChatPermissionsModeratorSetting?: boolean;
    showEndPollButton?: boolean;
    showPollSingleAnswerSetting?: boolean;
    showSharedVideoPermissionsModeratorSetting?: boolean;
    sipInviteUrl?: string;
    speakerStats?: {
        disableSearch?: boolean;
        disabled?: boolean;
        order?: Array<'role' | 'name' | 'hasLeft'>;
    };
    /**
     * @deprecated Use `speakerStats.order` instead.
     */
    speakerStatsOrder?: Array<'role' | 'name' | 'hasLeft'>;
    startAudioMuted?: number;
    startLastN?: number;
    startLowBandwidthMode?: boolean;
    startScreenSharing?: boolean;
    startSilent?: boolean;
    startVideoMuted?: number;
    startWithAudioMuted?: boolean;
    startWithVideoMuted?: boolean;
    stereo?: boolean;
    subject?: string;
    systemWideUserNotification?: ISystemWideUserNotificationConfig;
    testing?: {
        assumeBandwidth?: boolean;
        debugAudioLevels?: boolean;
        disableAV1DecodeForFF?: boolean;
        dumpTranscript?: boolean;
        failICE?: boolean;
        noAutoPlayVideo?: boolean;
        p2pTestMode?: boolean;
        showSpotConsentDialog?: boolean;
        skipInterimTranscriptions?: boolean;
        testMode?: boolean;
    };
    tileView?: {
        disabled?: boolean;
        numberOfVisibleTiles?: number;
    };
    timeTimer?: {
        enabled?: boolean;
        suppressForSeconds?: number;
    };
    tokenAuthInline?: boolean;
    tokenAuthUrl?: string;
    tokenGetUserInfoOutOfContext?: boolean;
    tokenInHeader?: boolean;
    tokenLogoutUrl?: string;
    tokenRespectTenant?: boolean;
    toolbarButtons?: Array<ToolbarButton>;
    toolbarConfig?: {
        alwaysVisible?: boolean;
        autoHideWhileChatIsOpen?: boolean;
        /**
         * Background color for the main toolbar. Accepts any valid CSS color.
         */
        backgroundColor?: string;
        initialTimeout?: number;
        timeout?: number;
    };
    /**
     * @deprecated Use `transcription.useAppLanguage` instead.
     */
    transcribeWithAppLanguage?: boolean;

    /**
     * @deprecated Use `transcription.enabled` instead.
     */
    transcribingEnabled?: boolean;
    transcription?: {
        autoCaptionOnTranscribe?: boolean;
        autoTranscribeOnRecord?: boolean;
        customLanguages?: object;

        /**
         * When true, advertises (via a MUC presence participant property) that this participant's audio
         * should be diarized by the transcriber. Intended for endpoints carrying multiple speakers, e.g.
         * conference-room systems or dial-in.
         *
         * Takes effect only at join time: the flag is included in the initial presence and read by jicofo
         * when it allocates the colibri endpoint. It must be set before joining (e.g. via config or the
         * `#config.transcription.diarize=true` URL override); toggling it during a call has no effect.
         */
        diarize?: boolean;
        disableClosedCaptions?: boolean;
        enabled?: boolean;
        preferredLanguage?: string;
        renderTranscriptDetails?: boolean;
        translationEnabled?: boolean;
        translationLanguages?: Array<string>;
        translationLanguagesHead?: Array<string>;
        useAppLanguage?: boolean;
    };
    useHostPageLocalStorage?: boolean;
    useTurnUdp?: boolean;
    videoQuality?: {
        codecPreferenceOrder?: Array<string>;
        maxBitratesVideo?: {
            [key: string]: {
                high?: number;
                low?: number;
                standard?: number;
            };
        };
        minHeightForQualityLvl?: {
            [key: number]: string;
        };
        mobileCodecPreferenceOrder?: Array<string>;
        persist?: boolean;
    };
    virtualBackground?: IVirtualBackgroundConfig;
    visitors?: {
        enableMediaOnPromote?: {
            audio?: boolean;
            video?: boolean;
        };
        hideVisitorCountForVisitors?: boolean;
        queueService: string;
        showJoinMeetingDialog?: boolean;
    };
    /**
     * Voice agents (bot participants). Every participant is subscribed to an agent's audio automatically;
     * set requireConsent to true to prompt each participant before the agent may hear them or be heard.
     */
    voiceAgents?: {
        consentLearnMoreLink?: string;
        requireConsent?: boolean;
    };
    watchRTCConfigParams?: IWatchRTCConfiguration;
    webhookProxyUrl?: string;
    webrtcIceTcpDisable?: boolean;
    webrtcIceUdpDisable?: boolean;
    websocket?: string;
    websocketKeepAliveUrl?: string;
    welcomePage?: {
        customUrl?: string;
        disabled?: boolean;
    };
    whiteboard?: IWhiteboardConfig;
}
