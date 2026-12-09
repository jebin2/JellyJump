// @ts-check
/**
 * Silent HTML <audio> anchor for iOS Safari's lock-screen Media Session.
 *
 * WebKit binds navigator.mediaSession's seek timeline (supportsSeeking /
 * setPositionState) and remote track commands (previoustrack / nexttrack) to
 * an active HTMLMediaElement. Pure Web Audio (AudioContext alone, even with
 * navigator.audioSession.type = 'playback') returns supportsSeeking() = false
 * in WebKit and drops lock-screen Previous/Next and seek updates.
 *
 * Playing a looping 30 s clip of digital silence (8-bit PCM 0x80 at 8 kHz,
 * ~240 KB, zero click) gives WebKit a real HTMLMediaElement only on iOS/iPadOS
 * while MediaBunny is playing, and never activates on desktop browsers or for
 * YouTube/webcam streams that already have their own media element.
 */

/** Duration (seconds) of the generated silent WAV loop; long enough to rarely wrap. */
const SILENT_SECONDS = 30;
/** Sample rate (Hz) for the silent WAV; 8 kHz is the lowest rate CoreAudio accepts cleanly. */
const SAMPLE_RATE = 8000;

/**
 * True on iOS / iPadOS (including iPad desktop-mode Safari), where WebKit
 * requires an active HTMLMediaElement for full Media Session controls.
 * @param {any} [nav]
 */
export function isIOSDevice(nav = globalThis.navigator) {
    if (!nav) return false;
    const ua = String(nav.userAgent || '');
    if (/iPhone|iPad|iPod/i.test(ua)) return true;
    return nav.platform === 'MacIntel' && Number(nav.maxTouchPoints) > 1;
}

/**
 * Build a valid PCM WAV blob URL containing `seconds` of digital silence
 * (0x80 for unsigned 8-bit mono PCM so start/loop boundaries never click).
 * @param {number} [seconds]
 * @returns {string | null}
 */
export function createSilentWavUrl(seconds = SILENT_SECONDS) {
    if (typeof URL?.createObjectURL !== 'function' || typeof Blob === 'undefined') return null;
    const numSamples = Math.max(1, Math.floor(SAMPLE_RATE * seconds));
    const buffer = new ArrayBuffer(44 + numSamples);
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);

    writeAscii(view, 0, 'RIFF');
    view.setUint32(4, 36 + numSamples, true);
    writeAscii(view, 8, 'WAVE');
    writeAscii(view, 12, 'fmt ');
    view.setUint32(16, 16, true);           // PCM chunk size
    view.setUint16(20, 1, true);            // PCM format
    view.setUint16(22, 1, true);            // mono
    view.setUint32(24, SAMPLE_RATE, true);
    view.setUint32(28, SAMPLE_RATE, true);  // byte rate (8-bit mono)
    view.setUint16(32, 1, true);            // block align
    view.setUint16(34, 8, true);            // bits per sample
    writeAscii(view, 36, 'data');
    view.setUint32(40, numSamples, true);
    bytes.fill(0x80, 44);                   // unsigned 8-bit silence

    return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
}

/** @param {DataView} view @param {number} offset @param {string} text */
function writeAscii(view, offset, text) {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

export class SilentAudioAnchor {
    /**
     * @param {{
     *   onActive?: () => void,
     *   onExternalPause?: () => void,
     *   createAudio?: () => any,
     *   createUrl?: () => string | null,
     *   revokeUrl?: (url: string) => void,
     * }} [options]
     */
    constructor(options = {}) {
        this._onActive = options.onActive ?? null;
        this._onExternalPause = options.onExternalPause ?? null;
        this._createAudio = options.createAudio ?? (() => (typeof document !== 'undefined' ? document.createElement('audio') : null));
        this._createUrl = options.createUrl ?? (() => createSilentWavUrl());
        this._revokeUrl = options.revokeUrl ?? ((u) => { try { URL.revokeObjectURL(u); } catch { /* ignore */ } });
        /** @type {any} */
        this._audio = null;
        /** @type {string | null} */
        this._url = null;
        this._isActive = false;
        this._suppressPause = false;
        this._onPlayingBound = () => this._onActive?.();
        this._onSeekedBound = () => this._onActive?.();
        this._onPauseBound = () => {
            if (this._suppressPause || !this._isActive) return;
            this._isActive = false;
            this._onExternalPause?.();
        };
    }

    /** True while the anchor wants the silent element playing. */
    get isActive() { return this._isActive; }

    /** Start (or keep) the silent element playing. Safe to call inside a user tap. */
    start() {
        const audio = this._ensureAudio();
        if (!audio) return;
        this._isActive = true;
        if (!audio.paused) return;
        try {
            const p = audio.play();
            if (p && typeof p.then === 'function') {
                p.then(() => { if (this._isActive) this._onActive?.(); })
                    .catch(() => { this._isActive = false; /* blocked outside user gesture; retried on next play */ });
            }
        } catch { /* ignore */ }
    }

    /** Pause the silent element without tearing it down so later plays reuse the gesture unlock. */
    stop() {
        this._isActive = false;
        if (!this._audio || this._audio.paused) return;
        this._suppressPause = true;
        try { this._audio.pause(); } catch { /* ignore */ }
        this._suppressPause = false;
    }

    /** Permanently release the audio element and its blob URL. */
    destroy() {
        this.stop();
        if (this._audio) {
            this._audio.removeEventListener?.('playing', this._onPlayingBound);
            this._audio.removeEventListener?.('seeked', this._onSeekedBound);
            this._audio.removeEventListener?.('pause', this._onPauseBound);
            try { this._audio.src = ''; } catch { /* ignore */ }
            this._audio = null;
        }
        if (this._url) {
            this._revokeUrl(this._url);
            this._url = null;
        }
    }

    /** @private */
    _ensureAudio() {
        if (this._audio) return this._audio;
        const audio = this._createAudio();
        const url = this._createUrl();
        if (!audio || !url) return null;
        audio.src = url;
        audio.loop = true;
        audio.preload = 'auto';
        // Never set audio.muted = true: iOS ignores muted elements for Now Playing.
        audio.setAttribute?.('playsinline', '');
        audio.setAttribute?.('webkit-playsinline', '');
        audio.addEventListener?.('playing', this._onPlayingBound);
        audio.addEventListener?.('seeked', this._onSeekedBound);
        audio.addEventListener?.('pause', this._onPauseBound);
        this._audio = audio;
        this._url = url;
        return audio;
    }
}
