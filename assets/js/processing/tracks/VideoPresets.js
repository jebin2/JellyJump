/**
 * What a video track can be saved as from the Video & Audio Tracks tool: a
 * whole, playable file (the video plus one audio track) made as small as it can
 * be without visibly losing quality, in the format every device plays.
 *
 * Pure: no MediaBunny, no DOM (tested by scripts/video-presets-test.mjs).
 *
 * The format is H.264 + AAC in an .mp4. HEVC, VP9 and AV1 compress better, but
 * TVs, cars, older phones and plenty of browsers refuse at least one of them;
 * H.264 plays everywhere. AV1 would also take three times longer to encode.
 *
 * The numbers were measured, not guessed: a 1080p24 web release encoded by this
 * app (WebCodecs, software H.264) scored, against the source,
 *   2 Mbps 37.3 dB PSNR / 0.955 SSIM   visibly soft
 *   3.5    40.4 dB      / 0.973        good
 *   5      42.1 dB      / 0.980        close to the source
 * at about 4x realtime. Best sits at 4 Mbps for 1080p24, around 41 dB.
 */

import { planAudioExtraction } from './AudioPresets.js';

/** @typedef {'best' | 'small' | 'high' | 'raw'} VideoPresetId */

/**
 * @typedef {Object} VideoPreset
 * @property {VideoPresetId} id
 * @property {string} label
 * @property {string} hint
 * @property {number|null} maxLines - the shorter side at most (1080 = 1080p); null for Raw
 * @property {number|null} bitrate1080 - H.264 bits per second for 1080p at 24 fps; other sizes and rates scale from it; null for Raw
 * @property {number|null} audioBitrate - AAC, bits per second; null for Raw (no audio)
 */

/** @type {ReadonlyArray<VideoPreset>} */
export const VIDEO_PRESETS = Object.freeze([
    { id: 'best', label: '★ Best', hint: 'H.264 + AAC · plays everywhere', maxLines: 1080, bitrate1080: 4_000_000, audioBitrate: 192_000 },
    { id: 'small', label: 'Small', hint: 'H.264 720p + AAC · smallest file', maxLines: 720, bitrate1080: 3_500_000, audioBitrate: 128_000 },
    { id: 'high', label: 'High', hint: 'H.264 + AAC · near the source', maxLines: 1080, bitrate1080: 6_000_000, audioBitrate: 256_000 },
    { id: 'raw', label: 'Raw', hint: 'Original video, untouched, no audio', maxLines: null, bitrate1080: null, audioBitrate: null },
]);

/** @type {VideoPresetId} */
export const DEFAULT_VIDEO_PRESET = 'best';

/** @param {string} id @returns {VideoPreset} */
export function videoPreset(id) {
    return VIDEO_PRESETS.find(p => p.id === id) ?? /** @type {VideoPreset} */ (VIDEO_PRESETS[0]);
}

/** Least bitrate ever asked for: watchable at small sizes. */
const MIN_BITRATE = 300_000;

/**
 * A video re-encoded already under this much over its target is copied
 * instead: re-encoding it would lose quality to save next to nothing.
 */
const COPY_MARGIN = 1.25;

/**
 * How many more bits this app's H.264 needs than the source for the same
 * picture. Used to cap a re-encode, so it never asks for more than it can use.
 * Even from H.264 it is over 1: releases are made with x264, a better encoder
 * than the browser's (measured: x264 at 1.25 Mbps 33.2 dB, this 31.3 dB).
 */
const H264_COST = { avc: 1.3, hevc: 2, vp9: 1.8, av1: 2.4 };

/**
 * @typedef {Object} VideoSource
 * @property {string|null} [codec] - 'avc', 'hevc', 'vp9', 'av1', …
 * @property {string|null} [codecString] - e.g. avc1.640028, hev1.2.4.L120.90
 * @property {number} width - as displayed
 * @property {number} height
 * @property {number|null} [fps]
 * @property {number|null} [bitrate] - the video's own, bits per second; 0 or null when unknown
 * @property {boolean} [decodable] - whether it can be decoded here; false forces a copy
 */

/**
 * Whether this H.264 is 8-bit 4:2:0 (Baseline, Main, Extended, High): what
 * every device decodes. High 10, 4:2:2 and 4:4:4 are not, and are not decoded
 * here either.
 * @param {VideoSource} src
 */
function isPlainH264(src) {
    if (src.codec !== 'avc') return false;
    const m = /^avc[13]\.([0-9a-f]{2})/i.exec(src.codecString ?? '');
    if (!m) return true;
    return ['42', '4d', '58', '64'].includes(m[1].toLowerCase());
}

/**
 * Whether this app can decode the video in order to re-encode it.
 *
 * 10-bit HEVC (Main 10, the usual x265 web release) and 10-bit H.264 are
 * reported as decodable and then fail on the first frame, so they are ruled
 * out by their profile instead of believed.
 * @param {VideoSource} src
 */
export function canReencode(src) {
    if (src.decodable === false) return false;
    const cs = (src.codecString ?? '').toLowerCase();
    if (src.codec === 'hevc' && /^(hev1|hvc1)\.2\./.test(cs)) return false;
    if (src.codec === 'avc' && !isPlainH264(src)) return false;
    return true;
}

/**
 * The size a preset scales to: the shorter side at most `maxLines`, never up,
 * both sides even (H.264 requires it).
 * @param {number} width @param {number} height @param {number} maxLines
 */
export function scaledSize(width, height, maxLines) {
    const scale = Math.min(1, maxLines / Math.min(width, height));
    const even = (/** @type {number} */ n) => Math.max(2, 2 * Math.round(n / 2));
    return scale === 1 ? { width, height, scaled: false } : { width: even(width * scale), height: even(height * scale), scaled: true };
}

/**
 * The H.264 bitrate a preset gives a size and frame rate, from its 1080p24
 * figure. Neither scales in proportion: a smaller picture needs more bits per
 * pixel (each one carries more of the detail), and more frames need fewer per
 * frame (consecutive frames are more alike) — hence the 0.75 powers. At
 * plain proportion, a 720x304 DVD rip would get 420 kbps and visibly suffer.
 * @param {number} bitrate1080 @param {number} width @param {number} height @param {number|null|undefined} fps
 */
export function targetBitrate(bitrate1080, width, height, fps) {
    const rate = fps && fps > 0 ? fps : 24;
    const pixels = (width * height) / (1920 * 1080);
    return Math.max(MIN_BITRATE, Math.round(bitrate1080 * pixels ** 0.75 * (rate / 24) ** 0.75));
}

/**
 * @typedef {Object} VideoPlan
 * @property {'raw' | 'copy' | 'encode'} mode - raw: the video track alone, as is;
 *   copy: the video as is, with the audio made small; encode: H.264 at `bitrate`
 * @property {number} width
 * @property {number} height
 * @property {number|null} bitrate - the video's, when encoded
 * @property {number|null} audioBitrate - null: no audio (Raw)
 * @property {string} note - why, when it is not the obvious thing
 */

/**
 * What a preset does to a given video.
 * @param {string} presetId
 * @param {VideoSource} src
 * @returns {VideoPlan}
 */
export function planVideo(presetId, src) {
    const preset = videoPreset(presetId);
    const { width, height } = src;
    if (preset.maxLines === null || preset.bitrate1080 === null) {
        return { mode: 'raw', width, height, bitrate: null, audioBitrate: null, note: '' };
    }
    const audioBitrate = preset.audioBitrate;

    if (!canReencode(src)) {
        return {
            mode: 'copy', width, height, bitrate: null, audioBitrate,
            note: `${(src.codec ?? 'This video').toUpperCase()} video kept as is — it can't be re-encoded here; the audio is made small`,
        };
    }

    const size = scaledSize(width, height, preset.maxLines);
    let bitrate = targetBitrate(preset.bitrate1080, size.width, size.height, src.fps);
    const known = src.bitrate && src.bitrate > 0 ? src.bitrate : 0;

    // Already H.264 at this size and about this lean: copying is lossless and as small.
    if (isPlainH264(src) && !size.scaled && (!known || known <= bitrate * COPY_MARGIN)) {
        return {
            mode: 'copy', width, height, bitrate: null, audioBitrate,
            note: 'H.264 video already efficient — kept as is, nothing lost; the audio is made small',
        };
    }

    // Never ask for more than the source could use.
    if (known) {
        const cost = H264_COST[/** @type {keyof typeof H264_COST} */ (src.codec ?? '')] ?? 2;
        // Scaled down as targetBitrate scales: by pixels to the 0.75.
        const pixelShare = ((size.width * size.height) / (width * height)) ** 0.75;
        bitrate = Math.max(MIN_BITRATE, Math.min(bitrate, Math.round(known * cost * pixelShare)));
    }
    return { mode: 'encode', width: size.width, height: size.height, bitrate, audioBitrate, note: '' };
}

/**
 * The video's own bitrate from the file size: everything that is not audio.
 * A guess at each audio track's bitrate from its channels when none is given.
 * @param {number|null|undefined} fileBytes
 * @param {number|null|undefined} durationSeconds
 * @param {Array<{ channels?: number|null, bitrate?: number|null }>} audioTracks
 * @returns {number} bits per second, 0 when it cannot be told
 */
export function estimateVideoBitrate(fileBytes, durationSeconds, audioTracks) {
    if (!fileBytes || !durationSeconds || !(durationSeconds > 0)) return 0;
    const audio = audioTracks.reduce((sum, t) => sum + (t.bitrate && t.bitrate > 0 ? t.bitrate : ((t.channels ?? 2) > 2 ? 640_000 : 160_000)), 0);
    const total = (fileBytes * 8) / durationSeconds;
    // Containers, subtitles and fonts are a few percent at most.
    return Math.max(0, Math.round(total * 0.98 - audio));
}

/**
 * Roughly how big the file comes out.
 * @param {VideoPlan} plan
 * @param {number} sourceVideoBitrate - for a copy, the video's own bitrate
 * @param {number|null|undefined} durationSeconds
 * @param {{ codec?: string|null, codecString?: string|null, channels?: number|null } | null} audioTrack - the one that goes in
 * @returns {number|null} bytes
 */
export function estimateVideoBytes(plan, sourceVideoBitrate, durationSeconds, audioTrack) {
    if (!durationSeconds || !(durationSeconds > 0) || plan.mode === 'raw') return null;
    const video = plan.mode === 'encode' ? plan.bitrate ?? 0 : sourceVideoBitrate;
    if (!video) return null;
    let audio = 0;
    if (audioTrack && plan.audioBitrate) {
        // Audio that is AAC stereo already is copied: guess it at 160k.
        audio = planAudioExtraction('best', audioTrack).bitrate === null ? 160_000 : plan.audioBitrate;
    }
    return Math.round((video + audio) / 8 * durationSeconds * 1.01);
}
