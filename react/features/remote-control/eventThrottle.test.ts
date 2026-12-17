import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import RemoteControlEventThrottle, { IRemoteControlEvent } from './eventThrottle';

describe('RemoteControlEventThrottle', () => {
    let sent: IRemoteControlEvent[];
    let sendTimes: number[];
    let throttle: RemoteControlEventThrottle;

    beforeEach(() => {
        vi.useFakeTimers();
        sent = [];
        sendTimes = [];

        // 50 intervals per second: one every 20 ms. The default clock
        // (performance.now) is faked by vi.useFakeTimers.
        throttle = new RemoteControlEventThrottle(event => {
            sent.push(event);
            sendTimes.push(performance.now());
        }, 50);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    /**
     * Returns the times at which messages of the given type were sent.
     *
     * @param {string} type - The type of the messages.
     * @returns {number[]}
     */
    function timesOf(type: string) {
        return sendTimes.filter((_, i) => sent[i].type === type);
    }

    /**
     * Returns the smallest gap between two consecutive times.
     *
     * @param {number[]} times - The times, in increasing order.
     * @returns {number}
     */
    function minGap(times: number[]) {
        let gap = Infinity;

        for (let i = 1; i < times.length; i++) {
            gap = Math.min(gap, times[i] - times[i - 1]);
        }

        return gap;
    }

    it('sends the first mousemove at once', () => {
        throttle.mouseMove(0.1, 0.2);

        expect(sent).toEqual([ { type: 'mousemove', x: 0.1, y: 0.2 } ]);
    });

    it('sends only the latest position within one interval', () => {
        throttle.mouseMove(0.1, 0.1);
        throttle.mouseMove(0.2, 0.2);
        throttle.mouseMove(0.3, 0.3);

        expect(sent).toHaveLength(1);

        vi.advanceTimersByTime(19);
        expect(sent).toHaveLength(1);

        vi.advanceTimersByTime(1);
        expect(sent).toEqual([
            { type: 'mousemove', x: 0.1, y: 0.1 },
            { type: 'mousemove', x: 0.3, y: 0.3 }
        ]);
    });

    it('keeps the interval between moves for a continuous stream', () => {
        // One move every 7 ms (about 143 per second) for one second. The fake
        // clock moves in whole milliseconds.
        for (let i = 0; i < 143; i++) {
            throttle.mouseMove(i / 143, 0.5);
            vi.advanceTimersByTime(7);
        }
        vi.runAllTimers();

        expect(sent.length).toBeLessThanOrEqual(51);
        expect(sent.length).toBeGreaterThanOrEqual(49);
        expect(minGap(sendTimes)).toBeGreaterThanOrEqual(20);
        expect(sent[sent.length - 1]).toEqual({ type: 'mousemove', x: 142 / 143, y: 0.5 });
    });

    it('keeps the interval when moves and scrolls alternate', () => {
        // One move and one scroll every 7 ms for one second.
        for (let i = 0; i < 143; i++) {
            throttle.mouseMove(i / 143, 0.5);
            throttle.mouseScroll(0, 1);
            vi.advanceTimersByTime(7);
        }
        vi.runAllTimers();

        const moveTimes = timesOf('mousemove');
        const scrollTimes = timesOf('mousescroll');

        expect(moveTimes.length).toBeLessThanOrEqual(51);
        expect(scrollTimes.length).toBeLessThanOrEqual(51);
        expect(minGap(moveTimes)).toBeGreaterThanOrEqual(20);
        expect(minGap(scrollTimes)).toBeGreaterThanOrEqual(20);

        // No scroll delta is lost.
        const totalScroll = sent
            .filter(e => e.type === 'mousescroll')
            .reduce((sum, e) => sum + (e.y as number), 0);

        expect(totalScroll).toBe(143);
        expect(sent.filter(e => e.type === 'mousemove').pop())
            .toEqual({ type: 'mousemove', x: 142 / 143, y: 0.5 });
    });

    it('sends the pending move before the pending scroll', () => {
        throttle.mouseMove(0.1, 0.1);
        throttle.mouseScroll(0, 10);
        throttle.mouseMove(0.2, 0.2);
        throttle.mouseScroll(0, 10);
        throttle.mouseMove(0.3, 0.3);

        vi.runAllTimers();

        expect(sent).toEqual([
            { type: 'mousemove', x: 0.1, y: 0.1 },
            { type: 'mousemove', x: 0.3, y: 0.3 },
            { type: 'mousescroll', x: 0, y: 20 }
        ]);
    });

    it('sends the pending move before a click', () => {
        throttle.mouseMove(0.1, 0.1);
        throttle.mouseMove(0.4, 0.6);
        throttle.sendNow({ type: 'mousedown', button: 1 });

        expect(sent).toEqual([
            { type: 'mousemove', x: 0.1, y: 0.1 },
            { type: 'mousemove', x: 0.4, y: 0.6 },
            { type: 'mousedown', button: 1 }
        ]);

        // The timer of the flushed move is cancelled.
        vi.runAllTimers();
        expect(sent).toHaveLength(3);
    });

    it('sends the pending scroll before a click', () => {
        throttle.mouseScroll(0, 5);
        throttle.mouseScroll(0, 5);
        throttle.sendNow({ type: 'mousedown', button: 1 });

        expect(sent).toEqual([
            { type: 'mousescroll', x: 0, y: 5 },
            { type: 'mousescroll', x: 0, y: 5 },
            { type: 'mousedown', button: 1 }
        ]);
    });

    it('sends the pending move before a key', () => {
        throttle.mouseMove(0.1, 0.1);
        throttle.mouseMove(0.7, 0.8);
        throttle.sendNow({ type: 'keydown', key: 'a', modifiers: [] });

        expect(sent.map(e => e.type)).toEqual([ 'mousemove', 'mousemove', 'keydown' ]);
        expect(sent[1]).toEqual({ type: 'mousemove', x: 0.7, y: 0.8 });
    });

    it('never delays a click or a key', () => {
        throttle.sendNow({ type: 'mousedown', button: 1 });
        throttle.sendNow({ type: 'mouseup', button: 1 });
        throttle.sendNow({ type: 'keydown', key: 'a', modifiers: [] });
        throttle.sendNow({ type: 'keyup', key: 'a', modifiers: [] });

        expect(sent.map(e => e.type)).toEqual([ 'mousedown', 'mouseup', 'keydown', 'keyup' ]);
    });

    it('adds the deltas of the scroll events within one interval', () => {
        throttle.mouseScroll(0, 4);
        throttle.mouseScroll(0, 3);
        throttle.mouseScroll(1, 5);

        vi.runAllTimers();

        expect(sent).toEqual([
            { type: 'mousescroll', x: 0, y: 4 },
            { type: 'mousescroll', x: 1, y: 8 }
        ]);
    });

    it('drops the pending events on reset', () => {
        throttle.mouseMove(0.1, 0.1);
        throttle.mouseMove(0.2, 0.2);
        throttle.mouseScroll(0, 3);
        throttle.reset();

        vi.runAllTimers();
        expect(sent).toEqual([ { type: 'mousemove', x: 0.1, y: 0.1 } ]);

        // After a reset, the next move is sent at once.
        throttle.mouseMove(0.3, 0.3);
        expect(sent).toHaveLength(2);
    });

    it('waits at most one interval when the clock goes back', () => {
        let now = 10000;
        const steppedSent: IRemoteControlEvent[] = [];
        const stepped = new RemoteControlEventThrottle(
            event => steppedSent.push(event), 50, undefined, () => now);

        stepped.mouseMove(0.1, 0.1);

        // The clock goes back by 5 seconds.
        now = 5000;
        stepped.mouseMove(0.2, 0.2);

        vi.advanceTimersByTime(20);
        expect(steppedSent).toEqual([
            { type: 'mousemove', x: 0.1, y: 0.1 },
            { type: 'mousemove', x: 0.2, y: 0.2 }
        ]);
    });

    describe('while the channel is blocked', () => {
        let blocked: boolean;
        let gated: RemoteControlEventThrottle;

        beforeEach(() => {
            blocked = false;
            gated = new RemoteControlEventThrottle(event => {
                sent.push(event);
                sendTimes.push(performance.now());
            }, 50, () => blocked);
        });

        it('keeps only the latest position and sends it when the channel drains', () => {
            blocked = true;
            for (let i = 1; i <= 10; i++) {
                gated.mouseMove(i / 10, 0.5);
                vi.advanceTimersByTime(7);
            }
            expect(sent).toEqual([]);

            blocked = false;
            vi.advanceTimersByTime(20);
            expect(sent).toEqual([ { type: 'mousemove', x: 1, y: 0.5 } ]);
        });

        it('adds the scroll deltas while blocked', () => {
            blocked = true;
            gated.mouseScroll(0, 3);
            vi.advanceTimersByTime(50);
            gated.mouseScroll(0, 4);
            vi.advanceTimersByTime(50);
            expect(sent).toEqual([]);

            blocked = false;
            vi.advanceTimersByTime(20);
            expect(sent).toEqual([ { type: 'mousescroll', x: 0, y: 7 } ]);
        });

        it('still sends a click, after the pending move', () => {
            blocked = true;
            gated.mouseMove(0.4, 0.6);
            gated.sendNow({ type: 'mousedown', button: 1 });

            expect(sent).toEqual([
                { type: 'mousemove', x: 0.4, y: 0.6 },
                { type: 'mousedown', button: 1 }
            ]);
        });

        it('stops checking after a click sends the pending move', () => {
            let checks = 0;
            const counted = new RemoteControlEventThrottle(() => undefined, 50, () => {
                checks++;

                return true;
            });

            counted.mouseMove(0.1, 0.1);
            vi.advanceTimersByTime(100);
            counted.sendNow({ type: 'mousedown', button: 1 });

            const checksAtClick = checks;

            vi.advanceTimersByTime(1000);
            expect(checks).toBe(checksAtClick);
        });

        it('keeps the rate limit after the channel drains', () => {
            blocked = true;
            gated.mouseMove(0.1, 0.1);
            vi.advanceTimersByTime(100);
            blocked = false;

            for (let i = 0; i < 143; i++) {
                gated.mouseMove(i / 143, 0.5);
                vi.advanceTimersByTime(7);
            }
            vi.runAllTimers();

            expect(minGap(sendTimes)).toBeGreaterThanOrEqual(20);
        });

        it('checks the channel at most once per interval', () => {
            let checks = 0;
            const counted = new RemoteControlEventThrottle(() => undefined, 50, () => {
                checks++;

                return true;
            });

            // A move every 7 ms for one second.
            for (let i = 0; i < 143; i++) {
                counted.mouseMove(i / 143, 0.5);
                vi.advanceTimersByTime(7);
            }

            expect(checks).toBeLessThanOrEqual(51);
        });

        it('stops checking after a reset', () => {
            let checks = 0;
            const counted = new RemoteControlEventThrottle(() => undefined, 50, () => {
                checks++;

                return true;
            });

            counted.mouseMove(0.1, 0.1);
            vi.advanceTimersByTime(100);
            counted.reset();

            const checksAtReset = checks;

            vi.advanceTimersByTime(1000);
            expect(checks).toBe(checksAtReset);
        });
    });
});
