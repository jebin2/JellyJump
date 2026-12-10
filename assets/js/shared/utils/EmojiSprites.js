// @ts-check
/**
 * EmojiSprites - each emoji glyph rasterised once, for drawing many of them.
 *
 * Measured at 1280x720 with 300 pieces on screen: 1.2ms a frame through
 * fillText, 0.6ms through a pre-rendered bitmap. That gap is why this exists,
 * and it is also why placed stickers do *not* use it -- a sticker can be half
 * the frame wide, where a 96px sprite would be visibly soft, and there are
 * only ever a handful of them. Sprites are for the decorations: dozens of
 * small pieces, all the same few glyphs.
 *
 * A bitmap is produced asynchronously, so a canvas of the same glyph is
 * cached synchronously and used until the bitmap arrives. Drawing never waits
 * and never skips a frame for want of a sprite.
 */

import { emojiImage, emojiImageUrl, onEmojiImage, splitEmoji } from './EmojiImages.js';
import { effectImage, onEffectImage } from './EffectImages.js';

/**
 * Sharp for a piece up to ~256px on screen, which covers the biggest rain
 * and frame pieces at 1080p/4K; 256px matches the studio WebP sprites directly.
 */
const SPRITE_PX = 256;
/** Cache ceiling. Well past any one scene (a few dozen glyphs), and bounded on purpose. */
const MAX_SPRITES = 96;

/**
 * The glyph's em size, as a share of the sprite. Under 1 on purpose: an emoji
 * at a full em, drawn from the top-left, is clipped at the right and bottom on
 * some fonts (Apple's especially), and a petal with a sliced edge is exactly
 * the low-quality look this is meant to avoid.
 */
const GLYPH_SCALE = 0.82;
const FONT = `${Math.round(SPRITE_PX * GLYPH_SCALE)}px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
/** An emoji picture fills a bit more of the square than a font glyph: it has no em box padding. */
const IMAGE_SCALE = 0.9;

/** @type {Map<string, (ctx: CanvasRenderingContext2D, size: number) => void>} */
const painters = new Map();

/** @type {Map<string, string>} */
const spriteImages = new Map();

/**
 * Let a name stand for a drawing rather than a glyph (DecorationArt's
 * "@petal-rose"). Kept as a registry so this shared module never imports the
 * UI one that owns the drawings.
 * @param {string} key
 * @param {(ctx: CanvasRenderingContext2D, size: number) => void} paint
 */
export function registerSpritePainter(key, paint) { painters.set(key, paint); }

/**
 * Let a name stand for a same-origin studio WebP sprite rather than a glyph.
 * @param {string} key
 * @param {string} url
 */
export function registerSpriteImage(key, url) { spriteImages.set(key, url); }

/** @typedef {{source: HTMLCanvasElement, bitmap: ImageBitmap|null, url: string|null, fromImage: boolean}} SpriteEntry */

export class EmojiSprites {
    constructor() {
        /** @type {Map<string, SpriteEntry>} */
        this._cache = new Map();
        // A glyph drawn from the font while its picture was on the way is
        // drawn again once the picture lands, or when the look changes.
        onEmojiImage(() => this._dropStale());
        onEffectImage(() => this._dropStale());
    }

    /**
     * A drawable source for one glyph, ready to use on the calling frame.
     * @param {string} char
     * @returns {CanvasImageSource}
     */
    get(char) {
        const hit = this._cache.get(char);
        if (hit) {
            // Re-inserted so the ceiling evicts what is least recently drawn
            // rather than what was made first.
            this._cache.delete(char);
            this._cache.set(char, hit);
            return hit.bitmap || hit.source;
        }

        const canvas = document.createElement('canvas');
        canvas.width = SPRITE_PX;
        canvas.height = SPRITE_PX;
        // A new canvas always has a 2D context to give.
        const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
        const imageUrl = spriteImages.get(char) || null;
        const paint = painters.get(char);
        const url = imageUrl || (paint ? null : emojiImageUrl(char, SPRITE_PX));
        const picture = imageUrl ? effectImage(imageUrl) : (url ? emojiImage(char, SPRITE_PX) : null);
        try {
            if (imageUrl && picture) {
                ctx.imageSmoothingQuality = 'high';
                ctx.drawImage(picture, 0, 0, SPRITE_PX, SPRITE_PX);
            } else if (paint) {
                paint(ctx, SPRITE_PX);
            } else if (imageUrl) {
                // Studio WebP is still decoding; leave transparent until onEffectImage swaps it in.
            } else if (picture) {
                const side = SPRITE_PX * IMAGE_SCALE;
                ctx.imageSmoothingQuality = 'high';
                ctx.drawImage(picture, (SPRITE_PX - side) / 2, (SPRITE_PX - side) / 2, side, side);
            } else {
                // Centred, so every glyph sits in the middle of its square
                // whatever the font's metrics; callers draw the square centred.
                ctx.font = FONT;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(splitEmoji(char).char, SPRITE_PX / 2, SPRITE_PX * 0.54);
            }
        } catch {
            // A blank sprite beats a render loop that throws every frame.
        }

        /** @type {SpriteEntry} */
        const entry = { source: canvas, bitmap: null, url, fromImage: !!picture };
        this._cache.set(char, entry);
        this._evictIfNeeded();

        // The faster form, swapped in when it is ready. Failure is not worth
        // reporting: the canvas already draws correctly.
        createImageBitmap(canvas).then(bitmap => {
            if (this._cache.get(char) === entry) entry.bitmap = bitmap;
            else bitmap.close();
        }).catch(() => {});

        return canvas;
    }

    /** @private Forget glyphs whose picture has since arrived or whose look changed. */
    _dropStale() {
        for (const [char, entry] of [...this._cache]) {
            const imageUrl = spriteImages.get(char);
            if (imageUrl) {
                if (!entry.fromImage && effectImage(imageUrl)) {
                    entry.bitmap?.close();
                    this._cache.delete(char);
                }
                continue;
            }
            if (painters.has(char)) continue;
            const url = emojiImageUrl(char, SPRITE_PX);
            const arrived = !entry.fromImage && url && emojiImage(char, SPRITE_PX);
            if (url !== entry.url || arrived) {
                entry.bitmap?.close();
                this._cache.delete(char);
            }
        }
    }

    /** @private */
    _evictIfNeeded() {
        while (this._cache.size > MAX_SPRITES) {
            const oldest = /** @type {string} */ (this._cache.keys().next().value);   // size > 0
            this._cache.get(oldest)?.bitmap?.close();
            this._cache.delete(oldest);
        }
    }

    /** Releases every rasterised glyph. */
    destroy() {
        for (const entry of this._cache.values()) entry.bitmap?.close();
        this._cache.clear();
    }
}

/** One cache for the whole page: the same glyphs serve every player. */
export const emojiSprites = new EmojiSprites();
