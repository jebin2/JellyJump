// @ts-check
/**
 * Pure canvas-size and codec planning for slideshows.
 *
 * Phone and camera photos routinely exceed what H.264 WebCodecs encoders
 * accept (e.g. a 12 MP 4032x3024 photo has ~12.2M pixels, above Level 5.2
 * OpenH264's ~8.9M-pixel ceiling), so passing raw image dimensions straight to
 * an `'avc'` CanvasSource fails even for a single image. Linux builds without
 * an H.264 encoder also need a VP9/AV1 fallback in the same MP4 container.
 *
 * Pure: no DOM, no MediaBunny (tested by scripts/slideshow-test.mjs).
 */

/** Codecs supported by Mp4OutputFormat, in playback-compatibility order. */
export const SLIDESHOW_VIDEO_CODECS = Object.freeze(['avc', 'vp9', 'av1']);

/**
 * Fallback ceilings (max pixel area and longest edge) stepped through when the
 * native image dimensions exceed what the encoder supports.
 */
const SIZE_CEILINGS = Object.freeze([
    { maxArea: 3840 * 2160, maxEdge: 3840 }, // 4K UHD (H.264 Level 5.1/5.2)
    { maxArea: 2560 * 1440, maxEdge: 2560 }, // QHD
    { maxArea: 1920 * 1080, maxEdge: 1920 }, // 1080p (H.264 Level 4.0/4.1)
    { maxArea: 1280 * 720, maxEdge: 1280 },  // 720p
    { maxArea: 854 * 480, maxEdge: 854 },    // 480p
]);

/**
 * Round a dimension up to an even integer >= 2 (YUV 4:2:0 requirement).
 * @param {number} value
 * @returns {number}
 */
export function toEvenUp(value) {
    const rounded = Math.ceil(value);
    return Math.max(2, rounded % 2 === 0 ? rounded : rounded + 1);
}

/**
 * Round a dimension down to an even integer >= 2 so scaled candidates never
 * overshoot a ceiling's area or edge budget.
 * @param {number} value
 * @returns {number}
 */
function toEvenDown(value) {
    return Math.max(2, Math.floor(value / 2) * 2);
}

/**
 * Compute raw canvas size from a list of decoded image dimensions.
 * @param {Array<{width: number, height: number}>} images
 * @returns {{width: number, height: number}}
 */
export function rawCanvasSize(images) {
    let maxW = 0;
    let maxH = 0;
    for (const img of images) {
        maxW = Math.max(maxW, img.width || 0);
        maxH = Math.max(maxH, img.height || 0);
    }
    if (maxW <= 0 || maxH <= 0) {
        throw new Error('Images have zero dimensions');
    }
    return { width: toEvenUp(maxW), height: toEvenUp(maxH) };
}

/**
 * Ordered list of aspect-ratio-preserving even canvas sizes to probe, starting
 * at the native size and stepping down through encoder-safe ceilings.
 * @param {number} rawWidth
 * @param {number} rawHeight
 * @returns {Array<{width: number, height: number}>}
 */
export function candidateCanvasSizes(rawWidth, rawHeight) {
    const baseW = toEvenUp(rawWidth);
    const baseH = toEvenUp(rawHeight);
    /** @type {Array<{width: number, height: number}>} */
    const sizes = [{ width: baseW, height: baseH }];

    for (const { maxArea, maxEdge } of SIZE_CEILINGS) {
        const edgeScale = maxEdge / Math.max(baseW, baseH);
        const areaScale = Math.sqrt(maxArea / (baseW * baseH));
        const scale = Math.min(1, edgeScale, areaScale);
        if (scale >= 1) continue;

        const width = toEvenDown(baseW * scale);
        const height = toEvenDown(baseH * scale);
        const prev = sizes[sizes.length - 1];
        if (width < prev.width || height < prev.height) {
            sizes.push({ width, height });
        }
    }
    return sizes;
}

/**
 * Pick the best encodable `{ codec, width, height }` for a slideshow.
 *
 * Prefers H.264 (`avc`) scaled to an encodable resolution over VP9/AV1 at a
 * non-standard size so exported MP4s play everywhere; falls back to VP9/AV1
 * when H.264 cannot be encoded in this environment at all.
 *
 * @param {Object} options
 * @param {number} options.width - Native canvas width
 * @param {number} options.height - Native canvas height
 * @param {(codec: string, width: number, height: number) => Promise<boolean>} options.canEncode
 * @param {ReadonlyArray<string>} [options.codecs]
 * @returns {Promise<{codec: string, width: number, height: number}>}
 */
export async function selectSlideshowEncoding({
    width,
    height,
    canEncode,
    codecs = SLIDESHOW_VIDEO_CODECS,
}) {
    const candidates = candidateCanvasSizes(width, height);
    for (const codec of codecs) {
        for (const size of candidates) {
            if (await canEncode(codec, size.width, size.height)) {
                return { codec, width: size.width, height: size.height };
            }
        }
    }
    throw new Error('This browser cannot encode video for a slideshow.');
}
