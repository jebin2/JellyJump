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

    // Style pack headpieces (Cartoon, Pixel, Paint, Doodle & 3D Clay)
    'ears-cat-cartoon': `${FACE_BASE}ears-cat-cartoon.webp`,
    'crown-cartoon': `${FACE_BASE}crown-cartoon.webp`,
    'horns-cartoon': `${FACE_BASE}horns-cartoon.webp`,
    'crown-pixel': `${FACE_BASE}crown-pixel.webp`,
    'hat-frog-clay': `${FACE_BASE}hat-frog-clay.webp`,
    'ears-bear-clay': `${FACE_BASE}ears-bear-clay.webp`,
    'crown-watercolor': `${FACE_BASE}crown-watercolor.webp`,
    'halo-doodle': `${FACE_BASE}halo-doodle.webp`,
    'headband-cloud-clay': `${FACE_BASE}headband-cloud-clay.webp`,

    // Style pack eyewear & cheeks
    'shades-pixel': `${FACE_BASE}shades-pixel.webp`,
    'shades-clay': `${FACE_BASE}shades-clay.webp`,
    'shades-cartoon-star': `${FACE_BASE}shades-cartoon-star.webp`,
    'blush-anime': `${FACE_BASE}blush-anime.webp`,
    'cheeks-comic-react': `${FACE_BASE}cheeks-comic-react.webp`,
    'blush-pixel': `${FACE_BASE}blush-pixel.webp`,
    'blush-watercolor': `${FACE_BASE}blush-watercolor.webp`,
    'cheeks-doodle': `${FACE_BASE}cheeks-doodle.webp`,
    'cheeks-clay': `${FACE_BASE}cheeks-clay.webp`,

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
 * @property {number} [upperTempleSpan]
 * @property {number} [earSpan]
 * @property {number} [earY]
 * @property {number} [skullTopY]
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
    const upperTempleSpan = kit.upperTempleSpan || templeSpan * 0.96;
    const earSpan = kit.earSpan || templeSpan * 1.08;
    const earY = kit.earY ?? 26;
    const headHeight = kit.headHeight || 290;
    const skullTopY = kit.skullTopY ?? (forehead.y - headHeight * 0.24);
    const bridge = kit.bridge || { x: 0, y: 2 };
    const cheekMid = kit.cheekMid || { x: 0, y: 46 };
    const cheekSpan = kit.cheekSpan || 152;
    const yawScale = kit.yawScale || 1;
    // Soft yaw foreshortening for 3D round-skull props (headphones, headbands, wreaths).
    const roundYaw = 0.35 + 0.65 * yawScale;
    const headX = (forehead.x + templeMid.x) / 2;
    const eyeY = bridge.y * 0.35;
    return {
        forehead, templeMid, templeSpan, upperTempleSpan, earSpan, earY, skullTopY,
        bridge, cheekMid, cheekSpan, headHeight, yawScale, roundYaw, headX, eyeY,
    };
}

/** @type {Record<string, FaceProp>} */
export const FACE_PROPS = {
    // --- Headpieces (sized to measured inner head-gaps & skullTopY -> earY) ---
    crown: {
        slot: 'head', label: 'Royal tiara', icon: 'tiara-gold', assets: ['tiara-gold'],
        draw: (kit) => {
            const { forehead, upperTempleSpan, headHeight, yawScale, headX } = anchors(kit);
            // Measured inner band gap is ~0.70W at y=0.82H; band sits right at hairline.
            const w = (upperTempleSpan * 0.94 / 0.72) * yawScale;
            const bandY = forehead.y - headHeight * 0.04;
            kit.put('tiara-gold', headX, bandY - (w * 0.693) * 0.32, w);
        },
    },
    halo: {
        slot: 'head', label: 'Angel halo', icon: 'halo-angel', assets: ['halo-angel'],
        draw: (kit) => {
            const { skullTopY, templeSpan, headHeight, headX } = anchors(kit);
            const bob = Math.sin(kit.t * 1.8 + kit.seed) * 6;
            kit.put('halo-angel', headX, skullTopY - headHeight * 0.16 + bob, templeSpan * 1.15, { blend: 'screen' });
        },
    },
    flowers: {
        slot: 'head', label: 'Rose crown', icon: 'crown-roses', assets: ['crown-roses'],
        draw: (kit) => {
            const { forehead, templeSpan, roundYaw, headX } = anchors(kit);
            // Measured inner arch gap is ~0.58W at y=0.80H.
            const w = (templeSpan * 1.02 / 0.62) * roundYaw;
            kit.put('crown-roses', headX, forehead.y + 4, w);
        },
    },
    cat: {
        slot: 'head', label: 'Lace cat', icon: 'ears-cat-lace', assets: ['ears-cat-lace'],
        draw: (kit) => {
            const { skullTopY, templeMid, templeSpan, roundYaw, headX } = anchors(kit);
            // Measured inner headband gap is 0.60W; arch at y=0.26H, band tips at y=0.96H.
            const w = (templeSpan * 1.04 / 0.60) * roundYaw;
            const archY = skullTopY + 10;
            const h = Math.max(150, (templeMid.y - archY) / 0.70);
            kit.put('ears-cat-lace', headX, archY + 0.24 * h, w, { h });
        },
    },
    bunny: {
        slot: 'head', label: 'Velvet bunny', icon: 'ears-bunny', assets: ['ears-bunny'],
        draw: (kit) => {
            const { skullTopY, templeMid, templeSpan, roundYaw, headX } = anchors(kit);
            // Measured inner headband gap is 0.53W; bow/arch sits dead at y=0.50H, tips at y=0.96H.
            const w = (templeSpan * 1.04 / 0.54) * roundYaw;
            const archY = skullTopY + 8;
            const h = Math.max(210, (templeMid.y - archY) / 0.46);
            kit.put('ears-bunny', headX, archY, w, { h, rot: Math.sin(kit.t * 2 + kit.seed) * 0.03 });
        },
    },
    horns: {
        slot: 'head', label: 'Ruby horns', icon: 'horns-ruby', assets: ['horns-ruby'],
        draw: (kit) => {
            const { forehead, upperTempleSpan, headHeight, yawScale, headX } = anchors(kit);
            kit.put('horns-ruby', headX, forehead.y - headHeight * 0.14, upperTempleSpan * 1.14 * yawScale);
        },
    },
    laurel: {
        slot: 'head', label: 'Gold laurel', icon: 'crown-laurel', assets: ['crown-laurel'],
        draw: (kit) => {
            const { forehead, templeSpan, roundYaw, headX } = anchors(kit);
            // Measured inner gap is 0.62W so olive branches frame both outer temples.
            const w = (templeSpan * 1.04 / 0.62) * roundYaw;
            kit.put('crown-laurel', headX, forehead.y + 12, w);
        },
    },
    headphones: {
        slot: 'head', label: 'Chrome audio', icon: 'headphones-chrome', assets: ['headphones-chrome'],
        draw: (kit) => {
            const { skullTopY, earSpan, earY, roundYaw, headX } = anchors(kit);
            // Measured inner earcup gap is 0.43W at y=0.75H; headband arch top is at y=0.03H.
            // Fit w independently to outer earSpan and h to skullTopY -> earY so earcups
            // always sit on the ears and the chrome arch hugs the top of any head shape.
            const w = (earSpan * 1.02 / 0.44) * roundYaw;
            const topY = skullTopY - 8;
            const h = Math.max(165, (earY - topY) / 0.72);
            kit.put('headphones-chrome', headX, topY + 0.47 * h, w, { h });
        },
    },
    butterflyCrown: {
        slot: 'head', label: 'Fairy tiara', icon: 'tiara-butterfly', assets: ['tiara-butterfly'],
        draw: (kit) => {
            const { forehead, upperTempleSpan, headHeight, yawScale, headX } = anchors(kit);
            const w = (upperTempleSpan * 0.94 / 0.73) * yawScale;
            const bandY = forehead.y - headHeight * 0.04;
            kit.put('tiara-butterfly', headX, bandY - (w * 0.606) * 0.32, w);
        },
    },
    hearts: {
        slot: 'head', label: 'Chrome orbit', icon: 'heart-chrome', assets: ['heart-chrome'],
        draw: (kit) => {
            const { skullTopY, templeSpan, headX } = anchors(kit);
            orbit(kit.put, kit.t + kit.seed, 'heart-chrome', 6, 56, headX, skullTopY + 12, templeSpan * 0.72);
        },
    },
    stars: {
        slot: 'head', label: 'Star orbit', icon: 'star-chrome', assets: ['star-chrome'],
        draw: (kit) => {
            const { skullTopY, templeSpan, headX } = anchors(kit);
            orbit(kit.put, kit.t * 1.35 + kit.seed, 'star-chrome', 5, 52, headX, skullTopY + 12, templeSpan * 0.72);
        },
    },
    butterflies: {
        slot: 'head', label: 'Morpho halo', icon: 'butterfly', assets: ['butterfly'],
        draw: (kit) => {
            const { skullTopY, templeSpan, headX } = anchors(kit);
            const rx = templeSpan * 0.76;
            const cy = skullTopY + 8;
            for (let i = 0; i < 5; i++) {
                const a = kit.t * 1.1 + kit.seed + (i / 5) * TAU;
                const depth = (Math.sin(a) + 1) / 2;
                const flap = 0.45 + 0.55 * Math.abs(Math.sin(kit.t * 9 + i * 1.7 + kit.seed));
                kit.put('butterfly', headX + Math.cos(a) * rx, cy + Math.sin(a) * 34, 56 * (0.65 + 0.45 * depth), {
                    alpha: 0.55 + 0.45 * depth, sx: flap, rot: Math.cos(a) * 0.25,
                });
            }
        },
    },

    // --- Eyewear (locked to nasal bridge #6 & upper-temple width #127-#356) ---
    shades: {
        slot: 'eyes', label: 'Black shades', icon: 'shades-black', assets: ['shades-black'],
        draw: (kit) => {
            const { bridge, upperTempleSpan, yawScale, eyeY } = anchors(kit);
            kit.put('shades-black', bridge.x, eyeY, upperTempleSpan * 1.06 * yawScale);
        },
    },
    cyberVisor: {
        slot: 'eyes', label: 'Chrome visor', icon: 'visor-chrome', assets: ['visor-chrome'],
        draw: (kit) => {
            const { bridge, upperTempleSpan, yawScale, eyeY } = anchors(kit);
            kit.put('visor-chrome', bridge.x, eyeY + 1, upperTempleSpan * 1.1 * yawScale);
        },
    },
    roseShades: {
        slot: 'eyes', label: 'Rose hearts', icon: 'shades-rose', assets: ['shades-rose'],
        draw: (kit) => {
            const { bridge, upperTempleSpan, yawScale, eyeY } = anchors(kit);
            kit.put('shades-rose', bridge.x, eyeY + 4, upperTempleSpan * 1.08 * yawScale);
        },
    },
    neonVisor: {
        slot: 'eyes', label: 'Neon visor', icon: 'visor-neon', assets: ['visor-neon'],
        draw: (kit) => {
            const { bridge, upperTempleSpan, yawScale, eyeY } = anchors(kit);
            kit.put('visor-neon', bridge.x, eyeY + 2, upperTempleSpan * 1.12 * yawScale, { blend: 'screen' });
        },
    },
    aviators: {
        slot: 'eyes', label: 'Gold aviators', icon: 'aviators-gold', assets: ['aviators-gold'],
        draw: (kit) => {
            const { bridge, upperTempleSpan, yawScale, eyeY } = anchors(kit);
            kit.put('aviators-gold', bridge.x, eyeY + 7, upperTempleSpan * 1.06 * yawScale);
        },
    },
    catEye: {
        slot: 'eyes', label: 'Pearl cat-eye', icon: 'shades-cateye', assets: ['shades-cateye'],
        draw: (kit) => {
            const { bridge, upperTempleSpan, yawScale, eyeY } = anchors(kit);
            kit.put('shades-cateye', bridge.x, eyeY + 1, upperTempleSpan * 1.1 * yawScale);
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

    // --- Art & Trend Headpieces (Cartoon, Pixel, Paint, Doodle & 3D Clay) ---
    cartoonCat: {
        slot: 'head', label: 'Anime cat', icon: 'ears-cat-cartoon', assets: ['ears-cat-cartoon'],
        draw: (kit) => {
            const { skullTopY, templeMid, templeSpan, roundYaw, headX } = anchors(kit);
            // Measured inner headband gap is 0.70W at y=0.70H; arch at y=0.16H, tips at y=0.95H.
            const w = (templeSpan * 1.04 / 0.70) * roundYaw;
            const archY = skullTopY + 8;
            const h = Math.max(150, (templeMid.y - archY) / 0.78);
            kit.put('ears-cat-cartoon', headX, archY + 0.34 * h, w, { h });
        },
    },
    cartoonCrown: {
        slot: 'head', label: 'Comic crown', icon: 'crown-cartoon', assets: ['crown-cartoon'],
        draw: (kit) => {
            const { forehead, upperTempleSpan, headHeight, yawScale, headX } = anchors(kit);
            const w = (upperTempleSpan * 0.96 / 0.72) * yawScale;
            const bandY = forehead.y - headHeight * 0.04;
            kit.put('crown-cartoon', headX, bandY - (w * 0.716) * 0.34, w);
        },
    },
    cartoonHorns: {
        slot: 'head', label: 'Anime horns', icon: 'horns-cartoon', assets: ['horns-cartoon'],
        draw: (kit) => {
            const { skullTopY, templeMid, templeSpan, roundYaw, headX } = anchors(kit);
            // Measured inner headband gap is 0.75W at y=0.70H; arch at y=0.28H, tips at y=0.95H.
            const w = (templeSpan * 1.04 / 0.74) * roundYaw;
            const archY = skullTopY + 8;
            const h = Math.max(160, (templeMid.y - archY) / 0.67);
            kit.put('horns-cartoon', headX, archY + 0.22 * h, w, { h });
        },
    },
    pixelCrown: {
        slot: 'head', label: 'Pixel crown', icon: 'crown-pixel', assets: ['crown-pixel'],
        draw: (kit) => {
            const { forehead, upperTempleSpan, headHeight, yawScale, headX } = anchors(kit);
            const w = (upperTempleSpan * 0.96 / 0.73) * yawScale;
            const bandY = forehead.y - headHeight * 0.04;
            kit.put('crown-pixel', headX, bandY - (w * 0.750) * 0.36, w);
        },
    },
    frogHat: {
        slot: 'head', label: 'Clay frog', icon: 'hat-frog-clay', assets: ['hat-frog-clay'],
        draw: (kit) => {
            const { forehead, templeSpan, headHeight, roundYaw, headX } = anchors(kit);
            const w = templeSpan * 1.18 * roundYaw;
            const brimY = forehead.y + headHeight * 0.06;
            kit.put('hat-frog-clay', headX, brimY - (w * 0.812) * 0.40, w);
        },
    },
    bearEars: {
        slot: 'head', label: 'Clay bear', icon: 'ears-bear-clay', assets: ['ears-bear-clay'],
        draw: (kit) => {
            const { skullTopY, templeMid, templeSpan, roundYaw, headX } = anchors(kit);
            // Measured inner headband gap is 0.58W at y=0.70H; arch at y=0.22H, tips at y=0.95H.
            const w = (templeSpan * 1.04 / 0.58) * roundYaw;
            const archY = skullTopY + 8;
            const h = Math.max(160, (templeMid.y - archY) / 0.72);
            kit.put('ears-bear-clay', headX, archY + 0.28 * h, w, { h });
        },
    },
    paintCrown: {
        slot: 'head', label: 'Paint crown', icon: 'crown-watercolor', assets: ['crown-watercolor'],
        draw: (kit) => {
            const { forehead, templeSpan, roundYaw, headX } = anchors(kit);
            const w = (templeSpan * 1.02 / 0.62) * roundYaw;
            kit.put('crown-watercolor', headX, forehead.y + 4, w);
        },
    },
    doodleHalo: {
        slot: 'head', label: 'Doodle halo', icon: 'halo-doodle', assets: ['halo-doodle'],
        draw: (kit) => {
            const { skullTopY, templeSpan, headHeight, headX } = anchors(kit);
            const bob = Math.sin(kit.t * 1.8 + kit.seed) * 6;
            kit.put('halo-doodle', headX, skullTopY - headHeight * 0.16 + bob, templeSpan * 1.15);
        },
    },
    cloudBand: {
        slot: 'head', label: 'Cloud band', icon: 'headband-cloud-clay', assets: ['headband-cloud-clay'],
        draw: (kit) => {
            const { skullTopY, templeMid, templeSpan, roundYaw, headX } = anchors(kit);
            // Measured inner headband gap is 0.54W at y=0.70H; arch at y=0.38H, tips at y=0.95H.
            const w = (templeSpan * 1.04 / 0.54) * roundYaw;
            const archY = skullTopY + 8;
            const h = Math.max(175, (templeMid.y - archY) / 0.57);
            kit.put('headband-cloud-clay', headX, archY + 0.12 * h, w, { h });
        },
    },

    // --- Art & Trend Eyewear ---
    pixelShades: {
        slot: 'eyes', label: 'Deal With It', icon: 'shades-pixel', assets: ['shades-pixel'],
        draw: (kit) => {
            const { bridge, upperTempleSpan, yawScale, eyeY } = anchors(kit);
            kit.put('shades-pixel', bridge.x, eyeY + 2, upperTempleSpan * 1.08 * yawScale);
        },
    },
    clayShades: {
        slot: 'eyes', label: 'Clay shades', icon: 'shades-clay', assets: ['shades-clay'],
        draw: (kit) => {
            const { bridge, upperTempleSpan, yawScale, eyeY } = anchors(kit);
            kit.put('shades-clay', bridge.x, eyeY + 2, upperTempleSpan * 1.08 * yawScale);
        },
    },
    starShades: {
        slot: 'eyes', label: 'Star shades', icon: 'shades-cartoon-star', assets: ['shades-cartoon-star'],
        draw: (kit) => {
            const { bridge, upperTempleSpan, yawScale, eyeY } = anchors(kit);
            kit.put('shades-cartoon-star', bridge.x, eyeY + 1, upperTempleSpan * 1.14 * yawScale);
        },
    },

    // --- Art & Trend Cheeks ---
    animeBlush: {
        slot: 'face', label: 'Anime blush', icon: 'blush-anime', assets: ['blush-anime'],
        draw: (kit) => {
            const { cheekMid, cheekSpan, yawScale } = anchors(kit);
            kit.put('blush-anime', cheekMid.x, cheekMid.y + 2, cheekSpan * 1.46 * yawScale, { alpha: 0.92 });
        },
    },
    comicReact: {
        slot: 'face', label: 'Comic pop', icon: 'cheeks-comic-react', assets: ['cheeks-comic-react'],
        draw: (kit) => {
            const { templeMid, templeSpan, headHeight, yawScale, eyeY } = anchors(kit);
            kit.put('cheeks-comic-react', templeMid.x, eyeY - headHeight * 0.20, templeSpan * 1.14 * yawScale);
        },
    },
    pixelBlush: {
        slot: 'face', label: 'Pixel blush', icon: 'blush-pixel', assets: ['blush-pixel'],
        draw: (kit) => {
            const { cheekMid, cheekSpan, yawScale } = anchors(kit);
            kit.put('blush-pixel', cheekMid.x, cheekMid.y + 2, cheekSpan * 1.46 * yawScale);
        },
    },
    paintBlush: {
        slot: 'face', label: 'Paint blush', icon: 'blush-watercolor', assets: ['blush-watercolor'],
        draw: (kit) => {
            const { cheekMid, cheekSpan, yawScale } = anchors(kit);
            kit.put('blush-watercolor', cheekMid.x, cheekMid.y + 4, cheekSpan * 1.54 * yawScale, { alpha: 0.92 });
        },
    },
    doodleCheeks: {
        slot: 'face', label: 'Doodle hearts', icon: 'cheeks-doodle', assets: ['cheeks-doodle'],
        draw: (kit) => {
            const { cheekMid, cheekSpan, yawScale } = anchors(kit);
            kit.put('cheeks-doodle', cheekMid.x, cheekMid.y + 2, cheekSpan * 1.50 * yawScale);
        },
    },
    clayCheeks: {
        slot: 'face', label: 'Clay charms', icon: 'cheeks-clay', assets: ['cheeks-clay'],
        draw: (kit) => {
            const { cheekMid, cheekSpan, yawScale } = anchors(kit);
            kit.put('cheeks-clay', cheekMid.x, cheekMid.y + 2, cheekSpan * 1.50 * yawScale);
        },
    },
};

/** Curated 1-tap complete Face AR presets combining Head + Eyes + Face. */
export const FACE_PRESETS = {
    // Art & Trend 1-tap AR presets
    dealWithIt: { label: '👾 Deal With It',  head: 'pixelCrown',   eyes: 'pixelShades', face: 'pixelBlush' },
    comicStar:  { label: '💥 Comic Star',    head: 'cartoonCat',   eyes: 'starShades',  face: 'animeBlush' },
    cozyClay:   { label: '🐸 Cozy Frog',     head: 'frogHat',      eyes: 'clayShades',  face: 'clayCheeks' },
    paintFairy: { label: '🎨 Paint Fairy',   head: 'paintCrown',   eyes: null,          face: 'paintBlush' },
    // Studio Glam 1-tap AR presets
    royal:      { label: '👑 Royal Glam',    head: 'crown',        eyes: null,          face: 'gems' },
    y2k:        { label: '🪩 Y2K Cyber',     head: 'headphones',   eyes: 'cyberVisor',  face: null },
    coquette:   { label: '🌸 Coquette Angel',head: 'halo',         eyes: 'roseShades',  face: 'blush' },
    fairy:      { label: '🦋 Fairy Dream',   head: 'butterflyCrown', eyes: null,        face: 'cheekButterflies' },
    velvet:     { label: '🌹 Velvet Rose',   head: 'flowers',      eyes: 'catEye',      face: 'kiss' },
    nightlife:  { label: '⚡ Nightlife Neon',head: 'horns',        eyes: 'neonVisor',   face: 'gems' },
};

/** Style-grouped Face AR packs shown as wrapped pills in the Face tab. */
export const FACE_STYLE_PACKS = {
    styles: {
        label: '🎨 Cartoon, Paint & Clay',
        presets: ['dealWithIt', 'comicStar', 'cozyClay', 'paintFairy'],
        props: {
            head: ['cartoonCat', 'cartoonCrown', 'cartoonHorns', 'pixelCrown', 'frogHat', 'bearEars', 'paintCrown', 'doodleHalo', 'cloudBand'],
            eyes: ['pixelShades', 'clayShades', 'starShades'],
            face: ['animeBlush', 'comicReact', 'pixelBlush', 'paintBlush', 'doodleCheeks', 'clayCheeks'],
        },
    },
    studio: {
        label: '✨ Studio Glam',
        presets: ['royal', 'y2k', 'coquette', 'fairy', 'velvet', 'nightlife'],
        props: {
            head: ['crown', 'halo', 'flowers', 'cat', 'bunny', 'horns', 'laurel', 'headphones', 'butterflyCrown', 'hearts', 'stars', 'butterflies'],
            eyes: ['shades', 'cyberVisor', 'roseShades', 'neonVisor', 'aviators', 'catEye', 'heartEyes', 'starEyes'],
            face: ['gems', 'blush', 'cheekButterflies', 'goldFlakes', 'kiss'],
        },
    },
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
