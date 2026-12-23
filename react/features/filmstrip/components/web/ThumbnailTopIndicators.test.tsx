// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../base/environment/utils', () => ({
    isMobileBrowser: () => false
}));

vi.mock('../../../base/participants/functions', () => ({
    isScreenShareParticipantById: () => false
}));

vi.mock('../../../connection-indicator/components/web/ConnectionIndicator', () => ({
    default: () => null
}));

vi.mock('../../../multi-screen/components/SendToSecondScreenIcon', () => ({
    default: () => null
}));

vi.mock('../../functions.web', () => ({
    getIndicatorsTooltipPosition: () => 'top'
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

import { THUMBNAIL_TYPE } from '../../constants';

import ThumbnailTopIndicators from './ThumbnailTopIndicators';

describe('ThumbnailTopIndicators', () => {
    let container: HTMLDivElement;
    let errors: unknown[];
    let root: Root | null;

    const store = {
        dispatch: vi.fn(),
        getState: () => ({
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
        }),
        subscribe: () => () => {
            // no-op
        }
    } as any;

    beforeEach(() => {
        errors = [];
        (globalThis as any).interfaceConfig = {};
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container, {
            onUncaughtError: (error: unknown) => errors.push(error)
        } as any);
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
            disableConnectionIndicator: true,
            hidePopover: vi.fn(),
            indicatorsClassName: '',
            isHovered: false,
            local: false,
            participantId: 'p1',
            popoverVisible: false,
            showPopover: vi.fn(),
            thumbnailType: THUMBNAIL_TYPE.TILE
        };

        flushSync(() => {
            root?.render(
                <Provider store = { store }>
                    <ThumbnailTopIndicators { ...baseProps } />
                </Provider>
            );
        });
        expect(errors).toEqual([]);

        flushSync(() => {
            root?.render(
                <Provider store = { store }>
                    <ThumbnailTopIndicators
                        { ...baseProps }
                        disableConnectionIndicator = { false } />
                </Provider>
            );
        });
        expect(errors).toEqual([]);
    });
});
