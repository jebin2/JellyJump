// @ts-check
/**
 * What the system's media controls show: the lock screen, Control Center,
 * a headset's buttons, the notification shade (Media Session API).
 *
 * A browser fills those in by itself only for a playing <video> or <audio>
 * element. MediaBunny decodes the sound and plays it through Web Audio, so
 * there is no such element: iOS shows the site's domain as the title, no
 * artwork, `--:--` for the times and greyed-out skip buttons. This tells the
 * system what is playing, where it is, and what its buttons do.
 *
 * It listens to the player's events (play, pause, timeupdate, ...), so the
 * transport does not have to know about it. The playlist gives it the title
 * and artwork (`setMetadata`) and whether there is a previous or next item
 * (`setNavigation`). Without the API (a desktop browser that lacks it, Node)
 * every method does nothing.
 */

/** Seconds a skip button moves when the system does not say. */
const DEFAULT_SKIP = 10;
/**
 * How far the position may drift from what was last reported before it is
 * reported again. The system advances the bar by itself from position, rate
 * and the time it was told, so a playing position needs no steady stream of
 * updates; a seek, a stall or a loop moves it by more than this.
 */
const DRIFT = 0.5;

export class NowPlaying {
    /**
     * @param {any} player the CorePlayer (on, play, pause, seek, ...)
     * @param {{ mediaSession?: any, MediaMetadata?: any, now?: () => number }} [env]
     *   for tests: the API and the clock; the browser's by default
     */
    constructor(player, env = {}) {
        this.player = player;
        const nav = /** @type {any} */ (globalThis.navigator);
        this.session = env.mediaSession ?? nav?.mediaSession ?? null;
        this.Metadata = env.MediaMetadata ?? /** @type {any} */ (globalThis).MediaMetadata ?? null;
        this.now = env.now ?? (() => performance.now() / 1000);
        /** What was last reported: position, rate, and when. @type {{position: number, rate: number, at: number, playing: boolean} | null} */
        this.reported = null;
        /** Object URL minted from a data: thumbnail, revoked when replaced or cleared. @type {string | null} */
        this._artworkBlobUrl = null;
        if (!this.session) return;

        this._handle('play', () => player.play());
        this._handle('pause', () => player.pause());
        this._handle('stop', () => player.pause());
        this._setSkipHandlers(true);
        this._handle('seekto', (d) => {
            if (typeof d?.seekTime !== 'number') return;
            // A dragged scrubber sends a burst of fastSeeks: coalesce them.
            if (d.fastSeek) player.requestSeek(d.seekTime);
            else player.seek(d.seekTime);
        });

        player.on('play', () => this._sync());
        player.on('pause', () => this._sync());
        player.on('ended', () => this._sync());
        player.on('durationchange', () => this._sync());
        player.on('ratechange', () => this._sync());
        player.on('streamstatechange', () => this._sync());
        player.on('timeupdate', () => { if (this._drifted()) this._sync(); });
    }

    /**
     * The item playing. `artwork` is an image URL (a data: URL is converted to
     * a revocable blob: URL for better iOS SpringBoard compatibility); with
     * none, `fallbackArtwork` is shown, so the card is never a grey square.
     * @param {{ title?: string, artist?: string, album?: string, artwork?: string | null, fallbackArtwork?: string | null }} info
     */
    setMetadata({ title = '', artist = '', album = '', artwork = null, fallbackArtwork = null }) {
        if (!this.session || !this.Metadata) return;
        const rawSrc = artwork || fallbackArtwork;
        const type = rawSrc ? imageType(rawSrc) : '';
        const isFallback = !artwork && !!fallbackArtwork;
        const nextBlobUrl = rawSrc && rawSrc.startsWith('data:') ? dataUrlToBlobUrl(rawSrc, type) : null;
        const src = nextBlobUrl || rawSrc;
        const entry = src ? (isFallback ? { src, sizes: '512x512', type } : { src, type }) : null;
        try {
            this.session.metadata = new this.Metadata({
                title, artist, album,
                artwork: entry ? [entry] : [],
            });
            this._revokeArtwork();
            this._artworkBlobUrl = nextBlobUrl;
        } catch {
            if (nextBlobUrl) revokeObjectUrl(nextBlobUrl);
            /* a refused image or field: keep what was there */
        }
    }

    /**
     * Whether Previous and Next go anywhere. iOS only has two side button slots
     * on the lock screen and lets seekbackward/seekforward override track skips
     * if both are registered, so ±10 s skip handlers are cleared whenever the
     * playlist has a previous or next item and restored for single-item playback.
     * @param {boolean} canPrevious @param {boolean} canNext
     */
    setNavigation(canPrevious, canNext) {
        if (!this.session) return;
        const hasTracks = Boolean(canPrevious || canNext);
        if (hasTracks) {
            this._setSkipHandlers(false);
            this._handle('previoustrack', canPrevious ? () => this.player.onPrevious?.() : null);
            this._handle('nexttrack', canNext ? () => this.player.onNext?.() : null);
        } else {
            this._handle('previoustrack', null);
            this._handle('nexttrack', null);
            this._setSkipHandlers(true);
        }
    }

    /** Force-report current playback state and position (after seeks, audio anchor, stalls). */
    sync() {
        this._sync();
    }

    /** Nothing is playing: the card goes. */
    clear() {
        if (!this.session) return;
        this.reported = null;
        this._revokeArtwork();
        try { this.session.metadata = null; } catch { /* ignore */ }
        try { this.session.playbackState = 'none'; } catch { /* ignore */ }
        this._position(null);
    }

    /** The handlers off and the card gone, for good. */
    destroy() {
        if (!this.session) return;
        this.clear();
        for (const action of ['play', 'pause', 'stop', 'seekbackward', 'seekforward', 'seekto', 'previoustrack', 'nexttrack']) {
            this._handle(action, null);
        }
        this.session = null;
    }

    /** Report the play state and the position as they are now. */
    _sync() {
        const p = this.player;
        if (!this.session) return;
        const playing = !!p.isPlaying;
        try { this.session.playbackState = playing ? 'playing' : 'paused'; } catch { /* ignore */ }

        const duration = Number(p.duration);
        if (p.isLive || !Number.isFinite(duration) || duration <= 0) {
            // A live stream has no end to put on a bar.
            this.reported = null;
            this._position(null);
            return;
        }
        const position = Math.min(Math.max(Number(p.currentTime) || 0, 0), duration);
        // Backwards plays at a negative rate, which the API refuses; the bar
        // then stands still and is corrected on the next drift.
        const rate = p.reverse?.active ? 0 : (Number(p.playbackRate) || 1);
        this._position({ duration, position, playbackRate: rate > 0 ? rate : 1 });
        this.reported = { position, rate: playing ? rate : 0, at: this.now(), playing };
    }

    /** The position moved further from what the system expects than DRIFT. */
    _drifted() {
        const r = this.reported;
        if (!r) {
            const duration = Number(this.player.duration);
            return !this.player.isLive && Number.isFinite(duration) && duration > 0;
        }
        const current = Number(this.player.currentTime) || 0;
        // While paused, timeupdate only fires on explicit seeks/frame steps, so
        // report even small moves instead of waiting for DRIFT.
        if (!r.playing) return Math.abs(current - r.position) > 0.01;
        const expected = r.position + (this.now() - r.at) * r.rate;
        return Math.abs(current - expected) > DRIFT;
    }

    /** Revoke any blob URL created for the previous item's thumbnail. */
    _revokeArtwork() {
        if (!this._artworkBlobUrl) return;
        revokeObjectUrl(this._artworkBlobUrl);
        this._artworkBlobUrl = null;
    }

    /** @param {boolean} enabled */
    _setSkipHandlers(enabled) {
        this._handle('seekbackward', enabled ? (d) => this._seekBy(-(d?.seekOffset || DEFAULT_SKIP)) : null);
        this._handle('seekforward', enabled ? (d) => this._seekBy(d?.seekOffset || DEFAULT_SKIP) : null);
    }

    /** @param {number} delta seconds */
    _seekBy(delta) {
        const p = this.player;
        const duration = Number(p.duration) || 0;
        let to = (Number(p.currentTime) || 0) + delta;
        to = Math.max(0, duration > 0 ? Math.min(to, duration) : to);
        p.requestSeek(to);
    }

    /** @param {object | null} state null clears it */
    _position(state) {
        if (typeof this.session?.setPositionState !== 'function') return;
        try {
            if (state) this.session.setPositionState(state);
            else this.session.setPositionState();
        } catch { /* out of range or unsupported: the bar shows no times */ }
    }

    /** @param {string} action @param {((details: any) => void) | null} handler */
    _handle(action, handler) {
        // An action this browser does not know throws; the rest still work.
        try { this.session.setActionHandler(action, handler); } catch { /* ignore */ }
    }
}

/** @param {string} src */
function imageType(src) {
    const data = /^data:([^;,]+)/.exec(src);
    if (data) return data[1];
    if (/\.png(\?|#|$)/i.test(src)) return 'image/png';
    if (/\.webp(\?|#|$)/i.test(src)) return 'image/webp';
    return 'image/jpeg';
}

/**
 * Convert a base64 data: URL into a blob: URL so iOS SpringBoard can fetch it
 * reliably; returns null if conversion is unavailable or the payload is invalid.
 * @param {string} dataUrl @param {string} type
 */
function dataUrlToBlobUrl(dataUrl, type) {
    if (typeof URL?.createObjectURL !== 'function' || typeof Blob === 'undefined' || typeof atob !== 'function') {
        return null;
    }
    const marker = ';base64,';
    const split = dataUrl.indexOf(marker);
    if (split === -1) return null;
    try {
        const raw = atob(dataUrl.slice(split + marker.length));
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        return URL.createObjectURL(new Blob([bytes], { type }));
    } catch {
        return null;
    }
}

/** @param {string} url */
function revokeObjectUrl(url) {
    try { URL.revokeObjectURL(url); } catch { /* ignore */ }
}
