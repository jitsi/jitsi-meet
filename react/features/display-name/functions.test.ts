import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { FakeParticipant, ILocalParticipant, IParticipant } from '../base/participants/types';

// Import testMocks to set up all the necessary mocks for participant functions
import '../base/participants/testMocks';

import {
    appendSuffix,
    isStageParticipantNameLabelRendered,
    onSetDisplayName,
    shouldDisplayStageParticipantBadge
} from './functions';

const {
    isDisplayNameVisibleMock,
    isLayoutTileViewMock,
    isToolboxVisibleMock,
    updateSettingsMock
} = vi.hoisted(() => ({
    isDisplayNameVisibleMock: vi.fn(),
    isLayoutTileViewMock: vi.fn(),
    isToolboxVisibleMock: vi.fn(),
    updateSettingsMock: vi.fn()
}));

vi.mock('../base/settings/actions', () => ({
    updateSettings: updateSettingsMock
}));

vi.mock('../toolbox/functions.web', () => ({
    isToolboxVisible: isToolboxVisibleMock
}));

vi.mock('../video-layout/functions.any', () => ({
    isLayoutTileView: isLayoutTileViewMock
}));

vi.mock('../base/config/functions.any', () => ({
    isDisplayNameVisible: isDisplayNameVisibleMock
}));

// Do NOT mock ../base/participants/functions or ../large-video/functions
// Use real implementations with proper Redux state

type IParticipantsState = IReduxState['features/base/participants'];
type ILargeVideoState = IReduxState['features/large-video'];
type IConfigState = IReduxState['features/base/config'];

const createMockState = (partial: {
    'features/base/config'?: Partial<IConfigState>;
    'features/base/participants'?: Partial<IParticipantsState>;
    'features/large-video'?: Partial<ILargeVideoState>;
}): IReduxState => partial as unknown as IReduxState;

interface IStateOverrides {
    defaultLocalDisplayName?: string;
    defaultRemoteDisplayName?: string;
    displayNameVisible?: boolean;
    fakeParticipants?: Map<string, IParticipant>;
    largeVideoParticipantId?: string | null;
    layoutTileView?: boolean;
    localParticipant?: ILocalParticipant | undefined;
    localScreenShare?: IParticipant;
    remoteParticipants?: Map<string, IParticipant>;
    toolboxVisible?: boolean;
}

function makeState(overrides: IStateOverrides = {}): IReduxState {
    const {
        displayNameVisible = true,
        largeVideoParticipantId = 'remote1',
        layoutTileView = false,
        toolboxVisible = false,
        defaultRemoteDisplayName = 'Fellow Jitster',
        defaultLocalDisplayName = 'Me',
        localParticipant = {
            id: 'local',
            local: true,
            name: 'Local User'
        } as ILocalParticipant,
        remoteParticipants = new Map([
            [ 'remote1', { id: 'remote1', local: false, name: 'Remote User' } ]
        ]),
        fakeParticipants = new Map(),
        localScreenShare = undefined
    } = overrides;

    isDisplayNameVisibleMock.mockReturnValue(displayNameVisible);
    isLayoutTileViewMock.mockReturnValue(layoutTileView);
    isToolboxVisibleMock.mockReturnValue(toolboxVisible);

    const participantsState: IParticipantsState = {
        local: localParticipant,
        remote: remoteParticipants,
        fakeParticipants: fakeParticipants,
        localScreenShare: localScreenShare,
        overwrittenNameList: {},
        sortedRemoteVirtualScreenshareParticipants: new Map(),
        activeSpeakers: new Set(),
        numberOfNonModeratorParticipants: 0,
        numberOfParticipantsDisabledE2EE: 0,
        numberOfParticipantsNotSupportingE2EE: 0,
        remoteVideoSources: new Set(),
        sortedRemoteParticipants: new Map(),
        raisedHandsQueue: []
    };

    const configState: IConfigState = {
        defaultLocalDisplayName,
        defaultRemoteDisplayName,
        hideDisplayName: !displayNameVisible
    } as IConfigState;

    const largeVideoState: ILargeVideoState = {
        participantId: largeVideoParticipantId ?? undefined
    };

    return createMockState({
        'features/base/participants': participantsState,
        'features/base/config': configState,
        'features/large-video': largeVideoState
    });
}

describe('display-name functions', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('appendSuffix', () => {
        it('returns suffix when displayName is empty string', () => {
            expect(appendSuffix('', 'suffix')).toBe('suffix');
        });

        it('returns displayName with suffix when displayName is whitespace (truthy)', () => {
            // Space is truthy in JS, so it's treated as a displayName and kept
            expect(appendSuffix(' ', 'suffix')).toBe('  (suffix)');
        });

        it('returns displayName when suffix is empty', () => {
            expect(appendSuffix('John', '')).toBe('John');
        });

        it('returns displayName when both are empty', () => {
            expect(appendSuffix('', '')).toBe('');
        });

        it('returns displayName when displayName equals suffix', () => {
            expect(appendSuffix('John', 'John')).toBe('John');
        });

        it('appends suffix in parentheses when both are provided and different', () => {
            expect(appendSuffix('John', 'Guest')).toBe('John (Guest)');
            expect(appendSuffix('Alice', 'Host')).toBe('Alice (Host)');
        });

        it('handles whitespace in suffix', () => {
            expect(appendSuffix('John', ' Guest ')).toBe('John ( Guest )');
        });
    });

    describe('shouldDisplayStageParticipantBadge', () => {
        it('returns false when displayName is not visible', () => {
            const state = makeState({ displayNameVisible: false });

            expect(shouldDisplayStageParticipantBadge(state)).toBe(false);
        });

        it('returns false when no large video participant (null participantId)', () => {
            const state = makeState({ largeVideoParticipantId: null });

            expect(shouldDisplayStageParticipantBadge(state)).toBe(false);
        });

        it('returns false when participant display name is empty (defaultRemoteDisplayName empty)', () => {
            // Set defaultRemoteDisplayName to empty string to test the nameToDisplay check
            const state = makeState({
                largeVideoParticipantId: 'remote1',
                defaultRemoteDisplayName: '',
                remoteParticipants: new Map([
                    [ 'remote1', { id: 'remote1', local: false, name: '' } ]
                ])
            });

            expect(shouldDisplayStageParticipantBadge(state)).toBe(false);
        });

        it('returns false when selected participant is local', () => {
            const state = makeState({
                largeVideoParticipantId: 'local',
                localParticipant: { id: 'local', local: true, name: 'Me' }
            });

            expect(shouldDisplayStageParticipantBadge(state)).toBe(false);
        });

        it('returns false when in tile view', () => {
            const state = makeState({ layoutTileView: true });

            expect(shouldDisplayStageParticipantBadge(state)).toBe(false);
        });

        it('returns false when large video participant is whiteboard', () => {
            const whiteboardParticipant: IParticipant = {
                id: 'whiteboard-1',
                fakeParticipant: FakeParticipant.Whiteboard,
                local: false,
                name: 'Whiteboard'
            };

            const state = makeState({
                largeVideoParticipantId: 'whiteboard-1',
                remoteParticipants: new Map([ [ 'whiteboard-1', whiteboardParticipant ] ]),
                fakeParticipants: new Map([ [ 'whiteboard-1', whiteboardParticipant ] ])
            });

            expect(shouldDisplayStageParticipantBadge(state)).toBe(false);
        });

        it('returns false when screen share participant and toolbox not visible', () => {
            const screenShareParticipant: IParticipant = {
                id: 'remote1-v1',
                fakeParticipant: FakeParticipant.RemoteScreenShare,
                local: false,
                name: 'Alice\'s Screen'
            };

            const state = makeState({
                largeVideoParticipantId: 'remote1-v1',
                remoteParticipants: new Map([ [ 'remote1-v1', screenShareParticipant ] ]),
                toolboxVisible: false
            });

            expect(shouldDisplayStageParticipantBadge(state)).toBe(false);
        });

        it('returns true when all conditions met for regular participant', () => {
            const state = makeState({
                largeVideoParticipantId: 'remote1',
                localParticipant: { id: 'local', local: true, name: 'Local' },
                remoteParticipants: new Map([ [ 'remote1', { id: 'remote1', local: false, name: 'Remote' } ] ])
            });

            expect(shouldDisplayStageParticipantBadge(state)).toBe(true);
        });

        it('returns true for screen share when toolbox is visible', () => {
            const screenShareParticipant: IParticipant = {
                id: 'remote1-v1',
                fakeParticipant: FakeParticipant.RemoteScreenShare,
                local: false,
                name: 'Alice\'s Screen'
            };

            const state = makeState({
                largeVideoParticipantId: 'remote1-v1',
                localParticipant: { id: 'local', local: true, name: 'Local' },
                remoteParticipants: new Map([ [ 'remote1-v1', screenShareParticipant ] ]),
                toolboxVisible: true
            });

            expect(shouldDisplayStageParticipantBadge(state)).toBe(true);
        });

        it('returns true for local screen share when toolbox is visible', () => {
            const localScreenShareParticipant: IParticipant = {
                id: 'local-screenshare',
                fakeParticipant: FakeParticipant.LocalScreenShare,
                local: true,
                name: 'My Screen'
            };

            const state = makeState({
                largeVideoParticipantId: 'local-screenshare',
                localParticipant: { id: 'local', local: true, name: 'Local' },
                localScreenShare: localScreenShareParticipant,
                toolboxVisible: true
            });

            expect(shouldDisplayStageParticipantBadge(state)).toBe(true);
        });

        it('returns false for local screen share when toolbox is not visible', () => {
            const localScreenShareParticipant: IParticipant = {
                id: 'local-screenshare',
                fakeParticipant: FakeParticipant.LocalScreenShare,
                local: true,
                name: 'My Screen'
            };

            const state = makeState({
                largeVideoParticipantId: 'local-screenshare',
                localParticipant: { id: 'local', local: true, name: 'Local' },
                localScreenShare: localScreenShareParticipant,
                toolboxVisible: false
            });

            expect(shouldDisplayStageParticipantBadge(state)).toBe(false);
        });
    });

    describe('isStageParticipantNameLabelRendered', () => {
        it('returns true when shouldDisplayStageParticipantBadge returns true', () => {
            const state = makeState({
                largeVideoParticipantId: 'remote1',
                localParticipant: { id: 'local', local: true, name: 'Local' },
                remoteParticipants: new Map([ [ 'remote1', { id: 'remote1', local: false, name: 'Remote' } ] ])
            });

            expect(isStageParticipantNameLabelRendered(state)).toBe(true);
        });

        it('returns true for screen share participant not in tile view', () => {
            const screenShareParticipant: IParticipant = {
                id: 'remote1-v1',
                fakeParticipant: FakeParticipant.RemoteScreenShare,
                local: false,
                name: 'Alice\'s Screen'
            };

            const state = makeState({
                largeVideoParticipantId: 'remote1-v1',
                localParticipant: { id: 'local', local: true, name: 'Local' },
                remoteParticipants: new Map([ [ 'remote1-v1', screenShareParticipant ] ]),
                layoutTileView: false
            });

            expect(isStageParticipantNameLabelRendered(state)).toBe(true);
        });

        it('returns false for screen share participant in tile view', () => {
            const screenShareParticipant: IParticipant = {
                id: 'remote1-v1',
                fakeParticipant: FakeParticipant.RemoteScreenShare,
                local: false,
                name: 'Alice\'s Screen'
            };

            const state = makeState({
                largeVideoParticipantId: 'remote1-v1',
                localParticipant: { id: 'local', local: true, name: 'Local' },
                remoteParticipants: new Map([ [ 'remote1-v1', screenShareParticipant ] ]),
                layoutTileView: true
            });

            expect(isStageParticipantNameLabelRendered(state)).toBe(false);
        });

        it('returns false when no large video participant (null participantId)', () => {
            const state = makeState({ largeVideoParticipantId: null });

            expect(isStageParticipantNameLabelRendered(state)).toBe(false);
        });

        it('returns false when selected participant is local', () => {
            const state = makeState({
                largeVideoParticipantId: 'local',
                localParticipant: { id: 'local', local: true, name: 'Me' }
            });

            expect(isStageParticipantNameLabelRendered(state)).toBe(false);
        });

        it('returns false for whiteboard participant not in tile view', () => {
            const whiteboardParticipant: IParticipant = {
                id: 'whiteboard-1',
                fakeParticipant: FakeParticipant.Whiteboard,
                local: false,
                name: 'Whiteboard'
            };

            const state = makeState({
                largeVideoParticipantId: 'whiteboard-1',
                localParticipant: { id: 'local', local: true, name: 'Local' },
                remoteParticipants: new Map([ [ 'whiteboard-1', whiteboardParticipant ] ]),
                fakeParticipants: new Map([ [ 'whiteboard-1', whiteboardParticipant ] ]),
                layoutTileView: false
            });

            // isStageParticipantNameLabelRendered returns true for screen share not in tile view
            // but for whiteboard, it should return false because shouldDisplayStageParticipantBadge is false
            // and isScreenShareParticipant is false for whiteboard
            expect(isStageParticipantNameLabelRendered(state)).toBe(false);
        });
    });

    describe('onSetDisplayName', () => {
        const dispatchMock = vi.fn();
        const onPostSubmitMock = vi.fn();

        beforeEach(() => {
            dispatchMock.mockClear();
            onPostSubmitMock.mockClear();
            updateSettingsMock.mockClear();
        });

        it('returns false when displayName is empty', () => {
            const result = onSetDisplayName(dispatchMock, onPostSubmitMock)('');

            expect(result).toBe(false);
            expect(dispatchMock).not.toHaveBeenCalled();
            expect(onPostSubmitMock).not.toHaveBeenCalled();
        });

        it('returns false when displayName is whitespace only', () => {
            const result = onSetDisplayName(dispatchMock, onPostSubmitMock)('   ');

            expect(result).toBe(false);
            expect(dispatchMock).not.toHaveBeenCalled();
            expect(onPostSubmitMock).not.toHaveBeenCalled();
        });

        it('returns false when displayName is null', () => {
            const result = onSetDisplayName(dispatchMock, onPostSubmitMock)(null as any);

            expect(result).toBe(false);
            expect(dispatchMock).not.toHaveBeenCalled();
            expect(onPostSubmitMock).not.toHaveBeenCalled();
        });

        it('returns false when displayName is undefined', () => {
            const result = onSetDisplayName(dispatchMock, onPostSubmitMock)(undefined as any);

            expect(result).toBe(false);
            expect(dispatchMock).not.toHaveBeenCalled();
            expect(onPostSubmitMock).not.toHaveBeenCalled();
        });

        it('dispatches updateSettings with displayName when valid', () => {
            const result = onSetDisplayName(dispatchMock, onPostSubmitMock)('New Name');

            expect(result).toBe(true);
            expect(updateSettingsMock).toHaveBeenCalledWith({ displayName: 'New Name' });
            expect(dispatchMock).toHaveBeenCalledWith(updateSettingsMock.mock.results[0].value);
        });

        it('calls onPostSubmit when provided and valid', () => {
            onSetDisplayName(dispatchMock, onPostSubmitMock)('New Name');
            expect(onPostSubmitMock).toHaveBeenCalled();
        });
    });
});
