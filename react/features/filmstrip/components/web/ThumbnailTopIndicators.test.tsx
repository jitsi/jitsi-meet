// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-redux', () => ({
    connect: () => (component: unknown) => component,
    useSelector: (selector: (state: any) => unknown) => selector({
        'features/base/config': {
            connectionIndicators: {
                autoHide: true,
                disabled: false
            }
        },
        'features/base/participants': {
            local: { id: 'local' },
            remote: new Map()
        }
    })
}));

vi.mock('../../../../../modules/UI/videolayout/LargeVideoManager', () => ({}));
vi.mock('../../../../../modules/UI/videolayout/VideoContainer', () => ({}));
vi.mock('../../../base/environment/environment', () => ({}));
vi.mock('../../../base/i18n/languageDetector.web', () => ({
    default: {}
}));
vi.mock('../../../base/i18n/i18next', () => ({
    default: {
        t: (key: string) => key
    }
}));
vi.mock('../../../base/lib-jitsi-meet', () => ({
    JitsiRecordingConstants: {
        status: {
            OFF: 'off',
            ON: 'on',
            PENDING: 'pending'
        }
    },
    JitsiTrackErrors: {}
}));
vi.mock('../../../base/lib-jitsi-meet/_', () => ({
    default: {
        analytics: {},
        constants: {
            iceRestartReason: {},
            mediaConnectivityStatus: {},
            recording: {},
            sipVideoGW: {},
            transcription: {}
        },
        errors: {
            audioTranslation: {},
            conference: {},
            connection: {},
            track: {}
        },
        events: {
            conference: {},
            connection: {},
            detection: {},
            e2eping: {},
            mediaDevices: {},
            track: {}
        },
        util: {
            browser: {}
        }
    }
}));

vi.mock('../../../base/environment/utils', () => ({
    isMobileBrowser: () => false
}));

vi.mock('../../../base/participants/functions', () => ({
    isScreenShareParticipantById: () => false
}));

vi.mock('../../../connection-indicator/components/web/ConnectionIndicator', () => ({
    default: () => null
}));

vi.mock('./PinnedIndicator', () => ({
    default: () => null
}));

vi.mock('./RaisedHandIndicator', () => ({
    default: () => null
}));

vi.mock('./StatusIndicators', () => ({
    default: () => null
}));

vi.mock('./VideoMenuTriggerButton', () => ({
    default: () => null
}));

vi.mock('./SecondScreenIndicator', () => ({
    default: () => null
}));

import ThumbnailTopIndicators from './ThumbnailTopIndicators';

describe('ThumbnailTopIndicators', () => {
    let container: HTMLDivElement;
    let root: Root | null;

    beforeEach(() => {
        (globalThis as any).interfaceConfig = {};
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        if (root) {
            flushSync(() => {
                root?.unmount();
            });
            root = null;
        }
        container.remove();
    });

    it('does not throw when disableConnectionIndicator changes while mounted', () => {
        const baseProps = {
            currentLayout: 'tile-view',
            disableConnectionIndicator: true,
            hidePopover: vi.fn(),
            indicatorsClassName: '',
            isHovered: false,
            isVirtualScreenshareParticipant: false,
            local: false,
            participantId: 'p1',
            popoverVisible: false,
            showPopover: vi.fn(),
            thumbnailType: 'TILE_VIEW'
        };

        flushSync(() => {
            root?.render(<ThumbnailTopIndicators { ...baseProps } />);
        });

        expect(() => {
            flushSync(() => {
                root?.render(
                    <ThumbnailTopIndicators
                        { ...baseProps }
                        disableConnectionIndicator = { false } />
                );
            });
        }).not.toThrow();
    });
});
