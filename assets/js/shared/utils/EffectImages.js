// @ts-check
/**
 * EffectImages - lazy same-origin loader and cache for Magic Studio WebP art
 * (sprinkle sprites, designer stickers and frame corner overlays).
 *
 * All assets live under `public/assets/effects/` (same origin), so drawing
 * them onto the player canvas never taints screenshots, webcam recordings or
 * exports. Like EmojiImages, lookups are synchronous and never block a frame:
 * the first call starts loading, and `onEffectImage` notifies listeners once
 * the image is decoded. Exports can await `loadEffectImage` directly so frame
 * 0 never misses an asset.
 */

/** @type {Map<string, {img: HTMLImageElement, ready: boolean, failed: boolean, promise: Promise<HTMLImageElement|null>}>} */
const cache = new Map();

/** @type {Set<() => void>} */
const listeners = new Set();
let notifyQueued = false;

/**
 * Start loading (or retrieve) an image entry.
 * @param {string} url
 */
function ensureEntry(url) {
    const hit = cache.get(url);
    if (hit) return hit;

    const img = new Image();
    img.decoding = 'async';

    /** @type {(v: HTMLImageElement|null) => void} */
    let resolvePromise;
    const promise = new Promise((resolve) => { resolvePromise = resolve; });
    const entry = { img, ready: false, failed: false, promise };

    img.onload = () => {
        entry.ready = true;
        resolvePromise(img);
        notify();
    };
    img.onerror = () => {
        entry.failed = true;
        resolvePromise(null);
    };
    img.src = url;
    cache.set(url, entry);
    return entry;
}

/**
 * Return the decoded image if ready, or kick off an async load and return null.
 * @param {string|null|undefined} url
 * @returns {HTMLImageElement|null}
 */
export function effectImage(url) {
    if (!url || typeof Image === 'undefined') return null;
    const entry = ensureEntry(url);
    return entry.ready ? entry.img : null;
}

/**
 * Load and wait for an effect image, resolving to the image or null on failure.
 * Used by placed stickers and export baking so no frame renders before decode.
 * @param {string|null|undefined} url
 * @returns {Promise<HTMLImageElement|null>}
 */
export function loadEffectImage(url) {
    if (!url || typeof Image === 'undefined') return Promise.resolve(null);
    const entry = ensureEntry(url);
    if (entry.ready) return Promise.resolve(entry.img);
    if (entry.failed) return Promise.resolve(null);
    return entry.promise;
}

/**
 * Subscribe to batched notifications whenever any effect image finishes loading.
 * @param {() => void} fn
 * @returns {() => void} unsubscribe
 */
export function onEffectImage(fn) {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
}

function notify() {
    if (notifyQueued) return;
    notifyQueued = true;
    const run = () => {
        notifyQueued = false;
        for (const fn of [...listeners]) {
            try { fn(); } catch { /* one listener's error must not stop the rest */ }
        }
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else setTimeout(run, 16);
}
