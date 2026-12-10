// @ts-check
/**
 * DecorationArt - studio-grade transparent WebP art for Magic Studio:
 *   - ART: 24 atmospheric, botanical and luxury sprinkle sprites (256px)
 *   - STICKER_ART / DESIGNER_PACKS: 24 designer stickers across 4 trending packs (512px)
 *   - FRAME_CORNERS: 4 L-shaped luxury corner ornaments mirrored into frames (640px)
 *
 * Every asset lives under `public/assets/effects/` (same origin, lazy-loaded on
 * first use by EffectImages and cached by the service worker), so it adds zero
 * bytes to the JS/CSS first-paint bundle and never taints the canvas during
 * screenshots, webcam recording or exports.
 *
 * A piece is named with a leading "@" ("@petal-rose", "@stk-neon-vibes") so it
 * can travel in the same glyph lists as emoji and be told apart at one place.
 */
import { registerSpriteImage } from '../../shared/utils/EmojiSprites.js';
import { effectImage } from '../../shared/utils/EffectImages.js';

const SPRINKLE_BASE = 'assets/effects/sprinkles/';
const STICKER_BASE = 'assets/effects/stickers/';
const FRAME_BASE = 'assets/effects/frames/';

/** @typedef {{ label: string, url: string }} ArtPiece */

/** The 24 studio sprinkle pieces, ordered by vibe (optics -> botanical -> luxury/Y2K). @type {Record<string, ArtPiece>} */
export const ART = {
    '@bokeh-gold': { label: 'Golden bokeh', url: `${SPRINKLE_BASE}bokeh-gold.webp` },
    '@bokeh-rose': { label: 'Rose bokeh', url: `${SPRINKLE_BASE}bokeh-rose.webp` },
    '@bokeh-prism': { label: 'Prism bokeh', url: `${SPRINKLE_BASE}bokeh-prism.webp` },
    '@sparkle': { label: 'Diamond glint', url: `${SPRINKLE_BASE}sparkle.webp` },
    '@sparkle-gold': { label: 'Gold glint', url: `${SPRINKLE_BASE}sparkle-gold.webp` },
    '@ember': { label: 'Ember spark', url: `${SPRINKLE_BASE}ember.webp` },
    '@firefly': { label: 'Golden dust', url: `${SPRINKLE_BASE}firefly.webp` },
    '@prism-shard': { label: 'Prism crystal', url: `${SPRINKLE_BASE}prism-shard.webp` },
    '@bubble': { label: 'Glass bubble', url: `${SPRINKLE_BASE}bubble.webp` },

    '@petal-rose': { label: 'Rose petal', url: `${SPRINKLE_BASE}petal-rose.webp` },
    '@petal-sakura': { label: 'Sakura petal', url: `${SPRINKLE_BASE}petal-sakura.webp` },
    '@petal-white': { label: 'Peony petal', url: `${SPRINKLE_BASE}petal-white.webp` },
    '@leaf-autumn': { label: 'Autumn maple', url: `${SPRINKLE_BASE}leaf-autumn.webp` },
    '@leaf-gold': { label: 'Gold eucalyptus', url: `${SPRINKLE_BASE}leaf-gold.webp` },
    '@butterfly': { label: 'Morpho butterfly', url: `${SPRINKLE_BASE}butterfly.webp` },
    '@feather': { label: 'White feather', url: `${SPRINKLE_BASE}feather.webp` },
    '@snowflake': { label: 'Ice snowflake', url: `${SPRINKLE_BASE}snowflake.webp` },

    '@foil-gold': { label: '24k gold leaf', url: `${SPRINKLE_BASE}foil-gold.webp` },
    '@foil-silver': { label: 'Silver leaf', url: `${SPRINKLE_BASE}foil-silver.webp` },
    '@heart-chrome': { label: 'Chrome heart', url: `${SPRINKLE_BASE}heart-chrome.webp` },
    '@star-chrome': { label: 'Chrome star', url: `${SPRINKLE_BASE}star-chrome.webp` },
    '@heart-glass': { label: 'Crystal heart', url: `${SPRINKLE_BASE}heart-glass.webp` },
    '@confetti-holo': { label: 'Holo ribbon', url: `${SPRINKLE_BASE}confetti-holo.webp` },
    '@raindrop': { label: 'Rain streak', url: `${SPRINKLE_BASE}raindrop.webp` },
};

/** High-resolution (512px) bespoke designer stickers. @type {Record<string, ArtPiece>} */
export const STICKER_ART = {
    '@stk-chrome-heart': { label: 'Chrome heart', url: `${STICKER_BASE}chrome-heart.webp` },
    '@stk-chrome-star': { label: 'Cyber star', url: `${STICKER_BASE}chrome-star.webp` },
    '@stk-glass-heart': { label: 'Rose crystal', url: `${STICKER_BASE}glass-heart.webp` },
    '@stk-chrome-wings': { label: 'Chrome wings', url: `${STICKER_BASE}chrome-wings.webp` },
    '@stk-holo-butterfly': { label: 'Holo butterfly', url: `${STICKER_BASE}holo-butterfly.webp` },
    '@stk-chrome-planet': { label: 'Chrome planet', url: `${STICKER_BASE}chrome-planet.webp` },

    '@stk-neon-moon': { label: 'Neon moon', url: `${STICKER_BASE}neon-moon.webp` },
    '@stk-neon-heart': { label: 'Neon heart', url: `${STICKER_BASE}neon-heart.webp` },
    '@stk-neon-bolt': { label: 'Neon bolt', url: `${STICKER_BASE}neon-bolt.webp` },
    '@stk-neon-vibes': { label: 'Vibes neon', url: `${STICKER_BASE}neon-vibes.webp` },
    '@stk-disco-ball': { label: 'Disco ball', url: `${STICKER_BASE}disco-ball.webp` },
    '@stk-sparkle-cluster': { label: 'Gold glints', url: `${STICKER_BASE}sparkle-cluster.webp` },

    '@stk-rec-pill': { label: 'REC tally', url: `${STICKER_BASE}rec-pill.webp` },
    '@stk-vhs-play': { label: 'VHS Play', url: `${STICKER_BASE}vhs-play.webp` },
    '@stk-golden-hour': { label: 'Golden Hour', url: `${STICKER_BASE}golden-hour.webp` },
    '@stk-wax-seal': { label: 'Wax seal', url: `${STICKER_BASE}wax-seal.webp` },
    '@stk-postage-stamp': { label: 'Paris stamp', url: `${STICKER_BASE}postage-stamp.webp` },
    '@stk-washi-tape': { label: 'Gold washi', url: `${STICKER_BASE}washi-tape.webp` },

    '@stk-rose-bouquet': { label: 'Velvet roses', url: `${STICKER_BASE}rose-bouquet.webp` },
    '@stk-sakura-branch': { label: 'Sakura branch', url: `${STICKER_BASE}sakura-branch.webp` },
    '@stk-gold-laurel': { label: 'Gold laurel', url: `${STICKER_BASE}gold-laurel.webp` },
    '@stk-pearl-bow': { label: 'Pearl bow', url: `${STICKER_BASE}pearl-bow.webp` },
    '@stk-opal-diamond': { label: 'Opal diamond', url: `${STICKER_BASE}opal-diamond.webp` },
    '@stk-velvet-kiss': { label: 'Velvet kiss', url: `${STICKER_BASE}velvet-kiss.webp` },
};

/** Curated designer sticker packs for the Stickers tab. */
export const DESIGNER_PACKS = {
    y2k: {
        label: '🪩 Y2K Chrome',
        items: ['@stk-chrome-heart', '@stk-chrome-star', '@stk-glass-heart', '@stk-chrome-wings', '@stk-holo-butterfly', '@stk-chrome-planet'],
    },
    neon: {
        label: '⚡ Neon Night',
        items: ['@stk-neon-moon', '@stk-neon-heart', '@stk-neon-bolt', '@stk-neon-vibes', '@stk-disco-ball', '@stk-sparkle-cluster'],
    },
    editorial: {
        label: '🎬 Cinema & Editorial',
        items: ['@stk-rec-pill', '@stk-vhs-play', '@stk-golden-hour', '@stk-wax-seal', '@stk-postage-stamp', '@stk-washi-tape'],
    },
    botanical: {
        label: '🌹 Botanical & Coquette',
        items: ['@stk-rose-bouquet', '@stk-sakura-branch', '@stk-gold-laurel', '@stk-pearl-bow', '@stk-opal-diamond', '@stk-velvet-kiss'],
    },
};

/** Backwards-compatible flat list of featured designer stickers. */
export const ART_STICKERS = Object.keys(STICKER_ART);

/** High-resolution (640px) top-left L-shaped corner ornaments mirrored into frames. */
export const FRAME_CORNERS = {
    deco: `${FRAME_BASE}corner-deco.webp`,
    roses: `${FRAME_BASE}corner-roses.webp`,
    sakura: `${FRAME_BASE}corner-sakura.webp`,
    chrome: `${FRAME_BASE}corner-chrome.webp`,
};

/** Map earlier scene keys to their upgraded studio equivalents so nothing breaks. @type {Record<string, string>} */
const LEGACY_ALIASES = {
    '@heart-red': '@heart-glass',
    '@heart-pink': '@heart-glass',
    '@heart-gold': '@foil-gold',
    '@heart-lilac': '@heart-chrome',
    '@petal-rose2': '@petal-rose',
    '@bokeh-pink': '@bokeh-rose',
    '@bokeh-warm': '@bokeh-gold',
    '@sparkle-pink': '@sparkle',
    '@star-gold': '@star-chrome',
    '@confetti-gold': '@foil-gold',
    '@confetti-pink': '@confetti-holo',
    '@confetti-teal': '@confetti-holo',
    '@confetti-lilac': '@confetti-holo',
};

/**
 * Look up an art entry (sprinkle, designer sticker, or legacy alias).
 * @param {string} key
 * @returns {ArtPiece|null}
 */
export function resolveArt(key) {
    const canonical = LEGACY_ALIASES[key] || key;
    return STICKER_ART[canonical] || ART[canonical] || null;
}

/**
 * URL for a piece, or empty string if unknown.
 * @param {string} key
 * @returns {string}
 */
export function artUrl(key) {
    return resolveArt(key)?.url || '';
}

/**
 * Human label for a piece.
 * @param {string} key
 * @returns {string}
 */
export function artLabel(key) {
    return resolveArt(key)?.label || key;
}

/**
 * Preview image URL for buttons and chips.
 * @param {string} key
 * @returns {string}
 */
export function artPreviewUrl(key) {
    return artUrl(key);
}

/**
 * Render one piece into a fresh square canvas if already decoded.
 * @param {string} key
 * @param {number} size
 * @returns {HTMLCanvasElement}
 */
export function renderArt(key, size) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const img = effectImage(artUrl(key));
    const ctx = canvas.getContext?.('2d');
    if (img && ctx) {
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, size, size);
    }
    return canvas;
}

for (const [key, piece] of Object.entries(ART)) registerSpriteImage(key, piece.url);
for (const [key, piece] of Object.entries(STICKER_ART)) registerSpriteImage(key, piece.url);
for (const [legacy, target] of Object.entries(LEGACY_ALIASES)) {
    const url = artUrl(target);
    if (url) registerSpriteImage(legacy, url);
}
