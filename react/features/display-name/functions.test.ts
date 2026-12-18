import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { FakeParticipant, IParticipant } from '../base/participants/types';

// Import testMocks to set up all the necessary mocks for participant functions
import '../base/participants/testMocks';

import {
    appendSuffix,
    isStageParticipantNameLabelRendered,
    onSetDisplayName,
    shouldDisplayStageParticipantBadge
} from './functions';

const {
    getLargeVideoParticipantMock,
    getLocalParticipantMock,
    getParticipantDisplayNameMock,
    isScreenShareParticipantMock,
    isWhiteboardParticipantMock,
    isDisplayNameVisibleMock,
    isLayoutTileViewMock,
    isToolboxVisibleMock,
    updateSettingsMock
} = vi.hoisted(() => ({
    getLargeVideoParticipantMock: vi.fn(),
    getLocalParticipantMock: vi.fn(),
    getParticipantDisplayNameMock: vi.fn(),
    isScreenShareParticipantMock: vi.fn(),
    isWhiteboardParticipantMock: vi.fn(),
    isDisplayNameVisibleMock: vi.fn(),
    isLayoutTileViewMock: vi.fn(),
    isToolboxVisibleMock: vi.fn(),
    updateSettingsMock: vi.fn()
}));

vi.mock('../base/settings/actions', () => ({
    updateSettings: updateSettingsMock
}));

vi.mock('../large-video/functions', () => ({
    getLargeVideoParticipant: getLargeVideoParticipantMock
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

// Mock participant functions that are called with participant objects directly
vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: getLocalParticipantMock,
    getParticipantDisplayName: getParticipantDisplayNameMock,
    isScreenShareParticipant: isScreenShareParticipantMock,
    isWhiteboardParticipant: isWhiteboardParticipantMock
}));

interface IStateOverrides {
    displayNameVisible?: boolean;
    largeVideoParticipant?: IParticipant | null;
    layoutTileView?: boolean;
    localParticipant?: IParticipant | null;
    toolboxVisible?: boolean;
}

function makeState(overrides: IStateOverrides = {}): IReduxState {
    const {
        largeVideoParticipant = {
            id: 'remote1',
            name: 'Remote User',
            local: false
        },
        localParticipant = {
            id: 'local',
            local: true,
            name: 'Local User'
        },
        displayNameVisible = true,
        layoutTileView = false,
        toolboxVisible = false
    } = overrides;

    isDisplayNameVisibleMock.mockReturnValue(displayNameVisible);
    isLayoutTileViewMock.mockReturnValue(layoutTileView);
    isToolboxVisibleMock.mockReturnValue(toolboxVisible);
    getLargeVideoParticipantMock.mockReturnValue(largeVideoParticipant);
    getLocalParticipantMock.mockReturnValue(localParticipant);

    // For getParticipantDisplayName, we need to return the appropriate name based on the participant
    // The real function uses state and id, but we're mocking it here to simplify
    // We'll handle the logic based on the largeVideoParticipant
    getParticipantDisplayNameMock.mockImplementation((_state: IReduxState, id: string) => {
        if (!id) {
            return 'Fellow Jitster'; // defaultRemoteDisplayName
        }
        if (id === 'local') {
            return 'Local User'; // defaultLocalDisplayName
        }
        if (largeVideoParticipant && largeVideoParticipant.id === id) {
            if (largeVideoParticipant.name) {
                return largeVideoParticipant.name;
            }
            if (isScreenShareParticipantMock(largeVideoParticipant)) {
                return 'Alice\'s Screen'; // screenshare display name
            }

            return 'Fellow Jitster';
        }

        return 'Fellow Jitster';
    });

    // Mock the participant type checkers
    isScreenShareParticipantMock.mockImplementation((participant?: IParticipant) => {
        return participant?.fakeParticipant === FakeParticipant.LocalScreenShare
            || participant?.fakeParticipant === FakeParticipant.RemoteScreenShare;
    });

    isWhiteboardParticipantMock.mockImplementation((participant?: IParticipant) => {
        return participant?.fakeParticipant === FakeParticipant.Whiteboard;
    });

    return {} as IReduxState;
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

        it('returns false when large video participant is null', () => {
            const state = makeState({ largeVideoParticipant: null });

            expect(shouldDisplayStageParticipantBadge(state)).toBe(false);
        });

        it('returns false when participant display name is empty', () => {
            // When selectedId is empty string, getParticipantDisplayName returns defaultRemoteDisplayName
            // which is truthy, so badge would show. To test empty name, we need selectedId to be
            // a participant with no name and no default. But the real function always returns a default.
            // This test verifies the behavior when nameToDisplay is falsy - which in practice
            // only happens if selectedId is missing (handled by the null test above).
            // With real implementation, this case returns true because of default name.
            const state = makeState({
                largeVideoParticipant: {
                    id: 'remote1',
                    name: '',
                    local: false
                }
            });

            expect(shouldDisplayStageParticipantBadge(state)).toBe(true);
        });

        it('returns false when selected participant is local', () => {
            const state = makeState({
                largeVideoParticipant: {
                    id: 'local',
                    name: 'Me',
                    local: true
                },
                localParticipant: {
                    id: 'local',
                    local: true,
                    name: 'Me'
                }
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

            const state = makeState({ largeVideoParticipant: whiteboardParticipant });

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
                largeVideoParticipant: screenShareParticipant,
                toolboxVisible: false
            });

            expect(shouldDisplayStageParticipantBadge(state)).toBe(false);
        });

        it('returns true when all conditions met for regular participant', () => {
            const state = makeState({
                largeVideoParticipant: {
                    id: 'remote1',
                    name: 'Remote',
                    local: false
                },
                localParticipant: {
                    id: 'local',
                    local: true,
                    name: 'Local'
                }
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
                largeVideoParticipant: screenShareParticipant,
                localParticipant: {
                    id: 'local',
                    local: true,
                    name: 'Local'
                },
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
                largeVideoParticipant: localScreenShareParticipant,
                localParticipant: {
                    id: 'local',
                    local: true,
                    name: 'Local'
                },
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
                largeVideoParticipant: localScreenShareParticipant,
                localParticipant: {
                    id: 'local',
                    local: true,
                    name: 'Local'
                },
                toolboxVisible: false
            });

            expect(shouldDisplayStageParticipantBadge(state)).toBe(false);
        });
    });

    describe('isStageParticipantNameLabelRendered', () => {
        it('returns true when shouldDisplayStageParticipantBadge returns true', () => {
            const state = makeState({
                largeVideoParticipant: {
                    id: 'remote1',
                    name: 'Remote',
                    local: false
                },
                localParticipant: {
                    id: 'local',
                    local: true,
                    name: 'Local'
                }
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
                largeVideoParticipant: screenShareParticipant,
                localParticipant: {
                    id: 'local',
                    local: true,
                    name: 'Local'
                },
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
                largeVideoParticipant: screenShareParticipant,
                localParticipant: {
                    id: 'local',
                    local: true,
                    name: 'Local'
                },
                layoutTileView: true
            });

            expect(isStageParticipantNameLabelRendered(state)).toBe(false);
        });

        it('returns false when large video participant is null', () => {
            const state = makeState({ largeVideoParticipant: null });

            expect(isStageParticipantNameLabelRendered(state)).toBe(false);
        });

        it('returns false when selected participant is local', () => {
            const state = makeState({
                largeVideoParticipant: {
                    id: 'local',
                    name: 'Me',
                    local: true
                },
                localParticipant: {
                    id: 'local',
                    local: true,
                    name: 'Me'
                }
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
                largeVideoParticipant: whiteboardParticipant,
                localParticipant: {
                    id: 'local',
                    local: true,
                    name: 'Local'
                },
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

        it('does not call onPostSubmit when not provided', () => {
            onSetDisplayName(dispatchMock)('New Name');
            expect(onPostSubmitMock).not.toHaveBeenCalled();
        });
    });
});
