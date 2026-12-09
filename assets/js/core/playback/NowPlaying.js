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
 * It listens to the player's events (play, pause, timeupdate, ...) and offers
 * small lifecycle hooks (`prime`, `claimAnchor`, `stopAnchor`, `sync`, `clear`)
 * for iOS's silent <audio> anchor. The playlist gives it the title and artwork
 * (`setMetadata`) and whether there is a previous or next item (`setNavigation`).
 * Without the API (a desktop browser that lacks it, Node) every method does nothing.
 */

import { Logger } from '../../shared/utils/Logger.js';
import { getPlayerPlaybackTime } from './PlaybackState.js';
import { SilentAudioAnchor, isIOSDevice } from './SilentAudioAnchor.js';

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
     * @param {{ mediaSession?: any, MediaMetadata?: any, now?: () => number, anchor?: any, useAnchor?: boolean }} [env]
     *   for tests: the API, clock and silent-audio anchor; the browser's by default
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
        /** Last MediaMetadata object, re-applied when the iOS anchor activates. @type {any} */
        this._metadataObj = null;
        /** Last playlist navigation flags, re-applied when the iOS anchor activates. */
        this._nav = { canPrevious: false, canNext: false };
        /** Pending deferred anchor re-claim timer (coalesces startup/audio races). @type {ReturnType<typeof setTimeout> | null} */
        this._claimTimer = null;
        /** Silent <audio> anchor used on iOS so WebKit wires full Media Session controls. @type {any} */
        this.anchor = env.anchor !== undefined
            ? env.anchor
            : (this.session && (env.useAnchor ?? isIOSDevice(nav))
                ? new SilentAudioAnchor({
                    onActive: () => this._reapplySession(),
                    onWrap: () => this._sync(),
                    onExternalPause: () => { if (this.player.isPlaying) this.player.pause(); },
                })
                : null);
        if (!this.session) return;

        this._registerCoreHandlers();
        this._setSkipHandlers(true);

        player.on('play', () => this._onPlay());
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
            const meta = new this.Metadata({
                title, artist, album,
                artwork: entry ? [entry] : [],
            });
            this.session.metadata = meta;
            this._metadataObj = meta;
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
        const nextNav = { canPrevious: Boolean(canPrevious), canNext: Boolean(canNext) };
        const changed = nextNav.canPrevious !== this._nav.canPrevious || nextNav.canNext !== this._nav.canNext;
        this._nav = nextNav;
        if (!this.session) return;
        const hasTracks = this._nav.canPrevious || this._nav.canNext;
        if (changed) Logger.log(`[NowPlaying] setNavigation prev=${this._nav.canPrevious} next=${this._nav.canNext}`);
        if (hasTracks) {
            this._setSkipHandlers(false);
            this._handle('previoustrack', this._nav.canPrevious ? () => {
                Logger.log('[NowPlaying] action=previoustrack');
                this._wakeAudio('Lock screen previous');
                this.player.onPrevious?.();
            } : null);
            this._handle('nexttrack', this._nav.canNext ? () => {
                Logger.log('[NowPlaying] action=nexttrack');
                this._wakeAudio('Lock screen next');
                this.player.onNext?.();
            } : null);
        } else {
            this._handle('previoustrack', null);
            this._handle('nexttrack', null);
            this._setSkipHandlers(true);
        }
    }

    /** True on platforms using the iOS silent <audio> anchor for Media Session. */
    get hasAnchor() { return !!this.anchor; }

    /**
     * Start the iOS silent <audio> anchor synchronously inside a user tap
     * before async media loading/decoding runs, so Safari grants gesture unlock.
     */
    prime() {
        if (!this.anchor || this.player.backend || this.player.isStreamMode) return;
        this.anchor.start();
    }

    /**
     * Re-claim iOS Now Playing focus for the silent <audio> anchor after
     * AudioContext opens, resumes, or schedules its first buffer, so
     * AudioContext does not shadow it. Passing `delayMs` coalesces rapid
     * triggers and waits until after Web Audio's +20 ms first buffer starts
     * outputting samples so <audio> reliably stays on top.
     * @param {{ delayMs?: number }} [options]
     */
    claimAnchor({ delayMs = 0 } = {}) {
        if (!this.anchor || this.player.backend || this.player.isStreamMode) return;
        this._clearClaimTimer();
        if (delayMs > 0) {
            this._claimTimer = setTimeout(() => {
                this._claimTimer = null;
                if (!this.player.isPlaying || this.player.backend || this.player.isStreamMode) return;
                this.anchor?.claim();
            }, delayMs);
            return;
        }
        this.anchor.claim();
    }

    /** Pause the iOS silent <audio> anchor when playback truly stops or pauses. */
    stopAnchor() {
        this._clearClaimTimer();
        this.anchor?.stop();
    }

    /** Force-report current playback state and position (after seeks, audio anchor, stalls). */
    sync() {
        this._sync();
    }

    /** Nothing is playing: the card goes. */
    clear() {
        this._clearClaimTimer();
        this.anchor?.stop();
        if (!this.session) return;
        this.reported = null;
        this._metadataObj = null;
        this._revokeArtwork();
        try { this.session.metadata = null; } catch { /* ignore */ }
        try { this.session.playbackState = 'none'; } catch { /* ignore */ }
        this._position(null);
    }

    /** The handlers off and the card gone, for good. */
    destroy() {
        this._clearClaimTimer();
        this.anchor?.destroy();
        this.anchor = null;
        if (!this.session) return;
        this.clear();
        for (const action of ['play', 'pause', 'stop', 'seekbackward', 'seekforward', 'seekto', 'previoustrack', 'nexttrack']) {
            this._handle(action, null);
        }
        this.session = null;
    }

    /** @private */
    _clearClaimTimer() {
        if (!this._claimTimer) return;
        clearTimeout(this._claimTimer);
        this._claimTimer = null;
    }

    /** @param {string} [sourceLabel] @private */
    _wakeAudio(sourceLabel = 'Lock screen action') {
        this.prime();
        const audio = this.player.audio;
        if (audio?.isOpen && audio.state !== 'running') {
            audio.resume?.().catch?.(() => { });
        }
        this.player.restoreAutoplayAudio?.(sourceLabel);
    }

    /** @private */
    _registerCoreHandlers() {
        const player = this.player;
        this._handle('play', () => {
            Logger.log(`[NowPlaying] action=play audioState=${player.audio?.state ?? 'none'}`);
            this._wakeAudio('Lock screen play');
            player.play();
        });
        this._handle('pause', () => {
            Logger.log('[NowPlaying] action=pause');
            player.pause();
        });
        this._handle('stop', () => {
            Logger.log('[NowPlaying] action=stop');
            player.pause();
        });
        this._handle('seekto', (d) => {
            Logger.log(`[NowPlaying] action=seekto seekTime=${d?.seekTime} fastSeek=${!!d?.fastSeek}`);
            if (typeof d?.seekTime !== 'number') return;
            this._wakeAudio('Lock screen seek');
            const duration = Number(player.duration) || 0;
            const target = Math.max(0, duration > 0 ? Math.min(d.seekTime, duration) : d.seekTime);
            // Update reported position synchronously so iOS does not snap the
            // scrubber back to the old position while decode catches up.
            player.currentTime = target;
            this._sync();
            player.requestSeek(target);
        });
    }

    /** @private */
    _onPlay() {
        if (this.player.backend || this.player.isStreamMode) this.anchor?.stop();
        else this.anchor?.start();
        this._sync();
    }

    /**
     * Re-apply metadata, handlers and position once the iOS silent <audio>
     * element starts, so WebKit's Now Playing info reflects JellyJump instead
     * of the silent loop.
     * @private
     */
    _reapplySession() {
        if (!this.session) return;
        if (this._metadataObj) {
            try { this.session.metadata = this._metadataObj; } catch { /* ignore */ }
        }
        this._registerCoreHandlers();
        this.setNavigation(this._nav.canPrevious, this._nav.canNext);
        this._sync();
    }

    /** Report the play state and the position as they are now. */
    _sync() {
        const p = this.player;
        if (!this.session) return;
        if (p.backend || p.isStreamMode) this.anchor?.stop();
        const playing = !!p.isPlaying;
        try { this.session.playbackState = playing ? 'playing' : 'paused'; } catch { /* ignore */ }

        const duration = Number(p.duration);
        if (p.isLive || !Number.isFinite(duration) || duration <= 0) {
            // During a track switch resetUI() briefly sets duration=0 while
            // loading the next item; don't clear position state mid-load or
            // iOS treats the transition as a live / unseekable stream.
            if (!p.isLive && p.isLoading) return;
            if (playing && !p.isLive) Logger.warn(`[NowPlaying] position cleared while playing: duration=${p.duration}`);
            this.reported = null;
            this._position(null);
            return;
        }
        const position = Math.min(Math.max(Number(p.currentTime) || 0, 0), duration);
        // Backwards plays at a negative rate, which the API refuses; the bar
        // then stands still and is corrected on the next drift.
        const rate = p.reverse?.active ? 0 : (Number(p.playbackRate) || 1);
        const stateChanged = !this.reported || this.reported.playing !== playing;
        this._position({ duration, position, playbackRate: rate > 0 ? rate : 1 });
        if (stateChanged) {
            Logger.log(`[NowPlaying] sync state=${playing ? 'playing' : 'paused'} pos=${position.toFixed(1)}/${duration.toFixed(1)}s`);
        }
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
        this._wakeAudio('Lock screen skip');
        const p = this.player;
        const duration = Number(p.duration) || 0;
        const now = p.seekQueue?.pending
            ?? (p.isPlaying && p.playback ? getPlayerPlaybackTime(p) : (Number(p.currentTime) || 0));
        let to = now + delta;
        to = Math.max(0, duration > 0 ? Math.min(to, duration) : to);
        p.requestSeek(to);
    }

    /** @param {object | null} state null clears it */
    _position(state) {
        if (typeof this.session?.setPositionState !== 'function') return;
        try {
            if (state) this.session.setPositionState(state);
            else this.session.setPositionState();
        } catch (err) {
            Logger.warn('[NowPlaying] setPositionState failed:', err?.message || err);
        }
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
