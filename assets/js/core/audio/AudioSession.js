// @ts-check
/**
 * The player's Web Audio graph and clock (ARCHITECTURE_PLAN.md, J1).
 *
 *   source → [equalizer] → mix → gain (volume, mute) → speakers
 *
 * The AudioContext and its nodes live here and nowhere else: the rest of the
 * player reads the clock (`now`), wakes and holds it (`resume`, `suspend`),
 * connects what it plays to `input`, and takes the sound for a recording or a
 * broadcast with `tap`. The context's time is the playback clock, so a
 * suspended context is a paused clock.
 *
 * One session per player, for its whole life; the context inside is made on
 * the first play and closed when a load gives up on sound (`close`), then made
 * again by the next `open`.
 */
import { Logger } from '../../shared/utils/Logger.js';

/** @typedef {{ connect(context: AudioContext, source: AudioNode): void }} AudioGraphListener */

/**
 * Tell iOS this page plays media (Safari 16.4+, also an installed web app).
 * Web Audio is otherwise an "ambient" sound there, which the ring/silent
 * switch mutes: the player decodes and plays everything through Web Audio,
 * so with the switch on silent a phone played every file without a sound,
 * while YouTube, which uses the system's player, was heard. Elsewhere there
 * is no `navigator.audioSession` and nothing changes.
 */
function declarePlaybackAudio() {
    const session = /** @type {any} */ (navigator).audioSession;
    if (!session) return;
    try {
        if (session.type !== 'playback') session.type = 'playback';
    } catch (error) {
        Logger.warn('[Audio] could not set the audio session to playback:', error);
    }
}

export class AudioSession {
    /** @type {AudioContext | null} */
    #context = null;
    /** Volume and mute; its output is the speakers. @type {GainNode | null} */
    #gain = null;
    /**
     * Everything the player plays meets here, after the equalizer and before
     * volume and mute. It exists so a recording can take the sound as played
     * without taking the viewer's volume with it.
     * @type {GainNode | null}
     */
    #mix = null;
    /** True while suspend() was requested by JellyJump itself (not the OS). */
    #suspending = false;
    /** True while resume() was requested by JellyJump itself (not the OS). */
    #resuming = false;

    /** @param {import('./AudioEqualizer.js').AudioEqualizer | null} [equalizer] */
    constructor(equalizer = null) {
        this.equalizer = equalizer;
        /**
         * Called when the browser/OS suspends or interrupts the AudioContext
         * externally (e.g. iOS lock-screen Pause or phone call).
         * @type {((state: string) => void) | null}
         */
        this.onExternalSuspend = null;
        /**
         * Called when the browser/OS resumes the AudioContext externally
         * (e.g. iOS lock-screen Play routed directly to AudioContext).
         * @type {(() => void) | null}
         */
        this.onExternalResume = null;
        /**
         * Called whenever the AudioContext enters 'running' (used on iOS so
         * the silent <audio> anchor re-claims Now Playing focus right after).
         * @type {(() => void) | null}
         */
        this.onRunning = null;
    }

    /**
     * A session over a context made elsewhere, without the graph: for tests
     * that drive the clock by hand.
     * @param {any} context
     */
    static over(context) {
        const session = new AudioSession();
        session.#context = context;
        return session;
    }

    /** A context exists (made by `open`, not yet closed). */
    get isOpen() { return !!this.#context; }

    /** The graph reaches the speakers (a session from `over` has none). */
    get hasOutput() { return !!this.#gain; }

    /** The audio clock, in seconds; 0 with no context. */
    get now() { return this.#context?.currentTime ?? 0; }

    /** @returns {AudioContextState | null} null with no context */
    get state() { return this.#context?.state ?? null; }

    /** Seconds between scheduling a sound and hearing it; 0 if unknown. */
    get outputLatency() { return this.#context?.outputLatency || 0; }

    /** The volume node's value, for the log. */
    get gainValue() { return this.#gain?.gain?.value; }

    /**
     * Make the context and the graph. Not guarded against a second call while
     * the first waits for the sample rate; callers check `isOpen` first.
     * @param {number | undefined} sampleRate the track's, so nothing resamples
     * @param {number} gain the starting volume (0 when muted)
     */
    open(sampleRate, gain) {
        declarePlaybackAudio();
        const AudioContextClass = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;   // older Safari
        const context = sampleRate ? new AudioContextClass({ sampleRate }) : new AudioContextClass();
        this.#context = context;
        const sessionType = /** @type {any} */ (navigator).audioSession?.type ?? 'none (not iOS Safari)';
        Logger.log(`[Audio] context opened: ${context.sampleRate} Hz, state ${context.state}, audio session ${sessionType}`);
        context.addEventListener('statechange', () => {
            Logger.log(`[Audio] context state: ${context.state}`);
            if (this.#context !== context) return;
            if (!this.#suspending && (context.state === 'suspended' || context.state === 'interrupted')) {
                this.onExternalSuspend?.(context.state);
            } else if (context.state === 'running') {
                if (!this.#resuming) this.onExternalResume?.();
                this.onRunning?.();
            }
        });

        this.#gain = context.createGain();
        this.#mix = context.createGain();
        this.#mix.connect(this.#gain);

        if (this.equalizer) {
            this.equalizer.init(context);
            // Sources connect to the equalizer's input as they are scheduled.
            this.equalizer.getOutputNode().connect(this.#mix);
        }

        this.#gain.connect(context.destination);
        this.#gain.gain.value = gain;
    }

    /** @param {number} value volume, 0 for muted */
    setGain(value) {
        if (!this.#gain) return;
        this.#gain.gain.value = value;
    }

    /** Wake the clock. Resolves at once with no context. */
    async resume() {
        if (!this.#context) return;
        this.#resuming = true;
        try {
            await this.#context.resume();
        } finally {
            this.#resuming = false;
        }
    }

    /** Hold the clock, if it is running. */
    async suspend() {
        if (this.#context?.state !== 'running') return;
        this.#suspending = true;
        try {
            await this.#context.suspend();
        } finally {
            this.#suspending = false;
        }
    }

    /** Close the context; the next `open` makes a new one. */
    async close() {
        if (!this.#context) return;
        await this.#context.close();
        this.#context = null;
        this.#gain = null;
        this.#mix = null;
    }

    /**
     * Where a source connects to be heard: the equalizer when it is on,
     * otherwise straight to the mix.
     * @returns {AudioNode}
     */
    get input() {
        if (this.equalizer?.isInitialized) return this.equalizer.getInputNode();
        return /** @type {GainNode} */ (this.#mix);
    }

    /** A buffer source on this context. Only while open. */
    createBufferSource() {
        return /** @type {AudioContext} */ (this.#context).createBufferSource();
    }

    /**
     * Hand the graph to something that listens to what comes out of the
     * speakers (the visualizer). False while there is no graph.
     * @param {AudioGraphListener} listener
     */
    connectListener(listener) {
        if (!this.#context || !this.#gain) return false;
        listener.connect(this.#context, this.#gain);
        return true;
    }

    /**
     * The sound as a MediaStreamTrack, for recording or broadcasting it.
     *
     * `beforeVolume` takes it ahead of the volume control, so the viewer muting
     * or turning down the player does not silence a recording. Without it the
     * tap follows what comes out of the speakers. Either way the player's own
     * connection to the speakers is untouched.
     *
     * @param {{ beforeVolume?: boolean }} [options]
     * @returns {{ track: MediaStreamTrack, release: () => void } | null} null
     *   while there is no graph
     */
    tap({ beforeVolume = false } = {}) {
        const context = this.#context;
        const node = beforeVolume ? this.#mix : this.#gain;
        if (!context || !node) return null;

        const destination = context.createMediaStreamDestination();
        node.connect(destination);
        const [track] = destination.stream.getAudioTracks();

        let released = false;
        const release = () => {
            if (released) return;
            released = true;
            try { node.disconnect(destination); } catch { /* the graph is already gone */ }
            destination.stream.getTracks().forEach(t => t.stop());
        };

        if (!track) {
            release();
            return null;
        }
        return { track, release };
    }
}
