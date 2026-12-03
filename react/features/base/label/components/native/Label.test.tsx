import React from 'react';
import { describe, expect, it, vi } from 'vitest';

import Label from './Label';

const mocks = vi.hoisted(() => {
    return {
        animations: [] as Array<{ start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; }>
    };
});

// A stand-in for the parts of react-native's Animated the label uses: values that can be set, and a pulse loop
// which records whether it was started and stopped.
vi.mock('react-native', () => {
    class Value {
        value: number;

        constructor(value: number) {
            this.value = value;
        }

        setValue(value: number) {
            this.value = value;
        }
    }

    return {
        Animated: {
            Value,
            View: 'Animated.View',
            loop: () => {
                const animation = { start: vi.fn(), stop: vi.fn() };

                mocks.animations.push(animation);

                return animation;
            },
            sequence: (animations: unknown[]) => animations,
            timing: (value: unknown, config: object) => {
                return { config, value };
            }
        },
        Text: 'Text'
    };
});
vi.mock('../../../icons/components/Icon', () => ({ default: () => null }));
vi.mock('../../../styles/functions.native', () => ({ combineStyles: (a: object, b: object) => [ a, b ] }));
vi.mock('./styles', () => ({ default: { labelContainer: {}, labelOff: { opacity: 0.3 }, labelText: {} } }));

type Status = 'in_progress' | 'off' | 'on';

/**
 * Mounts a label and returns a way to update its status as React would.
 *
 * @param {Status} status - The initial status.
 * @returns {Object}
 */
function mount(status: Status) {
    const label = new Label({ status });

    label.componentDidMount();

    return {
        label,
        setStatus(newStatus: Status) {
            const prevProps = label.props;

            // @ts-expect-error Props are read-only for components, not for the test that plays React.
            label.props = { status: newStatus };
            label.componentDidUpdate(prevProps);
        }
    };
}

/**
 * Returns the opacity the label renders with.
 *
 * @param {Label} label - The label.
 * @returns {unknown}
 */
function renderedOpacity(label: Label) {
    const element = label.render() as React.ReactElement<{ style: Array<{ opacity?: unknown; }>; }>;

    return element.props.style[1]?.opacity;
}

describe('native Label', () => {
    it('pulses while in progress', () => {
        mocks.animations.length = 0;
        const { label } = mount('in_progress');

        expect(mocks.animations).toHaveLength(1);
        expect(mocks.animations[0].start).toHaveBeenCalled();
        expect(renderedOpacity(label)).toBe(label.state.pulseAnimation);
    });

    it('is fully opaque, and stays bound to the pulse value, once no longer in progress', () => {
        mocks.animations.length = 0;
        const { label, setStatus } = mount('in_progress');

        // The pulse stopped somewhere between two of its steps.
        label.state.pulseAnimation.setValue(0.3);
        setStatus('on');

        expect(mocks.animations[0].stop).toHaveBeenCalled();
        expect(renderedOpacity(label)).toBe(label.state.pulseAnimation);
        expect((label.state.pulseAnimation as unknown as { value: number; }).value).toBe(1);
    });

    it('starts fully opaque when it is on from the start', () => {
        const { label } = mount('on');

        expect(renderedOpacity(label)).toBe(label.state.pulseAnimation);
        expect((label.state.pulseAnimation as unknown as { value: number; }).value).toBe(1);
    });

    it('is faded when off', () => {
        const { label } = mount('off');

        expect(renderedOpacity(label)).toBe(0.3);
    });

    it('stops the pulse when unmounted', () => {
        mocks.animations.length = 0;
        const { label } = mount('in_progress');

        label.componentWillUnmount();

        expect(mocks.animations[0].stop).toHaveBeenCalled();
    });
});
