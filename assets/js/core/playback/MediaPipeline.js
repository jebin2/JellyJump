// @ts-check
import { Logger } from '../../shared/utils/Logger.js';
import { MediaBunny } from '../../shared/media/MediaBunny.js';

/**
 * MediaPipeline - the demuxed source and the tracks and sinks read from it
 * (ARCHITECTURE_PLAN.md, J3). Held as `player.media`.
 *
 * They belong together: a sink is meaningless without the track it reads, and
 * a track is meaningless without the input it came from, so disposing one
 * without the others is always a mistake.
 *
 * The handles are read and written in core/playback only: the load pipeline
 * opens a source and fills them (SourceOpening.js, MediaLifecycle.js), the
 * render loop, the transport and reverse playback decode from them. Anything
 * else -- the live stream, the audio pump, screenshots, the audio track menu,
 * subtitle generation -- asks through the methods below, and the architecture
 * check counts reads of the handles elsewhere (`mediaHandleReads`).
 */
export class MediaPipeline {
    constructor() {
        this.input = null;
        this.videoTrack = null;
        this.videoSink = null;
        this.audioTrack = null;
        this.audioSink = null;
        /**
         * A remote file played through the buffer (RemotePlayback.js): its
         * downloader keeps fetching until this is disposed.
         * @type {import('../../shared/media/buffer/RemotePlayback.js').RemotePlaybackHandle|null}
         */
        this.remote = null;
    }

    /**
     * Release the sinks, the input and the remote file, in that order.
     *
     * The tracks are left alone on purpose: this mirrors exactly what the
     * load pipeline did before, where the two track fields were cleared
     * separately by the callers that wanted them cleared.
     */
    dispose() {
        for (const handle of [this.videoSink, this.audioSink, this.input]) {
            if (!handle?.dispose) continue;
            try {
                handle.dispose();
            } catch (e) {
                // Disposal is best-effort; a handle that will not close must
                // not stop the others being released.
                Logger.warn('[MediaPipeline] dispose failed:', e);
            }
        }
        this.videoSink = null;
        this.audioSink = null;
        this.input = null;
        // After the input: nothing reads the file any more. Its pieces stay.
        this.remote?.close();
        this.remote = null;
    }

    // ─── For code outside core/playback ──────────────────────────────────────

    /** A source is open. */
    get isLoaded() { return !!this.input; }
    /** It has a video track. */
    get hasVideo() { return !!this.videoTrack; }
    /** It has an audio track. */
    get hasAudio() { return !!this.audioTrack; }
    /** Video can be decoded from it. */
    get decodesVideo() { return !!this.videoSink; }
    /** Audio can be decoded from it. */
    get decodesAudio() { return !!this.audioSink; }

    /** The audio track's sample rate, or undefined with no audio track. */
    async sampleRate() {
        return this.audioTrack ? await this.audioTrack.getSampleRate() : undefined;
    }

    /** A live stream's edge, from its playlist without waiting for a refresh. */
    liveEdge() {
        return /** @type {any} */ (this.videoTrack).getDurationFromMetadata({ skipLiveWait: true });
    }

    /** How often a live stream's playlist is refreshed (seconds). */
    liveRefreshInterval() {
        return /** @type {any} */ (this.videoTrack).getLiveRefreshInterval();
    }

    /**
     * Start decoding the picture from `at` into `frames`.
     * @param {import('./VideoFrameQueue.js').VideoFrameQueue} frames
     * @param {number} at
     */
    openVideo(frames, at) {
        return frames.open(this.videoSink, at);
    }

    /**
     * Start decoding the sound from `at` into `buffers`.
     * @param {import('../audio/AudioBufferQueue.js').AudioBufferQueue} buffers
     * @param {number} at
     */
    openAudio(buffers, at) {
        return buffers.open(this.audioSink, at);
    }

    /**
     * The frame shown at `time` (at or before it), decoded on its own, apart
     * from playback: for a screenshot.
     * @param {number} time
     */
    frameAt(time) {
        return /** @type {any} */ (this.videoSink).getCanvas(time);
    }

    /** Every audio track in the source; none with no source. */
    async audioTracks() {
        return this.input ? await this.input.getAudioTracks() : [];
    }

    /**
     * Whether `track` can play with the picture on screen (in an HLS stream a
     * variant's audio belongs to that variant's picture). Any track can when
     * there is no picture.
     * @param {any} track
     */
    pairsWithPicture(track) {
        return this.videoTrack ? track.canBePairedWith(this.videoTrack) : true;
    }

    /** The id of the audio track being played, if any. */
    get audioTrackId() { return this.audioTrack?.id; }

    /**
     * Play the audio track with this id from now on (the caller restarts
     * playback). Null if the source has no such track.
     * @param {string | number} trackId
     */
    async useAudioTrack(trackId) {
        const track = (await this.audioTracks()).find(t => t.id === trackId);
        if (!track) return null;
        this.audioTrack = track;
        this.audioSink = new MediaBunny.AudioBufferSink(track);
        return track;
    }

    /**
     * The source and the audio track to read in full, for work apart from
     * playback (subtitle generation): the track being played, else the
     * first. Both null with no source.
     */
    async audioForProcessing() {
        const track = this.audioTrack || (await this.audioTracks())[0] || null;
        return { input: this.input, track };
    }
}
