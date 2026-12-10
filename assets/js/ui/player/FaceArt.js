// @ts-check
/**
 * FaceArt - studio-grade transparent WebP AR props anchored to 478-point
 * facial landmarks (hairline #10, temples #234/#454, nasal bridge #6,
 * cheekbones #118/#347, nose #1, mouth #13/#14) with 3D yaw foreshortening.
 *
 * Every asset is a same-origin lazy-loaded WebP under `public/assets/effects/`
 * (EffectImages), so drawing never taints the canvas and adds zero bytes to
 * first-paint JS.
 */
import { effectImage, loadEffectImage } from '../../shared/utils/EffectImages.js';

const FACE_BASE = 'assets/effects/face/';
const SPRINKLE_BASE = 'assets/effects/sprinkles/';
const STICKER_BASE = 'assets/effects/stickers/';
const TAU = Math.PI * 2;

/** Every studio WebP art piece used by Face props, by key. @type {Record<string, string>} */
export const FACE_ART_URLS = {
    'tiara-gold': `${FACE_BASE}tiara-gold.webp`,
    'halo-angel': `${FACE_BASE}halo-angel.webp`,
    'crown-roses': `${FACE_BASE}crown-roses.webp`,
    'ears-cat-lace': `${FACE_BASE}ears-cat-lace.webp`,
    'ears-bunny': `${FACE_BASE}ears-bunny.webp`,
    'horns-ruby': `${FACE_BASE}horns-ruby.webp`,
    'crown-laurel': `${FACE_BASE}crown-laurel.webp`,
    'headphones-chrome': `${FACE_BASE}headphones-chrome.webp`,
    'tiara-butterfly': `${FACE_BASE}tiara-butterfly.webp`,

    'shades-black': `${FACE_BASE}shades-black.webp`,
    'visor-chrome': `${FACE_BASE}visor-chrome.webp`,
    'shades-rose': `${FACE_BASE}shades-rose.webp`,
    'visor-neon': `${FACE_BASE}visor-neon.webp`,
    'aviators-gold': `${FACE_BASE}aviators-gold.webp`,
    'shades-cateye': `${FACE_BASE}shades-cateye.webp`,

    'gems-euphoria': `${FACE_BASE}gems-euphoria.webp`,
    'blush-gold': `${FACE_BASE}blush-gold.webp`,
    'cheeks-butterfly': `${FACE_BASE}cheeks-butterfly.webp`,

    // Shared studio WebPs from Sprinkles & Stickers (zero duplicate downloads)
    'heart-chrome': `${SPRINKLE_BASE}heart-chrome.webp`,
    'star-chrome': `${SPRINKLE_BASE}star-chrome.webp`,
    'heart-glass': `${SPRINKLE_BASE}heart-glass.webp`,
    'sparkle-gold': `${SPRINKLE_BASE}sparkle-gold.webp`,
    'butterfly': `${SPRINKLE_BASE}butterfly.webp`,
    'foil-gold': `${SPRINKLE_BASE}foil-gold.webp`,
    'velvet-kiss': `${STICKER_BASE}velvet-kiss.webp`,
};

/**
 * Return the decoded image for a Face AR art key, or null while loading.
 * @param {string} key
 * @returns {HTMLImageElement|null}
 */
export function sprite(key) {
    return effectImage(FACE_ART_URLS[key]);
}

/**
 * Preview thumbnail URL for the Face panel buttons.
 * @param {string} key
 * @returns {string}
 */
export function propPreviewUrl(key) {
    return FACE_ART_URLS[key] || '';
}

/**
 * Ensure all WebP assets referenced by the active props are decoded before
 * baking an export or screenshot.
 * @param {string[]} propKeys
 * @returns {Promise<any>|null}
 */
export function preloadFaceProps(propKeys) {
    const urls = new Set();
    for (const k of propKeys) {
        const prop = FACE_PROPS[k];
        if (!prop) continue;
        for (const assetKey of prop.assets) {
            const url = FACE_ART_URLS[assetKey];
            if (url && !effectImage(url)) urls.add(url);
        }
    }
    return urls.size ? Promise.all([...urls].map(loadEffectImage)) : null;
}

/**
 * What a prop's draw is handed. `put` draws a WebP sprite centred at (x, y) in
 * the face's frame, `w` units wide (preserving natural aspect when `h` is omitted).
 * @typedef {Object} PropKit
 * @property {(key: string, x: number, y: number, w: number, opts?: {rot?: number, alpha?: number, flip?: boolean, h?: number, sx?: number, blend?: GlobalCompositeOperation}) => void} put
 * @property {number} t - seconds, for animated props
 * @property {{x: number, y: number}} nose
 * @property {{x: number, y: number}} mouth
 * @property {{x: number, y: number}} [bridge]
 * @property {{x: number, y: number}} [forehead]
 * @property {{x: number, y: number}} [templeMid]
 * @property {number} [templeSpan]
 * @property {{x: number, y: number}} [cheekMid]
 * @property {number} [cheekSpan]
 * @property {number} [headHeight]
 * @property {number} [yawScale]
 * @property {number} seed - differs per face so two crowns do not bob in step
 */

/**
 * @typedef {Object} FaceProp
 * @property {'head'|'eyes'|'face'} slot
 * @property {string} label
 * @property {string} icon - key of FACE_ART_URLS
 * @property {string[]} assets - keys of FACE_ART_URLS used when drawing
 * @property {(kit: PropKit) => void} draw
 */

/** Resolve anatomical anchors with sensible fallbacks for synthetic test kits. @param {PropKit} kit */
function anchors(kit) {
    const forehead = kit.forehead || { x: 0, y: -125 };
    const templeMid = kit.templeMid || { x: 0, y: 12 };
    const templeSpan = kit.templeSpan || 225;
    const bridge = kit.bridge || { x: 0, y: 2 };
    const cheekMid = kit.cheekMid || { x: 0, y: 46 };
    const cheekSpan = kit.cheekSpan || 152;
    const headHeight = kit.headHeight || 290;
    const yawScale = kit.yawScale || 1;
    const headX = (forehead.x + templeMid.x) / 2;
    const eyeY = bridge.y * 0.5 + 3;
    return { forehead, templeMid, templeSpan, bridge, cheekMid, cheekSpan, headHeight, yawScale, headX, eyeY };
}

/** @type {Record<string, FaceProp>} */
export const FACE_PROPS = {
    // --- Headpieces (anchored to hairline #10 & temple span #234-#454) ---
    crown: {
        slot: 'head', label: 'Royal tiara', icon: 'tiara-gold', assets: ['tiara-gold'],
        draw: (kit) => {
            const { forehead, templeSpan, yawScale, headX } = anchors(kit);
            const w = templeSpan * 0.98 * yawScale;
            kit.put('tiara-gold', headX, forehead.y - w * 0.24, w);
        },
    },
    halo: {
        slot: 'head', label: 'Angel halo', icon: 'halo-angel', assets: ['halo-angel'],
        draw: (kit) => {
            const { forehead, templeSpan, headHeight, headX } = anchors(kit);
            const bob = Math.sin(kit.t * 1.8 + kit.seed) * 6;
            kit.put('halo-angel', headX, forehead.y - headHeight * 0.32 + bob, templeSpan * 1.04, { blend: 'screen' });
        },
    },
    flowers: {
        slot: 'head', label: 'Rose crown', icon: 'crown-roses', assets: ['crown-roses'],
        draw: (kit) => {
            const { forehead, templeSpan, yawScale, headX } = anchors(kit);
            kit.put('crown-roses', headX, forehead.y + 8, templeSpan * 1.18 * yawScale);
        },
    },
    cat: {
        slot: 'head', label: 'Lace cat', icon: 'ears-cat-lace', assets: ['ears-cat-lace'],
        draw: (kit) => {
            const { forehead, templeSpan, yawScale, headX } = anchors(kit);
            kit.put('ears-cat-lace', headX, forehead.y - 10, templeSpan * 1.14 * yawScale);
        },
    },
    bunny: {
        slot: 'head', label: 'Velvet bunny', icon: 'ears-bunny', assets: ['ears-bunny'],
        draw: (kit) => {
            const { forehead, templeSpan, yawScale, headX } = anchors(kit);
            const w = templeSpan * 0.96 * yawScale;
            kit.put('ears-bunny', headX, forehead.y - w * 0.36, w, { rot: Math.sin(kit.t * 2 + kit.seed) * 0.03 });
        },
    },
    horns: {
        slot: 'head', label: 'Ruby horns', icon: 'horns-ruby', assets: ['horns-ruby'],
        draw: (kit) => {
            const { forehead, templeSpan, yawScale, headX } = anchors(kit);
            kit.put('horns-ruby', headX, forehead.y - 34, templeSpan * 1.06 * yawScale);
        },
    },
    laurel: {
        slot: 'head', label: 'Gold laurel', icon: 'crown-laurel', assets: ['crown-laurel'],
        draw: (kit) => {
            const { forehead, templeSpan, yawScale, headX } = anchors(kit);
            kit.put('crown-laurel', headX, forehead.y + 18, templeSpan * 1.18 * yawScale);
        },
    },
    headphones: {
        slot: 'head', label: 'Chrome audio', icon: 'headphones-chrome', assets: ['headphones-chrome'],
        draw: (kit) => {
            const { forehead, templeMid, templeSpan, headX } = anchors(kit);
            kit.put('headphones-chrome', headX, (forehead.y + templeMid.y) / 2 - 14, templeSpan * 1.24);
        },
    },
    butterflyCrown: {
        slot: 'head', label: 'Fairy tiara', icon: 'tiara-butterfly', assets: ['tiara-butterfly'],
        draw: (kit) => {
            const { forehead, templeSpan, yawScale, headX } = anchors(kit);
            const w = templeSpan * 1.0 * yawScale;
            kit.put('tiara-butterfly', headX, forehead.y - w * 0.22, w);
        },
    },
    hearts: {
        slot: 'head', label: 'Chrome orbit', icon: 'heart-chrome', assets: ['heart-chrome'],
        draw: (kit) => {
            const { forehead, templeSpan, headX } = anchors(kit);
            orbit(kit.put, kit.t + kit.seed, 'heart-chrome', 6, 58, headX, forehead.y - 32, templeSpan * 0.68);
        },
    },
    stars: {
        slot: 'head', label: 'Star orbit', icon: 'star-chrome', assets: ['star-chrome'],
        draw: (kit) => {
            const { forehead, templeSpan, headX } = anchors(kit);
            orbit(kit.put, kit.t * 1.35 + kit.seed, 'star-chrome', 5, 54, headX, forehead.y - 32, templeSpan * 0.68);
        },
    },
    butterflies: {
        slot: 'head', label: 'Morpho halo', icon: 'butterfly', assets: ['butterfly'],
        draw: (kit) => {
            const { forehead, templeSpan, headX } = anchors(kit);
            const rx = templeSpan * 0.72;
            const cy = forehead.y - 36;
            for (let i = 0; i < 5; i++) {
                const a = kit.t * 1.1 + kit.seed + (i / 5) * TAU;
                const depth = (Math.sin(a) + 1) / 2;
                const flap = 0.45 + 0.55 * Math.abs(Math.sin(kit.t * 9 + i * 1.7 + kit.seed));
                kit.put('butterfly', headX + Math.cos(a) * rx, cy + Math.sin(a) * 36, 58 * (0.65 + 0.45 * depth), {
                    alpha: 0.55 + 0.45 * depth, sx: flap, rot: Math.cos(a) * 0.25,
                });
            }
        },
    },

    // --- Eyewear (locked to nasal bridge #6 & temple width #234-#454) ---
    shades: {
        slot: 'eyes', label: 'Black shades', icon: 'shades-black', assets: ['shades-black'],
        draw: (kit) => {
            const { bridge, templeSpan, yawScale, eyeY } = anchors(kit);
            kit.put('shades-black', bridge.x, eyeY, templeSpan * 1.04 * yawScale);
        },
    },
    cyberVisor: {
        slot: 'eyes', label: 'Chrome visor', icon: 'visor-chrome', assets: ['visor-chrome'],
        draw: (kit) => {
            const { bridge, templeSpan, yawScale, eyeY } = anchors(kit);
            kit.put('visor-chrome', bridge.x, eyeY + 2, templeSpan * 1.08 * yawScale);
        },
    },
    roseShades: {
        slot: 'eyes', label: 'Rose hearts', icon: 'shades-rose', assets: ['shades-rose'],
        draw: (kit) => {
            const { bridge, templeSpan, yawScale, eyeY } = anchors(kit);
            kit.put('shades-rose', bridge.x, eyeY + 6, templeSpan * 1.06 * yawScale);
        },
    },
    neonVisor: {
        slot: 'eyes', label: 'Neon visor', icon: 'visor-neon', assets: ['visor-neon'],
        draw: (kit) => {
            const { bridge, templeSpan, yawScale, eyeY } = anchors(kit);
            kit.put('visor-neon', bridge.x, eyeY + 4, templeSpan * 1.1 * yawScale, { blend: 'screen' });
        },
    },
    aviators: {
        slot: 'eyes', label: 'Gold aviators', icon: 'aviators-gold', assets: ['aviators-gold'],
        draw: (kit) => {
            const { bridge, templeSpan, yawScale, eyeY } = anchors(kit);
            kit.put('aviators-gold', bridge.x, eyeY + 9, templeSpan * 1.05 * yawScale);
        },
    },
    catEye: {
        slot: 'eyes', label: 'Pearl cat-eye', icon: 'shades-cateye', assets: ['shades-cateye'],
        draw: (kit) => {
            const { bridge, templeSpan, yawScale, eyeY } = anchors(kit);
            kit.put('shades-cateye', bridge.x, eyeY + 2, templeSpan * 1.08 * yawScale);
        },
    },
    heartEyes: {
        slot: 'eyes', label: 'Crystal eyes', icon: 'heart-glass', assets: ['heart-glass'],
        draw: (kit) => {
            const { yawScale } = anchors(kit);
            const beat = 1 + Math.max(0, Math.sin(kit.t * 5 + kit.seed)) * 0.14;
            kit.put('heart-glass', -50, 2, 70 * beat * yawScale);
            kit.put('heart-glass', 50, 2, 70 * beat * yawScale);
        },
    },
    starEyes: {
        slot: 'eyes', label: 'Gold glints', icon: 'sparkle-gold', assets: ['sparkle-gold'],
        draw: (kit) => {
            const pulse = 0.85 + 0.25 * Math.sin(kit.t * 4.5 + kit.seed);
            kit.put('sparkle-gold', -50, 2, 84 * pulse, { rot: kit.t * 0.6, blend: 'screen' });
            kit.put('sparkle-gold', 50, 2, 84 * pulse, { rot: -kit.t * 0.6, blend: 'screen' });
        },
    },

    // --- Face & Cheek Glam (anchored directly to cheekbones #118/#347) ---
    gems: {
        slot: 'face', label: 'Euphoria gems', icon: 'gems-euphoria', assets: ['gems-euphoria'],
        draw: (kit) => {
            const { cheekMid, cheekSpan, yawScale } = anchors(kit);
            kit.put('gems-euphoria', cheekMid.x, cheekMid.y, cheekSpan * 1.48 * yawScale);
        },
    },
    blush: {
        slot: 'face', label: 'Gold freckles', icon: 'blush-gold', assets: ['blush-gold'],
        draw: (kit) => {
            const { cheekMid, cheekSpan, yawScale } = anchors(kit);
            kit.put('blush-gold', cheekMid.x, cheekMid.y + 4, cheekSpan * 1.54 * yawScale, { alpha: 0.92 });
        },
    },
    cheekButterflies: {
        slot: 'face', label: 'Morpho glam', icon: 'cheeks-butterfly', assets: ['cheeks-butterfly'],
        draw: (kit) => {
            const { cheekMid, cheekSpan, yawScale } = anchors(kit);
            kit.put('cheeks-butterfly', cheekMid.x, cheekMid.y, cheekSpan * 1.48 * yawScale);
        },
    },
    goldFlakes: {
        slot: 'face', label: '24k gold leaf', icon: 'foil-gold', assets: ['foil-gold'],
        draw: (kit) => {
            const { cheekMid, cheekSpan, yawScale } = anchors(kit);
            const dx = cheekSpan * 0.5 * yawScale;
            kit.put('foil-gold', cheekMid.x - dx, cheekMid.y, 32 * yawScale, { rot: -0.35 });
            kit.put('foil-gold', cheekMid.x - dx * 1.18, cheekMid.y + 16, 18 * yawScale, { rot: 0.5 });
            kit.put('foil-gold', cheekMid.x + dx, cheekMid.y - 2, 30 * yawScale, { rot: 0.4, flip: true });
            kit.put('foil-gold', cheekMid.x + dx * 1.18, cheekMid.y + 15, 17 * yawScale, { rot: -0.6 });
        },
    },
    kiss: {
        slot: 'face', label: 'Velvet kiss', icon: 'velvet-kiss', assets: ['velvet-kiss'],
        draw: (kit) => {
            const { cheekMid, cheekSpan, yawScale } = anchors(kit);
            kit.put('velvet-kiss', cheekMid.x + cheekSpan * 0.52 * yawScale, cheekMid.y + 20, 54 * yawScale, { rot: -0.22 });
        },
    },
};

/** Curated 1-tap complete Face AR presets combining Head + Eyes + Face. */
export const FACE_PRESETS = {
    royal:     { label: '👑 Royal Glam',     head: 'crown',          eyes: null,         face: 'gems' },
    y2k:       { label: '🪩 Y2K Cyber',      head: 'headphones',     eyes: 'cyberVisor', face: null },
    coquette:  { label: '🌸 Coquette Angel', head: 'halo',           eyes: 'roseShades', face: 'blush' },
    fairy:     { label: '🦋 Fairy Dream',    head: 'butterflyCrown', eyes: null,         face: 'cheekButterflies' },
    velvet:    { label: '🌹 Velvet Rose',    head: 'flowers',        eyes: 'catEye',     face: 'kiss' },
    nightlife: { label: '⚡ Nightlife Neon', head: 'horns',          eyes: 'neonVisor',  face: 'gems' },
};

/**
 * Pieces circling the head on a tilted 3D ring.
 * @param {PropKit['put']} put @param {number} t @param {string} key @param {number} n @param {number} w @param {number} cx @param {number} cy @param {number} rx
 */
function orbit(put, t, key, n, w, cx, cy, rx) {
    for (let i = 0; i < n; i++) {
        const a = t * 1.6 + (i / n) * TAU;
        const depth = (Math.sin(a) + 1) / 2;
        put(key, cx + Math.cos(a) * rx, cy + Math.sin(a) * 34, w * (0.65 + 0.45 * depth), { alpha: 0.55 + 0.45 * depth });
    }
}

/** The slots, in the order the panel shows them. */
export const FACE_SLOTS = /** @type {const} */ ({
    head: { label: '👑 Headpieces' },
    eyes: { label: '🕶️ Eyewear' },
    face: { label: '💎 Face & cheek glam' },
});
