import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { isJwtFeatureEnabledStateless } from '../base/jwt/functions';
import { IGUMPendingState } from '../base/media/types';
import { iAmVisitor } from '../visitors/functions';

import {
    getJwtDisabledButtons,
    getToolbarButtons,
    isAudioMuteButtonDisabled,
    isButtonEnabled
} from './functions.any';

vi.mock('../base/jwt/functions', () => ({
    isJwtFeatureEnabledStateless: vi.fn(() => false)
}));
vi.mock('../visitors/functions', () => ({
    iAmVisitor: vi.fn(() => false)
}));

const defaultConfig: Partial<IReduxState['features/base/config']> = {};
const defaultMedia: Partial<IReduxState['features/base/media']> = {
    audio: {
        available: true,
        gumPending: IGUMPendingState.NONE,
        muted: false,
        unmuteBlocked: false
    } as IReduxState['features/base/media']['audio']
};
const defaultToolbox: Partial<IReduxState['features/toolbox']> = {
    toolbarButtons: []
};

const createState = (overrides: {
    'features/base/config'?: Partial<IReduxState['features/base/config']>;
    'features/base/media'?: Partial<IReduxState['features/base/media']>;
    'features/toolbox'?: Partial<IReduxState['features/toolbox']>;
} = {}): IReduxState => ({
    'features/base/config': {
        ...defaultConfig,
        ...overrides['features/base/config']
    },
    'features/base/media': {
        ...defaultMedia,
        ...overrides['features/base/media'],
        audio: {
            ...defaultMedia.audio,
            ...overrides['features/base/media']?.audio
        }
    },
    'features/toolbox': {
        ...defaultToolbox,
        ...overrides['features/toolbox']
    }
}) as unknown as IReduxState;

describe('Toolbox Functions (Any) Unit Tests', () => {
    beforeEach(() => {
        vi.mocked(isJwtFeatureEnabledStateless).mockReset().mockReturnValue(false);
        vi.mocked(iAmVisitor).mockReset().mockReturnValue(false);
    });

    describe('isAudioMuteButtonDisabled', () => {
        it('returns false when audio is available, unblocked, and not visitor or startSilent', () => {
            expect(isAudioMuteButtonDisabled(createState())).toBe(false);
        });

        it('returns true when audio is unavailable or startSilent is enabled', () => {
            expect(isAudioMuteButtonDisabled(createState({
                'features/base/media': {
                    audio: { available: false } as IReduxState['features/base/media']['audio']
                }
            }))).toBe(true);

            expect(isAudioMuteButtonDisabled(createState({
                'features/base/config': { startSilent: true }
            }))).toBe(true);
        });

        it('returns false when unmuteBlocked is true but audio is not muted', () => {
            expect(isAudioMuteButtonDisabled(createState({
                'features/base/media': {
                    audio: { muted: false, unmuteBlocked: true } as IReduxState['features/base/media']['audio']
                }
            }))).toBe(false);
        });

        it('returns true when muted and unmuteBlocked, gumPending is active, or user is visitor', () => {
            expect(isAudioMuteButtonDisabled(createState({
                'features/base/media': {
                    audio: { muted: true, unmuteBlocked: true } as IReduxState['features/base/media']['audio']
                }
            }))).toBe(true);

            expect(isAudioMuteButtonDisabled(createState({
                'features/base/media': {
                    audio: { gumPending: IGUMPendingState.PENDING_UNMUTE } as IReduxState['features/base/media']['audio']
                }
            }))).toBe(true);

            vi.mocked(iAmVisitor).mockReturnValue(true);
            expect(isAudioMuteButtonDisabled(createState())).toBe(true);
        });
    });

    describe('getJwtDisabledButtons', () => {
        it('disables livestreaming and closedcaptions when neither JWT features nor transcription are active', () => {
            expect(getJwtDisabledButtons(false, false, {})).toEqual([ 'livestreaming', 'closedcaptions' ]);
        });

        it('keeps closedcaptions enabled when transcribing or CC tab is enabled', () => {
            expect(getJwtDisabledButtons(true, false, {})).toEqual([ 'livestreaming' ]);
            expect(getJwtDisabledButtons(false, true, {})).toEqual([ 'livestreaming' ]);
        });

        it('returns empty array when both JWT features are enabled', () => {
            const features = { livestreaming: true, transcription: true };

            vi.mocked(isJwtFeatureEnabledStateless).mockReturnValue(true);

            expect(getJwtDisabledButtons(false, false, features)).toEqual([]);
            expect(isJwtFeatureEnabledStateless).toHaveBeenCalledWith({
                feature: 'livestreaming',
                ifNotInFeatures: false,
                localParticipantFeatures: features
            });
            expect(isJwtFeatureEnabledStateless).toHaveBeenCalledWith({
                feature: 'transcription',
                ifNotInFeatures: false,
                localParticipantFeatures: features
            });
        });
    });

    describe('getToolbarButtons', () => {
        it('uses definedToolbarButtons when config.toolbarButtons is not an array', () => {
            expect(getToolbarButtons(createState(), [ 'microphone', 'camera' ])).toEqual([ 'microphone', 'camera' ]);
        });

        it('uses config.toolbarButtons and appends customToolbarButtons', () => {
            const state = createState({
                'features/base/config': {
                    customToolbarButtons: [ { icon: 'icon', id: 'custom-1', text: 'Custom' } ],
                    toolbarButtons: [ 'microphone', 'hangup' ]
                }
            });

            expect(getToolbarButtons(state, [ 'camera' ])).toEqual([ 'microphone', 'hangup', 'custom-1' ]);
        });

        it('filters buttons to VISITORS_MODE_BUTTONS when local user is a visitor', () => {
            vi.mocked(iAmVisitor).mockReturnValue(true);
            const state = createState({
                'features/base/config': {
                    toolbarButtons: [ 'microphone', 'chat', 'raisehand', 'hangup' ]
                }
            });

            expect(getToolbarButtons(state, [])).toEqual([ 'chat', 'hangup', 'raisehand' ]);
        });
    });

    describe('isButtonEnabled', () => {
        it('checks inclusion against an array or features/toolbox.toolbarButtons', () => {
            expect(isButtonEnabled('chat', [ 'microphone', 'chat' ])).toBe(true);
            expect(isButtonEnabled('camera', [ 'microphone', 'chat' ])).toBe(false);

            const state = createState({
                'features/toolbox': { toolbarButtons: [ 'hangup' ] }
            });

            expect(isButtonEnabled('hangup', state)).toBe(true);
            expect(isButtonEnabled('chat', state)).toBe(false);
        });
    });
});
