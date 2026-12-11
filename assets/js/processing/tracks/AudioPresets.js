/**
 * What an audio track can be saved as from the Video & Audio Tracks tool, and
 * the stereo mixdown the encoding presets use.
 *
 * Pure: no MediaBunny, no DOM, so the choices and the maths are testable in
 * Node (scripts/audio-presets-test.mjs).
 *
 * The encoding presets all make AAC-LC stereo in an .m4a: the one audio format
 * every phone, car, TV, browser and desktop player plays. Stereo rather than the
 * source's 5.1 or 7.1 for the same reason — plenty of players refuse
 * multichannel AAC, and headphones and car speakers are two channels anyway.
 */

/** @typedef {'best' | 'small' | 'high' | 'raw'} AudioPresetId */

/**
 * @typedef {Object} AudioPreset
 * @property {AudioPresetId} id
 * @property {string} label - on its button
 * @property {string} hint - what it is, under the buttons
 * @property {number|null} bitrate - bits per second; null for Raw, which is not re-encoded
 */

/** @type {ReadonlyArray<AudioPreset>} */
export const AUDIO_PRESETS = Object.freeze([
    { id: 'best', label: '★ Best', hint: 'AAC 192 kbps stereo · plays everywhere', bitrate: 192_000 },
    { id: 'small', label: 'Small', hint: 'AAC 128 kbps stereo · smallest file', bitrate: 128_000 },
    { id: 'high', label: 'High', hint: 'AAC 256 kbps stereo · extra headroom', bitrate: 256_000 },
    { id: 'raw', label: 'Raw', hint: 'Original audio, untouched', bitrate: null },
]);

/** @type {AudioPresetId} */
export const DEFAULT_AUDIO_PRESET = 'best';

/**
 * @param {string} id
 * @returns {AudioPreset}
 */
export function audioPreset(id) {
    return AUDIO_PRESETS.find(p => p.id === id) ?? /** @type {AudioPreset} */ (AUDIO_PRESETS.find(p => p.id === DEFAULT_AUDIO_PRESET));
}

/**
 * Whether a track is AAC already.
 * @param {{ codec?: string|null, codecString?: string|null }} track
 */
function isAac(track) {
    const codec = `${track.codec ?? ''} ${track.codecString ?? ''}`.toLowerCase();
    return codec.includes('aac') || codec.includes('mp4a');
}

/**
 * The container Raw writes for a codec: the source's own audio, copied as is.
 * @param {{ codec?: string|null }} track
 * @returns {'mp3' | 'm4a' | 'flac' | 'wav'}
 */
export function rawFormatFor(track) {
    const codec = (track.codec ?? '').toLowerCase();
    if (codec.includes('mp3')) return 'mp3';
    if (codec.includes('flac')) return 'flac';
    if (codec.includes('pcm') || codec === '') return 'wav';
    return 'm4a';
}

/**
 * @typedef {Object} AudioPlan
 * @property {'mp3' | 'm4a' | 'flac' | 'wav'} format - the file's extension and container
 * @property {number|null} bitrate - null: the source's audio is copied, not re-encoded
 * @property {string} note - why, when it is not the obvious thing
 */

/**
 * What a preset actually does to a given track.
 *
 * Best on a track that is AAC stereo (or mono) already copies it: re-encoding
 * AAC to AAC only loses quality, and the file it would make plays in the same
 * places. Small and High re-encode regardless — asking for a size is asking
 * for a re-encode.
 * @param {string} presetId
 * @param {{ codec?: string|null, codecString?: string|null, channels?: number|null }} track
 * @returns {AudioPlan}
 */
export function planAudioExtraction(presetId, track) {
    const preset = audioPreset(presetId);
    if (preset.bitrate === null) return { format: rawFormatFor(track), bitrate: null, note: '' };
    if (preset.id === 'best' && isAac(track) && (track.channels ?? 2) <= 2) {
        return { format: 'm4a', bitrate: null, note: 'Already AAC stereo — kept as is, nothing lost' };
    }
    return { format: 'm4a', bitrate: preset.bitrate, note: '' };
}

/**
 * Roughly how big the file comes out, for an encoded preset.
 * @param {number|null} bitrate - bits per second
 * @param {number|null|undefined} durationSeconds
 * @returns {number|null} bytes, or null when it cannot be told
 */
export function estimateAudioBytes(bitrate, durationSeconds) {
    if (!bitrate || !durationSeconds || !Number.isFinite(durationSeconds) || durationSeconds <= 0) return null;
    // ~2% for the MP4 boxes and the AAC framing.
    return Math.round(bitrate / 8 * durationSeconds * 1.02);
}

/**
 * @param {number|null} bytes
 * @returns {string}
 */
export function formatAudioSize(bytes) {
    if (bytes === null) return '';
    if (bytes >= 1024 ** 3) return `~${(bytes / 1024 ** 3).toFixed(1)} GB`;
    if (bytes >= 1024 ** 2) return `~${Math.round(bytes / 1024 ** 2)} MB`;
    return `~${Math.max(1, Math.round(bytes / 1024))} KB`;
}

// ---------------------------------------------------------------- mixdown ---

const MINUS_3DB = Math.SQRT1_2;

/**
 * The share of each input channel in the left and right outputs, by input
 * channel count, in the WAVE/WebCodecs order the decoders hand channels over
 * in: L R C LFE, then the surrounds as left/right pairs.
 *
 * Centre and surrounds go in at -3 dB (ITU-R BS.775). LFE is left out, as
 * every standard downmix does: it is a low-frequency extension the main
 * channels already carry, and adding it muddies dialogue.
 *
 * MediaBunny's own mixer does 5.1 the same way, but for 7.1 — every Atmos
 * TrueHD track — it keeps the first two channels only: no centre, so no
 * dialogue. Hence this, rather than asking the conversion for two channels.
 * @param {number} channels
 * @returns {{ left: number[], right: number[] }}
 */
export function stereoMatrix(channels) {
    const left = new Array(channels).fill(0);
    const right = new Array(channels).fill(0);
    if (channels === 1) {
        left[0] = 1; right[0] = 1;
        return { left, right };
    }
    left[0] = 1; right[1] = 1;
    // 4 channels is quad (L R Ls Rs), with no centre; 3 and 5 are L R C (+ Ls Rs).
    let next = 2;
    if (channels === 3 || channels >= 5) {
        left[2] = MINUS_3DB; right[2] = MINUS_3DB;
        next = 3;
    }
    if (channels >= 6) next = 4; // skip the LFE
    for (let ch = next; ch < channels; ch++) {
        // Surround pairs alternate left, right.
        if ((ch - next) % 2 === 0) left[ch] = MINUS_3DB;
        else right[ch] = MINUS_3DB;
    }
    return { left, right };
}

/**
 * How much the mix is turned down before the limiter, by channel count.
 *
 * Full normalisation (1 / the largest row sum: -7.7 dB for 5.1) guarantees no
 * clipping but leaves dialogue noticeably quieter than any stereo track. Movie
 * channels rarely peak together, so a -3 dB trim plus the soft limiter below
 * keeps the level of a normal stereo track without hard clipping.
 * @param {number} channels
 */
export function mixGain(channels) {
    return channels > 2 ? MINUS_3DB : 1;
}

/** Above this level the limiter starts to round peaks off (-1 dBFS). */
const KNEE = 0.89;

/**
 * Soft limiter: unchanged up to the knee, then eased so it never goes past
 * full scale. Smooth at the knee (same value and slope), so no click where it
 * starts to act.
 * @param {number} x
 */
export function softLimit(x) {
    const a = Math.abs(x);
    if (a <= KNEE) return x;
    const room = 1 - KNEE;
    const y = KNEE + room * Math.tanh((a - KNEE) / room);
    return x < 0 ? -y : y;
}

/**
 * Mix planar channels down to stereo.
 * @param {Float32Array[]} planes - one per input channel, all `frames` long
 * @param {number} frames
 * @returns {[Float32Array, Float32Array]}
 */
export function mixToStereo(planes, frames) {
    const n = planes.length;
    const { left, right } = stereoMatrix(n);
    const gain = mixGain(n);
    const outL = new Float32Array(frames);
    const outR = new Float32Array(frames);
    const used = [];
    for (let ch = 0; ch < n; ch++) if (left[ch] || right[ch]) used.push(ch);
    for (let i = 0; i < frames; i++) {
        let l = 0, r = 0;
        for (const ch of used) {
            const v = planes[ch][i];
            l += left[ch] * v;
            r += right[ch] * v;
        }
        outL[i] = softLimit(l * gain);
        outR[i] = softLimit(r * gain);
    }
    return [outL, outR];
}
