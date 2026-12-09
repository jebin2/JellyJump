// @ts-check
/**
 * Where playback is, and which run of it is current (ARCHITECTURE_PLAN.md, J2).
 *
 * Position is not read from the media. It is the content time of an anchor
 * plus however far the audio clock has moved since (`position`). Between
 * plays, and with nothing anchored, it is `startPosition`: where the next
 * play starts, where a pause left off, where a seek landed.
 *
 * Decoding happens across awaits, so work carries the run it began in
 * (`run`, `newRun`) and drops its result once `isStale` says a seek, a load or
 * a jump to the live edge has started a newer one.
 *
 * The clock is the AudioSession's, handed in: this never touches an
 * AudioContext. The play, pause, seek and scrub steps that move this state
 * are in PlaybackTransport and PlaybackState; the live stream keeps its own
 * anchor (PlayerStream) and passes it to `position`.
 */
import { PlaybackAnchor } from './PlaybackAnchor.js';
import { PlaybackEpoch } from './PlaybackEpoch.js';

export class PlaybackSession {
    /** @param {import('../audio/AudioSession.js').AudioSession} audio the clock */
    constructor(audio) {
        this.audio = audio;
        /** @private */
        this._epoch = new PlaybackEpoch();
        /** The file's anchor: set when play() has its first audio buffer. */
        this.anchor = new PlaybackAnchor();
        /** Seconds: the position while nothing is anchored (paused, seeking, before play). */
        this.startPosition = 0;
        /**
         * performance.now() when a play began without an audio clock to anchor
         * to; position then runs from it. Undefined otherwise.
         * @type {number | undefined}
         */
        this.fallbackStartTime = undefined;
        /** A scrub on the seek bar paused a playing player; its end plays again. */
        this.scrubWasPlaying = false;
    }

    /** The current run, to capture before awaiting anything. */
    get run() { return this._epoch.current; }

    /**
     * Invalidate everything in flight.
     * @returns {number} the new run, for the work starting now to carry
     */
    newRun() { return this._epoch.bump(); }

    /**
     * @param {number} run what the caller captured before it started
     * @returns {boolean} true once that work is no longer the current run
     */
    isStale(run) { return this._epoch.isStale(run); }

    /**
     * Re-anchor the file's clock, keeping either half that is not given.
     * @param {number | undefined} wall audio-clock time
     * @param {number | undefined} content media time at that moment
     */
    reanchor(wall, content) {
        this.anchor.set(
            wall !== undefined ? wall : this.anchor.wall,
            content !== undefined ? content : this.anchor.content,
        );
    }

    /**
     * Where playback is.
     *
     * By the audio clock from `anchor` while the clock runs, or while it is
     * held waiting for data (`held`: the context is suspended then, so its
     * time, and with it the position, stand still). Without a usable clock, by
     * wall time from `fallbackStartTime` while playing, else `startPosition`.
     *
     * @param {PlaybackAnchor | null | undefined} anchor the file's, or a live stream's
     * @param {number} rate playback rate
     * @param {{ playing: boolean, held: boolean }} state
     */
    position(anchor, rate, { playing, held }) {
        if (playing && anchor?.isAnchored && this.audio.isOpen
            && (this.audio.state === 'running' || held)) {
            return anchor.positionAt(this.audio.now, rate);
        }

        if (playing && this.fallbackStartTime !== undefined) {
            const elapsedRealTime = (performance.now() - this.fallbackStartTime) / 1000;
            return elapsedRealTime * rate + this.startPosition;
        }

        return this.startPosition;
    }
}
