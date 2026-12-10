// @ts-check
/**
 * FaceArt - studio-grade transparent WebP AR props that follow faces:
 * tiaras, halos, botanical crowns, lace ears, designer eyewear, cyber visors
 * and editorial crystal/blush face glam.
 *
 * Each prop is drawn in the face's own frame (FaceGeometry): origin between
 * the eyes, 100 units from eye to eye, y down the face. Every asset is a
 * same-origin lazy-loaded WebP under `public/assets/effects/` (EffectImages),
 * so drawing never taints the canvas and adds zero bytes to first-paint JS.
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

/** @type {Record<string, FaceProp>} */
export const FACE_PROPS = {
    // --- Headpieces ---
    crown: {
        slot: 'head', label: 'Royal tiara', icon: 'tiara-gold', assets: ['tiara-gold'],
        draw: ({ put }) => put('tiara-gold', 0, -205, 255),
    },
    halo: {
        slot: 'head', label: 'Angel halo', icon: 'halo-angel', assets: ['halo-angel'],
        draw: ({ put, t, seed }) => put('halo-angel', 0, -245 + Math.sin(t * 1.8 + seed) * 7, 260, { blend: 'screen' }),
    },
    flowers: {
        slot: 'head', label: 'Rose crown', icon: 'crown-roses', assets: ['crown-roses'],
        draw: ({ put }) => put('crown-roses', 0, -165, 295),
    },
    cat: {
        slot: 'head', label: 'Lace cat', icon: 'ears-cat-lace', assets: ['ears-cat-lace'],
        draw: ({ put }) => put('ears-cat-lace', 0, -145, 295),
    },
    bunny: {
        slot: 'head', label: 'Velvet bunny', icon: 'ears-bunny', assets: ['ears-bunny'],
        draw: ({ put, t, seed }) => put('ears-bunny', 0, -195, 240, { rot: Math.sin(t * 2 + seed) * 0.03 }),
    },
    horns: {
        slot: 'head', label: 'Ruby horns', icon: 'horns-ruby', assets: ['horns-ruby'],
        draw: ({ put }) => put('horns-ruby', 0, -185, 265),
    },
    laurel: {
        slot: 'head', label: 'Gold laurel', icon: 'crown-laurel', assets: ['crown-laurel'],
        draw: ({ put }) => put('crown-laurel', 0, -155, 295),
    },
    headphones: {
        slot: 'head', label: 'Chrome audio', icon: 'headphones-chrome', assets: ['headphones-chrome'],
        draw: ({ put }) => put('headphones-chrome', 0, -88, 330),
    },
    butterflyCrown: {
        slot: 'head', label: 'Fairy tiara', icon: 'tiara-butterfly', assets: ['tiara-butterfly'],
        draw: ({ put }) => put('tiara-butterfly', 0, -200, 260),
    },
    hearts: {
        slot: 'head', label: 'Chrome orbit', icon: 'heart-chrome', assets: ['heart-chrome'],
        draw: ({ put, t, seed }) => orbit(put, t + seed, 'heart-chrome', 6, 62),
    },
    stars: {
        slot: 'head', label: 'Star orbit', icon: 'star-chrome', assets: ['star-chrome'],
        draw: ({ put, t, seed }) => orbit(put, t * 1.35 + seed, 'star-chrome', 5, 58),
    },
    butterflies: {
        slot: 'head', label: 'Morpho halo', icon: 'butterfly', assets: ['butterfly'],
        draw: ({ put, t, seed }) => {
            for (let i = 0; i < 5; i++) {
                const a = t * 1.1 + seed + (i / 5) * TAU;
                const depth = (Math.sin(a) + 1) / 2;
                const flap = 0.45 + 0.55 * Math.abs(Math.sin(t * 9 + i * 1.7 + seed));
                put('butterfly', Math.cos(a) * 165, -185 + Math.sin(a) * 42, 62 * (0.65 + 0.45 * depth), {
                    alpha: 0.55 + 0.45 * depth, sx: flap, rot: Math.cos(a) * 0.25,
                });
            }
        },
    },

    // --- Eyewear ---
    shades: {
        slot: 'eyes', label: 'Black shades', icon: 'shades-black', assets: ['shades-black'],
        draw: ({ put }) => put('shades-black', 0, 4, 260),
    },
    cyberVisor: {
        slot: 'eyes', label: 'Chrome visor', icon: 'visor-chrome', assets: ['visor-chrome'],
        draw: ({ put }) => put('visor-chrome', 0, 4, 272),
    },
    roseShades: {
        slot: 'eyes', label: 'Rose hearts', icon: 'shades-rose', assets: ['shades-rose'],
        draw: ({ put }) => put('shades-rose', 0, 8, 265),
    },
    neonVisor: {
        slot: 'eyes', label: 'Neon visor', icon: 'visor-neon', assets: ['visor-neon'],
        draw: ({ put }) => put('visor-neon', 0, 6, 275, { blend: 'screen' }),
    },
    aviators: {
        slot: 'eyes', label: 'Gold aviators', icon: 'aviators-gold', assets: ['aviators-gold'],
        draw: ({ put }) => put('aviators-gold', 0, 10, 265),
    },
    catEye: {
        slot: 'eyes', label: 'Pearl cat-eye', icon: 'shades-cateye', assets: ['shades-cateye'],
        draw: ({ put }) => put('shades-cateye', 0, 4, 270),
    },
    heartEyes: {
        slot: 'eyes', label: 'Crystal eyes', icon: 'heart-glass', assets: ['heart-glass'],
        draw: ({ put, t, seed }) => {
            const beat = 1 + Math.max(0, Math.sin(t * 5 + seed)) * 0.14;
            put('heart-glass', -50, 2, 72 * beat);
            put('heart-glass', 50, 2, 72 * beat);
        },
    },
    starEyes: {
        slot: 'eyes', label: 'Gold glints', icon: 'sparkle-gold', assets: ['sparkle-gold'],
        draw: ({ put, t, seed }) => {
            const pulse = 0.85 + 0.25 * Math.sin(t * 4.5 + seed);
            put('sparkle-gold', -50, 2, 86 * pulse, { rot: t * 0.6, blend: 'screen' });
            put('sparkle-gold', 50, 2, 86 * pulse, { rot: -t * 0.6, blend: 'screen' });
        },
    },

    // --- Face & Cheek Glam ---
    gems: {
        slot: 'face', label: 'Euphoria gems', icon: 'gems-euphoria', assets: ['gems-euphoria'],
        draw: ({ put }) => put('gems-euphoria', 0, 52, 235),
    },
    blush: {
        slot: 'face', label: 'Gold freckles', icon: 'blush-gold', assets: ['blush-gold'],
        draw: ({ put }) => put('blush-gold', 0, 54, 245, { alpha: 0.92 }),
    },
    cheekButterflies: {
        slot: 'face', label: 'Morpho glam', icon: 'cheeks-butterfly', assets: ['cheeks-butterfly'],
        draw: ({ put }) => put('cheeks-butterfly', 0, 52, 235),
    },
    goldFlakes: {
        slot: 'face', label: '24k gold leaf', icon: 'foil-gold', assets: ['foil-gold'],
        draw: ({ put }) => {
            put('foil-gold', -78, 52, 34, { rot: -0.35 });
            put('foil-gold', -94, 68, 20, { rot: 0.5 });
            put('foil-gold', 80, 50, 32, { rot: 0.4, flip: true });
            put('foil-gold', 95, 68, 18, { rot: -0.6 });
        },
    },
    kiss: {
        slot: 'face', label: 'Velvet kiss', icon: 'velvet-kiss', assets: ['velvet-kiss'],
        draw: ({ put }) => put('velvet-kiss', 84, 74, 58, { rot: -0.22 }),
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
 * Pieces circling the head on a tilted ring; the near half larger and
 * brighter than the far half, so it reads as round.
 * @param {PropKit['put']} put @param {number} t @param {string} key @param {number} n @param {number} w
 */
function orbit(put, t, key, n, w) {
    for (let i = 0; i < n; i++) {
        const a = t * 1.6 + (i / n) * TAU;
        const depth = (Math.sin(a) + 1) / 2;
        put(key, Math.cos(a) * 155, -175 + Math.sin(a) * 38, w * (0.65 + 0.45 * depth), { alpha: 0.55 + 0.45 * depth });
    }
}

/** The slots, in the order the panel shows them. */
export const FACE_SLOTS = /** @type {const} */ ({
    head: { label: '👑 Headpieces' },
    eyes: { label: '🕶️ Eyewear' },
    face: { label: '💎 Face & cheek glam' },
});
