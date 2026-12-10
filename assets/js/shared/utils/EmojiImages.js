// @ts-check
/**
 * EmojiImages - an emoji as a picture from one image set, so it looks the
 * same on every phone and stays sharp when a sticker is half the frame wide.
 *
 * Sets. The pickers show one at a time, so an emoji is never offered twice,
 * and each pick keeps the set it came from (emojiKey), so sets can be mixed:
 *   noto3d  - Google's Noto 3D (default). Every emoji the picker has.
 *   noto2d  - Google's Noto, the classic flat Android look. No flags: those
 *             come from noto3d.
 *   fluent  - Microsoft's Fluent 3D. No flags or families: those come from
 *             noto3d.
 *   system  - the device's own emoji font, as before.
 *
 * Images come from jsDelivr at a pinned commit (services.js), with CORS, so a
 * canvas drawn with them can still be recorded, exported and screenshotted.
 * Each one is fetched the first time it is drawn; until then, and if it never
 * arrives, callers draw the font glyph. Nothing waits.
 */
import { SERVICES } from '../config/services.js';

/** @typedef {'noto3d'|'noto2d'|'fluent'|'system'} EmojiStyle */

/** @type {Readonly<Record<EmojiStyle, {label: string, title: string}>>} */
export const EMOJI_STYLES = Object.freeze({
    noto3d: { label: '3D', title: '3D (Google)' },
    noto2d: { label: 'Classic', title: 'Classic flat (Google)' },
    fluent: { label: 'Fluent', title: '3D (Microsoft)' },
    system: { label: 'Device', title: "This phone's own" },
});
export const DEFAULT_EMOJI_STYLE = 'noto3d';

/** Cache ceiling: a scene uses a few dozen; the picker's grid is <img> tags, not this. */
const MAX_IMAGES = 160;

/** @type {EmojiStyle} */
let style = DEFAULT_EMOJI_STYLE;
/** @type {Record<string, string>|null} */
let fluentMap = null;
/** @type {Promise<Record<string, string>|null>|null} */
let fluentLoading = null;

/** @type {Map<string, {img: HTMLImageElement, ready: boolean, failed: boolean}>} */
const images = new Map();
/** @type {Set<() => void>} */
const listeners = new Set();
let notifyQueued = false;

/** @param {string} s */
const stripVS = s => [...s].filter(c => c !== '️').join('');

/** Noto's file name for an emoji: its code points, without U+FE0F. @param {string} char */
function notoName(char) {
    return `emoji_u${[...stripVS(char)].map(c => /** @type {number} */ (c.codePointAt(0)).toString(16).padStart(4, '0')).join('_')}.png`;
}

/** Anything that is an emoji at all, so a painter's name ("crown") is never looked up. */
const EMOJI_LIKE = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u;

/** Regional-indicator pairs and the tag-sequence flags. @param {string} char */
const isFlag = char => /[\u{1F1E6}-\u{1F1FF}]|\u{1F3F4}\u{E0067}/u.test(char);

/** Noto has 32/72/128/512; 128 stands in up to 160 (a hair soft, a quarter the bytes of 512). @param {number} px */
const notoSize = px => (px <= 72 ? 72 : px <= 160 ? 128 : 512);

const KEYED = /^(noto3d|noto2d|fluent|system):(.+)$/su;

/**
 * A picked emoji, with the set it was picked from: "fluent:👑". Each pick
 * keeps its own set, so a Google heart and a Microsoft crown can share a
 * scene. A bare emoji (packs, face props, older saved scenes) is Noto 3D.
 * @param {string} char
 * @param {string} look
 */
export function emojiKey(char, look) {
    const plain = splitEmoji(char).char;
    return look in EMOJI_STYLES ? `${look}:${plain}` : plain;
}

/**
 * The emoji and its set, from a key or a bare emoji.
 * @param {string} key
 * @returns {{char: string, look: EmojiStyle}}
 */
export function splitEmoji(key) {
    const m = KEYED.exec(key || '');
    return m ? { char: m[2], look: /** @type {EmojiStyle} */ (m[1]) } : { char: key || '', look: DEFAULT_EMOJI_STYLE };
}

/**
 * The image address for an emoji, or null for the font. Fluent's map is
 * loaded on demand; until it is, Fluent answers with Noto 3D.
 * @param {string} key - an emoji key (emojiKey) or a bare emoji
 * @param {number} px - how big it will be drawn, in device pixels
 * @param {EmojiStyle} [override] - show it in this set instead of its own
 * @returns {string|null}
 */
export function emojiImageUrl(key, px, override) {
    const parsed = splitEmoji(key);
    const char = parsed.char;
    let look = override || parsed.look;
    if (!char || look === 'system' || !EMOJI_LIKE.test(char)) return null;
    if (look === 'fluent') {
        const at = fluentMap?.[stripVS(char)];
        if (at) {
            if (at.startsWith('/')) return `${SERVICES.fluentEmoji}assets${encodePath(at)}`;
            const [folder, tone] = at.split('|');
            const base = folder.toLowerCase().replace(/ /g, '_');
            const file = tone ? `Default/3D/${base}_3d_default.png` : `3D/${base}_3d.png`;
            return `${SERVICES.fluentEmoji}assets${encodePath(`/${folder}/${file}`)}`;
        }
        if (!fluentMap) loadFluentMap();
        look = 'noto3d';
    }
    const set = look === 'noto2d' && !isFlag(char) ? '2D' : '3D';
    return `${SERVICES.notoEmoji}${set}/png/${notoSize(px)}/${notoName(char)}`;
}

/** @param {string} p */
const encodePath = p => p.split('/').map(encodeURIComponent).join('/');

/** @returns {Promise<Record<string, string>|null>} */
function loadFluentMap() {
    fluentLoading ??= import('./EmojiFluentMap.js').then((m) => {
        fluentMap = m.FLUENT;
        notify();
        return fluentMap;
    }).catch(() => {
        fluentLoading = null;   // try again next time
        return null;
    });
    return fluentLoading;
}

/** Whether a look can be shown as it should be now (Fluent needs its map). @param {EmojiStyle} [look] */
export function isEmojiStyleReady(look = style) { return look !== 'fluent' || !!fluentMap; }

/** Ready a look before showing a grid of it (Fluent needs its map). @param {EmojiStyle} [look] */
export async function prepareEmojiStyle(look = style) {
    if (look === 'fluent') await loadFluentMap();
}

/**
 * The emoji as a loaded picture, or null for now (and the font is drawn).
 * The first call starts the download; onEmojiImage hears when it lands.
 * @param {string} char
 * @param {number} px - how big it will be drawn, in device pixels
 * @returns {HTMLImageElement|null}
 */
export function emojiImage(char, px) {
    const url = emojiImageUrl(char, px);
    if (!url || typeof Image === 'undefined') return null;
    const hit = images.get(url);
    if (hit) {
        images.delete(url);
        images.set(url, hit);   // most recently used last
        return hit.ready ? hit.img : null;
    }
    const img = new Image();
    // Before src: a CORS image keeps the canvas readable (recording, export).
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    const entry = { img, ready: false, failed: false };
    img.onload = () => { entry.ready = true; notify(); };
    img.onerror = () => { entry.failed = true; };
    img.src = url;
    images.set(url, entry);
    while (images.size > MAX_IMAGES) {
        const oldest = /** @type {string} */ (images.keys().next().value);
        images.delete(oldest);
    }
    return null;
}

/** The set the pickers are showing (and new picks come from). @returns {EmojiStyle} */
export function getEmojiStyle() { return style; }

/** @param {string} look */
export function setEmojiStyle(look) {
    const next = /** @type {EmojiStyle} */ (look in EMOJI_STYLES ? look : DEFAULT_EMOJI_STYLE);
    if (next === style) return;
    style = next;
    if (style === 'fluent') loadFluentMap();
    notify();
}

/**
 * Hear when what an emoji looks like may have changed: a picture arrived, or
 * the look was switched. Calls are batched to one per frame.
 * @param {() => void} fn
 * @returns {() => void} unsubscribe
 */
export function onEmojiImage(fn) {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
}

function notify() {
    if (notifyQueued) return;
    notifyQueued = true;
    const run = () => {
        notifyQueued = false;
        for (const fn of [...listeners]) {
            try { fn(); } catch { /* one listener's mistake must not stop the rest */ }
        }
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else setTimeout(run, 16);
}
