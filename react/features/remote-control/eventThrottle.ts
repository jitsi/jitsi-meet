import { EVENTS } from './constants';

/**
 * A remote control event that the controller sends.
 */
export interface IRemoteControlEvent {
    [key: string]: unknown;
    type: string;
}

/**
 * A pair of coordinates or deltas.
 */
interface IPoint {
    x: number;
    y: number;
}

/**
 * Limits the rate of the mousemove and mousescroll events that the controller
 * sends.
 *
 * The throttle keeps one pending mousemove and one pending mousescroll. A
 * mousemove replaces the pending mousemove: only the latest position is sent.
 * A mousescroll adds its deltas to the pending mousescroll, so that the total
 * scroll distance does not change. When the interval since the last send is
 * over, the throttle sends the pending mousemove and then the pending
 * mousescroll. So it sends at most one mousemove and one mousescroll in each
 * interval, and the controlled side applies the scroll at the latest position
 * of the cursor.
 *
 * While {@code isBlocked} returns true (for example, while the send buffer of
 * the channel is full), the throttle keeps the pending events and checks again
 * after one interval. So it does not queue positions that are already old.
 *
 * Events given to {@code sendNow} (clicks and keys) are sent at once, after
 * the pending events, also while the throttle is blocked. The controlled side
 * then applies a click or a key at the latest position of the cursor.
 *
 * On the controlled side, a drag gets fewer intermediate positions than the
 * browser delivers. For a drag at 1500 pixels per second and 60 events per
 * second, the positions are 25 pixels apart.
 */
export default class RemoteControlEventThrottle {
    private readonly _isBlocked: () => boolean;
    private readonly _minInterval: number;
    private readonly _now: () => number;
    private readonly _send: (event: IRemoteControlEvent) => void;
    private _lastSent = -Infinity;
    private _pendingMove: IPoint | undefined;
    private _pendingScroll: IPoint | undefined;
    private _timeout: ReturnType<typeof setTimeout> | undefined;

    /**
     * Creates a new instance.
     *
     * @param {Function} send - The function that sends one event.
     * @param {number} maxEventsPerSecond - The number of intervals per second.
     * In each interval, the throttle sends at most one mousemove and one
     * mousescroll.
     * @param {Function} [isBlocked] - Returns true when the throttle must not
     * send a mousemove or a mousescroll now. The default always returns false.
     * @param {Function} [now] - Returns the current time in milliseconds. The
     * default is {@code performance.now}, which does not go back when the
     * system clock changes.
     */
    constructor(
            send: (event: IRemoteControlEvent) => void,
            maxEventsPerSecond: number,
            isBlocked: () => boolean = () => false,
            now: () => number = () => performance.now()) {
        this._send = send;
        this._minInterval = 1000 / maxEventsPerSecond;
        this._isBlocked = isBlocked;
        this._now = now;
    }

    /**
     * Sends a mousemove event now, or keeps it as the pending mousemove until
     * the interval is over.
     *
     * @param {number} x - The x coordinate, as a fraction (0 to 1) of the width
     * of the capture area.
     * @param {number} y - The y coordinate, as a fraction (0 to 1) of the
     * height of the capture area.
     * @returns {void}
     */
    mouseMove(x: number, y: number) {
        this._pendingMove = {
            x,
            y
        };
        this._schedule();
    }

    /**
     * Sends a mousescroll event now, or adds its deltas to the pending
     * mousescroll until the interval is over.
     *
     * @param {number} x - The horizontal scroll delta.
     * @param {number} y - The vertical scroll delta.
     * @returns {void}
     */
    mouseScroll(x: number, y: number) {
        if (this._pendingScroll) {
            this._pendingScroll.x += x;
            this._pendingScroll.y += y;
        } else {
            this._pendingScroll = {
                x,
                y
            };
        }
        this._schedule();
    }

    /**
     * Sends an event that must not be delayed, dropped or merged (a click or a
     * key). Sends the pending mousemove and mousescroll first.
     *
     * @param {IRemoteControlEvent} event - The event.
     * @returns {void}
     */
    sendNow(event: IRemoteControlEvent) {
        this._flushPending();
        this._send(event);
    }

    /**
     * Drops the pending events and cancels the timer. The next mousemove or
     * mousescroll is sent at once.
     *
     * @returns {void}
     */
    reset() {
        this._clearTimeout();
        this._pendingMove = undefined;
        this._pendingScroll = undefined;
        this._lastSent = -Infinity;
    }

    /**
     * Cancels the timer, if there is one.
     *
     * @returns {void}
     */
    private _clearTimeout() {
        if (this._timeout !== undefined) {
            clearTimeout(this._timeout);
            this._timeout = undefined;
        }
    }

    /**
     * Sends the pending mousemove and then the pending mousescroll, if there
     * are any.
     *
     * @returns {void}
     */
    private _flushPending() {
        this._clearTimeout();

        const move = this._pendingMove;
        const scroll = this._pendingScroll;

        if (!move && !scroll) {
            return;
        }

        this._pendingMove = undefined;
        this._pendingScroll = undefined;
        this._lastSent = this._now();

        if (move) {
            this._send({
                type: EVENTS.mousemove,
                x: move.x,
                y: move.y
            });
        }

        if (scroll) {
            this._send({
                type: EVENTS.mousescroll,
                x: scroll.x,
                y: scroll.y
            });
        }
    }

    /**
     * Sends the pending events now, or starts a timer to try again when the
     * interval is over or, if the throttle is blocked, after one interval.
     *
     * @returns {void}
     */
    private _schedule() {
        if (this._timeout !== undefined || (!this._pendingMove && !this._pendingScroll)) {
            return;
        }

        // The wait is never longer than one interval, also when the clock
        // goes back.
        const wait = Math.min(this._lastSent + this._minInterval - this._now(), this._minInterval);

        if (wait <= 0 && !this._isBlocked()) {
            this._flushPending();

            return;
        }

        this._startTimer(wait > 0 ? wait : this._minInterval);
    }

    /**
     * Starts a timer. When it fires, the interval is over, so it does not
     * compute the wait again (the clock can have gone back). It sends the
     * pending events, or starts a new timer of one interval if the throttle is
     * blocked.
     *
     * @param {number} delay - The delay in milliseconds.
     * @returns {void}
     */
    private _startTimer(delay: number) {
        // A timer can round a fractional delay down. Round it up, so that the
        // timer does not fire before the interval is over.
        this._timeout = setTimeout(() => {
            this._timeout = undefined;
            if (this._isBlocked()) {
                this._startTimer(this._minInterval);
            } else {
                this._flushPending();
            }
        }, Math.ceil(delay));
    }
}
