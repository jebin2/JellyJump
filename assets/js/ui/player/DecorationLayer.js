import { emojiSprites } from '../../shared/utils/EmojiSprites.js';
import { ART } from './DecorationArt.js';
import { splitEmoji } from '../../shared/utils/EmojiImages.js';

/**
 * DecorationLayer - things that cover the whole frame rather than sit
 * somewhere in it: a frame around the picture, pieces falling (or floating,
 * twinkling, bursting) across it, a caption, and the finishing light -- a
 * vignette, a light leak, film grain.
 *
 * Separate from StickerLayer because the interaction is different, not the
 * drawing. A sticker is *placed* -- dragged, resized, given handles. A border
 * and a shower of petals are *chosen*; there is nothing to drag, and giving
 * them a position and handles would be inventing state that means nothing.
 *
 * Nothing here is stored between frames. Each piece's position is a pure
 * function of its index and the clock, so the whole scene is a function of
 * time: it seeks correctly, it is identical on every replay, a screenshot
 * catches exactly what was on screen, an export matches the preview, and
 * there is no array to churn. An accumulating particle system would give up
 * all of that for the same cost. Every motion below -- even the fireworks --
 * is written to keep it.
 */

const TAU = Math.PI * 2;

/**
 * How pieces move. Each is a pure function of (piece, time); see _piece.
 * @type {Object<string, {label: string}>}
 */
export const RAIN_STYLES = {
    fall: { label: '⬇️ Fall' },
    flutter: { label: '🍃 Flutter' },
    rise: { label: '⬆️ Float up' },
    snow: { label: '❄️ Drift' },
    twinkle: { label: '✨ Twinkle' },
    wander: { label: '🦋 Wander' },
    burst: { label: '🎆 Burst' },
    streak: { label: '🌧️ Pour' },
};

/**
 * Rain: what falls, and how. `@` glyphs are DecorationArt drawings.
 * `blend: 'screen'` is for light -- it brightens what is under it the way a
 * real highlight does, rather than pasting a disc on top.
 */
export const RAIN_PRESETS = {
    roses: { label: '🌹 Rose petals', glyphs: ['@petal-rose', '@petal-rose2', '@petal-rose'], style: 'flutter' },
    sakura: { label: '🌸 Sakura', glyphs: ['@petal-sakura', '@petal-sakura', '@petal-white', '🌸'], style: 'flutter' },
    hearts: { label: '💖 Hearts', glyphs: ['@heart-red', '@heart-pink', '💕'], style: 'fall' },
    loveup: { label: '💗 Love float', glyphs: ['@heart-pink', '@heart-red', '@heart-lilac', '💞'], style: 'rise' },
    flowers: { label: '🌼 Flower drop', glyphs: ['🌸', '🌺', '🌼', '🌷'], style: 'fall' },
    bokeh: { label: '🕯️ Fairy lights', glyphs: ['@bokeh-gold', '@bokeh-warm', '@bokeh-pink'], style: 'twinkle', blend: 'screen', size: 1.7 },
    sparkles: { label: '✨ Sparkles', glyphs: ['@sparkle', '@sparkle-gold', '@sparkle-pink'], style: 'twinkle', blend: 'screen' },
    fireflies: { label: '🌙 Fireflies', glyphs: ['@firefly'], style: 'wander', blend: 'screen', size: 0.45 },
    fireworks: { label: '🎆 Fireworks', glyphs: ['@sparkle-gold', '@sparkle-pink', '@sparkle'], style: 'burst', blend: 'screen' },
    confetti: { label: '🎉 Confetti', glyphs: ['@confetti-gold', '@confetti-pink', '@confetti-teal', '@confetti-lilac', '🎉'], style: 'flutter', speed: 1.6 },
    stars: { label: '⭐ Gold stars', glyphs: ['@star-gold', '@star-gold', '@sparkle-gold'], style: 'fall' },
    snow: { label: '❄️ Snow', glyphs: ['@snowflake', '❄️', '🤍'], style: 'snow' },
    bubbles: { label: '🫧 Bubbles', glyphs: ['@bubble'], style: 'rise' },
    rain: { label: '🌧️ Real rain', glyphs: ['@raindrop'], style: 'streak' },
    autumn: { label: '🍁 Autumn', glyphs: ['🍁', '🍂', '@leaf-autumn'], style: 'flutter' },
    butterflies: { label: '🦋 Butterflies', glyphs: ['🦋'], style: 'wander', flap: true, size: 1.1 },
    kisses: { label: '💋 Kisses', glyphs: ['💋', '😘', '💌', '😍'], style: 'fall' },
    balloons: { label: '🎈 Balloons', glyphs: ['🎈', '🎈', '🎀'], style: 'rise', size: 1.3 },
    money: { label: '💸 Make it rain', glyphs: ['💸', '💵', '💰'], style: 'flutter' },
    party: { label: '🥳 Party', glyphs: ['🥳', '🎊', '🍾', '🎂', '🎁'], style: 'fall' },
};

/**
 * What a piece of someone's own rain needs to look right on its own terms:
 * light is screened on rather than pasted, a firefly is a speck, a
 * butterfly flaps. The presets above say this per shower; a mix says it
 * per piece.
 * @type {Object<string, {blend?: GlobalCompositeOperation, size?: number, flap?: boolean}>}
 */
const GLYPH_TRAITS = {
    '@bokeh-gold': { blend: 'screen', size: 1.7 },
    '@bokeh-pink': { blend: 'screen', size: 1.7 },
    '@bokeh-warm': { blend: 'screen', size: 1.7 },
    '@sparkle': { blend: 'screen' },
    '@sparkle-gold': { blend: 'screen' },
    '@sparkle-pink': { blend: 'screen' },
    '@firefly': { blend: 'screen', size: 0.45 },
    '🦋': { flap: true, size: 1.1 },
};

/** The motion that suits a glyph best, for "Auto". */
const STYLE_HINTS = [
    ['flutter', /^@(petal|leaf|confetti)|^[🍁🍂🍃🌸🎉🎊💸💵]/u],
    ['twinkle', /^@(bokeh|sparkle)|^[✨💫🌟]/u],
    ['wander', /^@firefly|^🦋/u],
    ['rise', /^@bubble|^[🎈🫧]/u],
    ['snow', /^@snowflake|^[❄☃]/u],
    ['streak', /^@raindrop|^[💧]/u],
];

/**
 * How a mix should move when nobody has said: as its first piece would.
 * @param {string[]} glyphs
 * @returns {string}
 */
export function autoRainStyle(glyphs) {
    const first = splitEmoji(glyphs[0] || '').char;
    return STYLE_HINTS.find(([, re]) => re.test(first))?.[0] || 'fall';
}

/** A glyph in words: its emoji, or the name of the drawing. */
export function glyphName(glyph) {
    return glyph.startsWith('@') ? (ART[glyph]?.label || glyph) : splitEmoji(glyph).char;
}

/** Borders, each a kind of drawing plus its colours and glyphs. */
export const BORDER_PRESETS = {
    // Flowers and hearts in the corners first: the picture stays clear.
    rosecorner: { label: '🌹 Rose corners', kind: 'corners', glyphs: ['🌹', '🌸', '@petal-rose', '🌿', '🌷', '@petal-rose2'] },
    floral: { label: '🌷 Garden', kind: 'corners', glyphs: ['🌸', '🌺', '🌷', '🌼', '🌿', '🦋', '🍃'] },
    heartcorner: { label: '💕 Heart corners', kind: 'corners', glyphs: ['@heart-red', '@heart-pink', '💕', '@heart-lilac', '✨'] },
    flowers: { label: '🌸 Flowers', kind: 'ring', glyphs: ['🌸', '🌺', '🌼'], colour: 'rgba(255,183,206,0.9)', count: 28 },
    hearts: { label: '💖 Hearts', kind: 'ring', glyphs: ['@heart-red', '@heart-pink'], colour: 'rgba(255,140,170,0.9)', count: 26 },
    neonlove: { label: '💜 Neon love', kind: 'neon', palette: [320, 280, 340] },
    neon: { label: '🌈 Neon rainbow', kind: 'neon', palette: null },
    gold: { label: '👑 Gold luxe', kind: 'gold' },
    polaroid: { label: '📸 Polaroid', kind: 'polaroid' },
    film: { label: '🎞️ Film strip', kind: 'film' },
    cinema: { label: '🎬 Cinema', kind: 'cinema' },
    dreamy: { label: '☁️ Dreamy glow', kind: 'dreamy' },
    sparkle: { label: '✨ Sparkle', kind: 'sparkle', glyphs: ['@sparkle', '@sparkle-gold', '@sparkle-pink'] },
    stars: { label: '⭐ Stars', kind: 'ring', glyphs: ['@star-gold', '✨'], colour: 'rgba(255,214,102,0.9)', count: 26 },
    leaves: { label: '🍀 Leaves', kind: 'ring', glyphs: ['🍀', '🌿'], colour: 'rgba(140,220,150,0.9)', count: 26 },
    winter: { label: '❄️ Winter', kind: 'ring', glyphs: ['@snowflake', '❄️'], colour: 'rgba(200,230,255,0.9)', count: 28 },
    party: { label: '🎈 Party', kind: 'ring', glyphs: ['🎈', '🎉', '🎂', '🎁'], colour: 'rgba(255,214,102,0.9)', count: 24 },
};

/** Finishing light, laid over the picture beneath everything else. */
export const FINISHES = {
    vignette: { label: '🌑 Vignette' },
    leak: { label: '🌅 Light leak' },
    grain: { label: '🎞️ Film grain' },
    glow: { label: '💗 Rosy glow' },
};

export const CAPTION_STYLES = {
    script: { label: '✒️ Script', font: '"Snell Roundhand", "Segoe Script", "Brush Script MT", "Lucida Handwriting", cursive', weight: '' },
    serif: { label: '🖋️ Serif', font: 'Georgia, "Times New Roman", serif', weight: 'italic ' },
    bold: { label: '🅰️ Bold', font: '"Trebuchet MS", "Helvetica Neue", Arial, sans-serif', weight: 'bold ' },
};

/** Pieces on screen at once. ~0.3ms a frame at 720p on a modest GPU. */
export const DEFAULT_DENSITY = 60;
export const MAX_DENSITY = 300;
/** How many emoji someone may pick for their own rain or border. */
export const MAX_CUSTOM_GLYPHS = 8;

/**
 * A stable, unrelated number in [0,1) for piece `i`, trait `salt`.
 * Cheap integer hash; the point is only that traits do not correlate and that
 * the same piece gets the same answer every time it is asked.
 */
function hash01(i, salt) {
    let h = (i * 374761393 + salt * 668265263) | 0;
    h = (h ^ (h >>> 13)) * 1274126177 | 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Wrap into [lo, hi), for pieces that leave one side and come back the other. */
function wrap(v, lo, hi) {
    const span = hi - lo;
    return lo + ((((v - lo) % span) + span) % span);
}

/** @param {CanvasRenderingContext2D} ctx */
function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

export class DecorationLayer {
    /** @param {Object} player - CorePlayer */
    constructor(player) {
        this.player = player;
        this.border = null;
        this.rain = null;
        this.density = DEFAULT_DENSITY;
        /** Multipliers on the preset's own pace and size; 1 is as designed. */
        this.rainSpeed = 1;
        this.rainSize = 1;
        /** -1 (blowing left) to 1 (right). */
        this.wind = 0;
        /** A style key that overrides the preset's own motion, or null. */
        this.rainStyle = null;
        /** Someone's own emoji, for rain === 'custom' / border === 'custom'. */
        this.customRain = [];
        this.customBorder = [];
        this.caption = '';
        this.captionStyle = 'script';
        /** @type {Set<string>} keys of FINISHES */
        this.finishes = new Set();

        this._back = this.drawBehind.bind(this);
        this._front = this.drawFront.bind(this);
        this._grain = null;
        // The falling pieces go on before the stickers; see registerFrontPass.
        this.player.addRenderCallback?.(this._back);
    }

    /**
     * The border goes on last, over the stickers, so it frames everything.
     * Called after StickerLayer is constructed, because overlay callbacks run
     * in the order they were added.
     */
    registerFrontPass() {
        this.player.addRenderCallback?.(this._front);
    }

    setBorder(name) {
        this.border = (BORDER_PRESETS[name] || (name === 'custom' && this.customBorder.length)) ? name : null;
        this._repaint();
    }

    setRain(name) {
        this.rain = (RAIN_PRESETS[name] || (name === 'custom' && this.customRain.length)) ? name : null;
        this._repaint();
    }

    setDensity(n) {
        this.density = Math.max(1, Math.min(MAX_DENSITY, Math.round(Number(n) || DEFAULT_DENSITY)));
        this._repaint();
    }

    setRainSpeed(v) { this.rainSpeed = Math.max(0.2, Math.min(3, Number(v) || 1)); this._repaint(); }
    setRainSize(v) { this.rainSize = Math.max(0.3, Math.min(3, Number(v) || 1)); this._repaint(); }
    setWind(v) { this.wind = Math.max(-1, Math.min(1, Number(v) || 0)); this._repaint(); }
    setRainStyle(name) { this.rainStyle = RAIN_STYLES[name] ? name : null; this._repaint(); }

    /** @param {string[]} glyphs */
    setCustomRain(glyphs) {
        this.customRain = glyphs.slice(0, MAX_CUSTOM_GLYPHS);
        if (this.rain === 'custom' && !this.customRain.length) this.rain = null;
        this._repaint();
    }

    /** @param {string[]} glyphs */
    setCustomBorder(glyphs) {
        this.customBorder = glyphs.slice(0, MAX_CUSTOM_GLYPHS);
        if (this.border === 'custom' && !this.customBorder.length) this.border = null;
        this._repaint();
    }

    setCaption(text, style) {
        this.caption = String(text ?? '').slice(0, 80);
        if (style && CAPTION_STYLES[style]) this.captionStyle = style;
        this._repaint();
    }

    /** @param {string} name @param {boolean} [on] - omitted: toggle */
    setFinish(name, on) {
        if (!FINISHES[name]) return;
        const want = on ?? !this.finishes.has(name);
        if (want) this.finishes.add(name); else this.finishes.delete(name);
        this._repaint();
    }

    isActive() { return !!(this.border || this.rain || this.caption.trim() || this.finishes.size); }

    clear() {
        this.border = null; this.rain = null; this.caption = ''; this.finishes.clear();
        this._repaint();
    }

    /** Everything that makes up the scene, for a "set" to restore or compare. */
    getState() {
        return {
            border: this.border, rain: this.rain, density: this.density, rainSpeed: this.rainSpeed,
            rainSize: this.rainSize, wind: this.wind, rainStyle: this.rainStyle,
            customRain: [...this.customRain], customBorder: [...this.customBorder],
            caption: this.caption, captionStyle: this.captionStyle, finishes: [...this.finishes],
        };
    }

    /**
     * Set the whole scene at once -- what a one-tap set does. Anything left
     * out goes back to its default, so sets never inherit each other's wind.
     * @param {Partial<ReturnType<DecorationLayer['getState']>>} [s]
     */
    applyState(s = {}) {
        this.customRain = (s.customRain || this.customRain).slice(0, MAX_CUSTOM_GLYPHS);
        this.customBorder = (s.customBorder || this.customBorder).slice(0, MAX_CUSTOM_GLYPHS);
        this.rain = (RAIN_PRESETS[s.rain] || (s.rain === 'custom' && this.customRain.length)) ? s.rain : null;
        this.border = (BORDER_PRESETS[s.border] || (s.border === 'custom' && this.customBorder.length)) ? s.border : null;
        this.density = Math.max(1, Math.min(MAX_DENSITY, Math.round(s.density ?? DEFAULT_DENSITY)));
        this.rainSpeed = s.rainSpeed ?? 1;
        this.rainSize = s.rainSize ?? 1;
        this.wind = s.wind ?? 0;
        this.rainStyle = RAIN_STYLES[s.rainStyle] ? s.rainStyle : null;
        this.caption = String(s.caption ?? '').slice(0, 80);
        this.captionStyle = CAPTION_STYLES[s.captionStyle] ? s.captionStyle : 'script';
        this.finishes = new Set((s.finishes || []).filter(f => FINISHES[f]));
        this._repaint();
    }

    /** What the viewer will get, in their words. For the export summary. */
    describe() {
        const lines = [];
        if (this.border) lines.push(`Frame: ${this.border === 'custom' ? `your own (${this.customBorder.join('')})` : BORDER_PRESETS[this.border]?.label}`);
        if (this.rain) {
            const name = this.rain === 'custom' ? `Your sprinkle (${this.customRain.map(glyphName).join(', ')})` : RAIN_PRESETS[this.rain]?.label;
            lines.push(`${name} (${this.density} at a time)`);
        }
        if (this.caption.trim()) lines.push(`Caption: “${this.caption.trim()}”`);
        if (this.finishes.size) lines.push([...this.finishes].map(f => FINISHES[f]?.label).join(', '));
        return lines;
    }

    destroy() {
        this.player.removeRenderCallback?.(this._back);
        this.player.removeRenderCallback?.(this._front);
    }

    /** @private */
    _repaint() {
        // A border or a shower of flowers sits above the colour too, so the
        // same rule applies: bake it when there is something on top.
        this.player.redraw?.({ overlaysChanged: true });
    }

    /**
     * Seconds on the video's timeline. An export passes the moment in, because
     * it is rendering a frame that belongs to a time, not to now.
     * @private
     */
    _clock(timeMs) {
        return (timeMs ?? this.player.overlayTimeMs?.() ?? performance.now()) / 1000;
    }

    // --- passes ----------------------------------------------------------

    /** The pass that goes on before the stickers. */
    drawBehind(canvas, ctx, timeMs) {
        if (this.finishes.size) this.drawFinishes(canvas, ctx, timeMs);
        if (this.rain) this.drawRain(canvas, ctx, timeMs);
    }

    /** The pass that goes on after them, so the border frames everything. */
    drawFront(canvas, ctx, timeMs) {
        if (this.border) this.drawBorder(canvas, ctx, timeMs);
        if (this.caption.trim()) this.drawCaption(canvas, ctx);
    }

    /**
     * Both passes with nothing between them. For a still with no stickers, and
     * for tests; a screenshot with stickers calls the two passes either side
     * of them, the way the render callbacks do.
     */
    drawInto(canvas, ctx, timeMs) {
        this.drawBehind(canvas, ctx, timeMs);
        this.drawFront(canvas, ctx, timeMs);
    }

    // --- rain ------------------------------------------------------------

    /** The preset in play, with "custom" resolved to someone's own emoji. @private */
    _rainPreset() {
        if (this.rain === 'custom') {
            return this.customRain.length ? { glyphs: this.customRain, style: autoRainStyle(this.customRain), custom: true } : null;
        }
        return RAIN_PRESETS[this.rain] || null;
    }

    /** @private */
    drawRain(canvas, ctx, timeMs) {
        const preset = this._rainPreset();
        if (!preset) return;
        const t = this._clock(timeMs);
        const { width: W, height: H } = canvas;
        const style = this.rainStyle || preset.style || 'fall';
        const env = {
            W, H, style, preset,
            speed: this.rainSpeed * (preset.speed || 1),
            // Glyphs sit at 0.82 of their sprite, hence the lift.
            sizeMul: this.rainSize * (preset.size || 1) * 1.15,
            wind: this.wind,
            flap: false,
        };

        ctx.save();
        if (preset.blend) ctx.globalCompositeOperation = preset.blend;
        const baseSize = env.sizeMul;
        for (let i = 0; i < this.density; i++) {
            const glyph = preset.glyphs[Math.floor(hash01(i, 6) * preset.glyphs.length)];
            const trait = preset.custom ? GLYPH_TRAITS[splitEmoji(glyph).char] : undefined;
            env.flap = !!trait?.flap;
            env.sizeMul = baseSize * (trait?.size || 1);
            const p = this._piece(i, t, env);
            if (!p || p.alpha <= 0.01) continue;

            ctx.save();
            if (trait?.blend) ctx.globalCompositeOperation = trait.blend;
            ctx.globalAlpha = Math.min(1, p.alpha);
            ctx.translate(p.x, p.y);
            if (p.rot) ctx.rotate(p.rot);
            if (p.sx !== 1 || p.sy !== 1) ctx.scale(p.sx, p.sy);
            ctx.drawImage(emojiSprites.get(glyph), -p.w / 2, -p.h / 2, p.w, p.h);
            ctx.restore();
        }
        ctx.restore();
    }

    /**
     * Where piece `i` is at time `t`. Pure: the same (i, t) always gives the
     * same answer, which is the whole design (see the header).
     *
     * Each piece has a depth, and depth drives size, pace and opacity
     * together -- near pieces big, quick and solid, far ones small, slow and
     * faint -- which is what gives a flat shower some parallax.
     * @private
     */
    _piece(i, t, { W, H, style, preset, speed, sizeMul, wind, flap = false }) {
        const depth = hash01(i, 8);
        const near = 0.6 + 0.8 * depth;
        const column = hash01(i, 1);
        const phase = hash01(i, 4);
        let size = (0.035 + hash01(i, 2) * 0.045) * W * near * sizeMul;
        const out = { x: 0, y: 0, w: size, h: size, rot: 0, sx: 1, sy: 1, alpha: 0.55 + 0.4 * depth };

        // A fall that wraps: progress is a function of t, so seeking to any
        // time gives the arrangement that belongs there.
        const descend = (period, up = false) => {
            const progress = (t * speed * near / period + phase) % 1;
            // From centre half a piece above the top (just out of sight) to
            // half a piece below the bottom.
            const travel = progress * (H + size) - size / 2;
            const x = column * W + wind * progress * W * 0.6;
            return { y: up ? H - travel : travel, x, progress };
        };

        switch (style) {
            case 'flutter': {
                const d = descend(9 + hash01(i, 3) * 9);
                const sway = Math.sin(t * (0.7 + hash01(i, 7) * 0.8) + phase * TAU) * W * 0.05;
                out.x = d.x + sway;
                out.y = d.y;
                // Tumbling: a petal turned edge-on is a sliver, so squash it.
                out.sx = 0.25 + 0.75 * Math.abs(Math.cos(t * (1.2 + hash01(i, 9) * 1.8) + phase * 9));
                out.rot = Math.sin(t * 0.8 + phase * TAU) * 0.9 + phase * TAU;
                break;
            }
            case 'rise': {
                const d = descend(10 + hash01(i, 3) * 8, true);
                out.x = d.x + Math.sin(t * (0.5 + hash01(i, 7)) + phase * TAU) * W * 0.03;
                out.y = d.y;
                out.rot = Math.sin(t * 1.1 + phase * TAU) * 0.18;
                break;
            }
            case 'snow': {
                size *= 0.6;
                out.w = out.h = size;
                const d = descend(12 + hash01(i, 3) * 12);
                out.x = d.x + Math.sin(t * (0.4 + hash01(i, 7) * 0.5) + phase * TAU) * W * 0.035;
                out.y = d.y;
                out.rot = t * (hash01(i, 5) - 0.5) * 0.6;
                out.alpha = 0.35 + 0.6 * depth;
                break;
            }
            case 'twinkle': {
                // Each piece glows up, fades, and reappears somewhere new: the
                // place is chosen by which cycle we are in, so it is still a
                // function of t.
                const period = (2.4 + hash01(i, 3) * 2.6) / speed;
                const local = t / period + phase;
                const cycle = Math.floor(local);
                const f = local - cycle;
                out.x = hash01(i * 131 + cycle, 11) * W;
                out.y = hash01(i * 131 + cycle, 12) * H;
                const glow = Math.sin(Math.PI * f);
                out.alpha = glow * glow * (0.6 + 0.4 * depth);
                const s = 0.45 + 0.55 * glow;
                out.w = out.h = size * s;
                out.rot = t * 0.4 * (hash01(i, 5) - 0.5);
                break;
            }
            case 'wander': {
                const hx = hash01(i, 1) * W, hy = (0.1 + hash01(i, 9) * 0.8) * H;
                const a = 0.25 + hash01(i, 3) * 0.35, b = 0.2 + hash01(i, 7) * 0.3;
                out.x = hx + Math.sin(t * a * speed + phase * TAU) * W * 0.12 + Math.sin(t * 1.3 * a) * W * 0.03;
                out.y = hy + Math.sin(t * b * speed + phase * 9) * H * 0.12;
                if (preset.flap || flap) {
                    // Wings: a butterfly seen from above opens and closes.
                    out.sx = 0.3 + 0.7 * Math.abs(Math.sin(t * 9 + phase * TAU));
                    out.rot = Math.cos(t * a * speed + phase * TAU) * 0.5;
                    out.alpha = 0.95;
                } else {
                    const pulse = 0.5 + 0.5 * Math.sin(t * (1.2 + hash01(i, 5) * 1.6) + phase * TAU);
                    out.alpha = 0.15 + 0.85 * pulse * pulse;
                }
                break;
            }
            case 'burst': {
                // Pieces in groups of BURST, each group one firework. Which
                // firework, and where, comes from the cycle -- still pure.
                const BURST = 14;
                const g = Math.floor(i / BURST), j = i % BURST;
                const period = (2.2 + hash01(g, 20) * 1.8) / speed;
                const local = t / period + hash01(g, 21);
                const cycle = Math.floor(local);
                const f = local - cycle;
                const seed = g * 977 + cycle;
                const cx = (0.15 + 0.7 * hash01(seed, 22)) * W;
                const cy = (0.12 + 0.45 * hash01(seed, 23)) * H;
                const angle = (j / BURST) * TAU + hash01(seed, 24) * 0.6;
                const reach = (0.1 + 0.1 * hash01(seed, 25)) * W * (1 - Math.pow(1 - f, 3));
                out.x = cx + Math.cos(angle) * reach;
                out.y = cy + Math.sin(angle) * reach + f * f * H * 0.12;
                out.alpha = f < 0.06 ? f / 0.06 : Math.pow(1 - f, 1.4);
                out.w = out.h = size * 0.7 * (1 - 0.45 * f);
                out.rot = angle;
                return out;
            }
            case 'streak': {
                // Real rain: quick, thin, long, leaning with the wind.
                const period = 0.9 + hash01(i, 3) * 0.8;
                const progress = (t * speed * near / period + phase) % 1;
                out.h = size * 2.4;
                out.w = size * 0.5;
                out.y = progress * (H + out.h * 2) - out.h;
                out.x = column * W + wind * progress * H * 0.35;
                out.rot = -wind * 0.35;
                out.alpha = 0.25 + 0.5 * depth;
                out.x = wrap(out.x, -out.h, W + out.h);
                return out;
            }
            default: {
                const d = descend(6 + hash01(i, 3) * 10);
                const sway = Math.sin(t * (0.6 + hash01(i, 7)) + phase * TAU) * W * 0.025;
                out.x = d.x + sway;
                out.y = d.y;
                out.rot = t * (hash01(i, 5) - 0.5) * 1.6 + phase * TAU;
            }
        }
        // Wind and sway push pieces sideways; wrap them back round rather
        // than letting them drift off into nowhere.
        out.x = wrap(out.x, -size / 2, W + size / 2);
        return out;
    }

    // --- finishing light ---------------------------------------------------

    /** @private */
    drawFinishes(canvas, ctx, timeMs) {
        const t = this._clock(timeMs);
        const { width: W, height: H } = canvas;
        ctx.save();
        if (this.finishes.has('glow')) {
            // A rosy bloom at the edges: romantic without hiding a face.
            ctx.save();
            ctx.globalCompositeOperation = 'screen';
            ctx.globalAlpha = 0.55;
            ctx.translate(W / 2, H / 2);
            ctx.scale(W / 2, H / 2);
            const g = ctx.createRadialGradient(0, 0, 0.5, 0, 0, 1.15);
            g.addColorStop(0, 'rgba(255,170,200,0)');
            g.addColorStop(1, 'rgba(255,150,195,0.8)');
            ctx.fillStyle = g;
            ctx.fillRect(-1, -1, 2, 2);
            ctx.restore();
        }
        if (this.finishes.has('leak')) {
            // Two warm blooms that drift slowly, like light leaking into a
            // film camera. Positions are functions of t like everything else.
            ctx.globalCompositeOperation = 'screen';
            const leaks = [
                { x: -0.05 + Math.sin(t * 0.21) * 0.06, y: 0.25 + Math.sin(t * 0.13) * 0.2, c: '255,120,40', r: 0.55 },
                { x: 1.05 + Math.sin(t * 0.17 + 2) * 0.06, y: 0.8 + Math.cos(t * 0.11) * 0.15, c: '255,60,120', r: 0.5 },
            ];
            for (const l of leaks) {
                const g = ctx.createRadialGradient(l.x * W, l.y * H, 0, l.x * W, l.y * H, l.r * W);
                g.addColorStop(0, `rgba(${l.c},0.55)`);
                g.addColorStop(0.5, `rgba(${l.c},0.18)`);
                g.addColorStop(1, `rgba(${l.c},0)`);
                ctx.fillStyle = g;
                ctx.fillRect(0, 0, W, H);
            }
            ctx.globalCompositeOperation = 'source-over';
        }
        if (this.finishes.has('vignette')) {
            ctx.save();
            ctx.translate(W / 2, H / 2);
            ctx.scale(W / 2, H / 2);
            const g = ctx.createRadialGradient(0, 0, 0.5, 0, 0, 1.1);
            g.addColorStop(0, 'rgba(0,0,0,0)');
            g.addColorStop(1, 'rgba(0,0,0,0.6)');
            ctx.fillStyle = g;
            ctx.fillRect(-1, -1, 2, 2);
            ctx.restore();
        }
        if (this.finishes.has('grain')) {
            const tile = this._grainTile();
            if (tile) {
                // The tile jumps to a new offset 24 times a second, like grain
                // on film; the offset is a function of the frame number.
                const frame = Math.floor(t * 24);
                const ox = Math.floor(hash01(frame, 30) * 256), oy = Math.floor(hash01(frame, 31) * 256);
                const pattern = ctx.createPattern(tile, 'repeat');
                if (pattern) {
                    ctx.globalCompositeOperation = 'overlay';
                    ctx.globalAlpha = 0.32;
                    ctx.translate(-ox, -oy);
                    ctx.fillStyle = pattern;
                    ctx.fillRect(ox, oy, W, H);
                }
            }
        }
        ctx.restore();
    }

    /** Noise, generated once from a fixed seed so it is the same every run. @private */
    _grainTile() {
        if (this._grain) return this._grain;
        if (typeof document === 'undefined') return null;
        const size = 256;
        const tile = document.createElement('canvas');
        tile.width = size; tile.height = size;
        const tctx = tile.getContext('2d');
        if (!tctx?.createImageData) return null;
        const img = tctx.createImageData(size, size);
        for (let p = 0; p < size * size; p++) {
            const v = Math.floor(hash01(p, 40) * 255);
            img.data[p * 4] = img.data[p * 4 + 1] = img.data[p * 4 + 2] = v;
            img.data[p * 4 + 3] = 255;
        }
        tctx.putImageData(img, 0, 0);
        this._grain = tile;
        return tile;
    }

    // --- border ----------------------------------------------------------

    /** @private */
    drawBorder(canvas, ctx, timeMs) {
        const preset = this.border === 'custom'
            ? (this.customBorder.length ? { kind: 'ring', glyphs: this.customBorder, colour: 'rgba(255,255,255,0.85)', count: 26 } : null)
            : BORDER_PRESETS[this.border];
        if (!preset) return;
        const t = this._clock(timeMs);
        const { width: W, height: H } = canvas;

        ctx.save();
        switch (preset.kind) {
            case 'neon': this._neon(ctx, W, H, t, preset); break;
            case 'gold': this._gold(ctx, W, H, t); break;
            case 'polaroid': this._polaroid(ctx, W, H); break;
            case 'film': this._film(ctx, W, H, t); break;
            case 'cinema': this._cinema(ctx, W, H); break;
            case 'dreamy': this._dreamy(ctx, W, H, t); break;
            case 'sparkle': this._sparkleFrame(ctx, W, H, t, preset); break;
            case 'corners': this._corners(ctx, W, H, t, preset); break;
            default: this._ring(ctx, W, H, t, preset);
        }
        ctx.restore();
    }

    /** A frame, plus glyphs spaced around the edge. @private */
    _ring(ctx, W, H, t, preset) {
        const inset = Math.max(4, W * 0.012);
        ctx.lineWidth = inset;
        ctx.strokeStyle = preset.colour;
        ctx.strokeRect(inset / 2, inset / 2, W - inset, H - inset);

        // Spread by perimeter rather than by side, so a wide frame does not
        // crowd the short edges.
        const perimeter = 2 * (W + H);
        const size = Math.max(18, W * 0.062);
        for (let i = 0; i < preset.count; i++) {
            const along = ((i + 0.5) / preset.count) * perimeter;
            let x, y;
            if (along < W) { x = along; y = 0; }
            else if (along < W + H) { x = W; y = along - W; }
            else if (along < 2 * W + H) { x = W - (along - W - H); y = H; }
            else { x = 0; y = H - (along - 2 * W - H); }

            // A slow breath so the frame is alive without being distracting.
            const scale = 1 + Math.sin(t * 1.2 + i) * 0.08;
            const glyph = preset.glyphs[i % preset.glyphs.length];
            const s = size * scale;

            ctx.drawImage(emojiSprites.get(glyph), x - s / 2, y - s / 2, s, s);
        }
    }

    /** A glowing tube around the picture, its colours slowly flowing. @private */
    _neon(ctx, W, H, t, preset) {
        const pad = W * 0.028, r = W * 0.035;
        const shift = t * 40;
        const hues = preset.palette || [0, 120, 240];
        const g = ctx.createLinearGradient(0, 0, W, H);
        const n = 6;
        for (let k = 0; k <= n; k++) {
            const hue = preset.palette
                ? hues[k % hues.length] + Math.sin(t * 1.3 + k) * 15
                : (shift + k * 60) % 360;
            g.addColorStop(k / n, `hsl(${hue},100%,62%)`);
        }
        const flicker = 0.85 + 0.15 * Math.sin(t * 2.4);
        roundRectPath(ctx, pad, pad, W - pad * 2, H - pad * 2, r);
        ctx.strokeStyle = g;
        ctx.shadowColor = preset.palette ? `hsla(${hues[0]},100%,65%,${flicker})` : `hsla(${shift % 360},100%,65%,${flicker})`;
        ctx.globalAlpha = flicker;
        for (const [width, blur] of [[W * 0.014, W * 0.035], [W * 0.008, W * 0.015]]) {
            ctx.lineWidth = width;
            ctx.shadowBlur = blur;
            ctx.stroke();
        }
        // The hot white core of the tube.
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = W * 0.0025;
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.stroke();
    }

    /** Metallic double rule with a highlight that sweeps round, and corner jewels. @private */
    _gold(ctx, W, H, t) {
        const sweep = ((t * 0.25) % 1.6) - 0.3;
        const metal = () => {
            const g = ctx.createLinearGradient(0, 0, W, H);
            const stops = [[0, '#7a5a1e'], [0.25, '#e9cf7d'], [0.5, '#a67c2b'], [0.75, '#f6e3a1'], [1, '#86642a']];
            for (const [o, c] of stops) g.addColorStop(o, c);
            const s = Math.max(0, Math.min(1, sweep));
            g.addColorStop(Math.max(0, s - 0.03), '#f2d98c');
            g.addColorStop(s, '#fffbe8');
            g.addColorStop(Math.min(1, s + 0.03), '#e0c06a');
            return g;
        };
        const outer = W * 0.016, inner = W * 0.034;
        ctx.strokeStyle = metal();
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = W * 0.01;
        ctx.lineWidth = W * 0.012;
        ctx.strokeRect(outer, outer, W - outer * 2, H - outer * 2);
        ctx.lineWidth = W * 0.003;
        ctx.strokeRect(inner, inner, W - inner * 2, H - inner * 2);
        ctx.shadowBlur = 0;
        // Corner jewels and a twinkle at each.
        const size = W * 0.07;
        const corners = [[inner, inner], [W - inner, inner], [W - inner, H - inner], [inner, H - inner]];
        corners.forEach(([x, y], k) => {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(Math.PI / 4);
            const d = W * 0.014;
            ctx.fillStyle = metal();
            ctx.fillRect(-d, -d, d * 2, d * 2);
            ctx.restore();
            const tw = 0.6 + 0.4 * Math.sin(t * 2.2 + k * 1.7);
            ctx.globalAlpha = tw;
            ctx.globalCompositeOperation = 'screen';
            ctx.drawImage(emojiSprites.get('@sparkle-gold'), x - size * tw / 2, y - size * tw / 2, size * tw, size * tw);
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
        });
    }

    /** Cream instant-photo card, deeper at the bottom where the caption goes. @private */
    _polaroid(ctx, W, H) {
        const side = W * 0.035, top = side, bottom = H * 0.17;
        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        ctx.rect(side, top, W - side * 2, H - top - bottom);
        const paper = ctx.createLinearGradient(0, 0, W, H);
        paper.addColorStop(0, '#fbf8f1');
        paper.addColorStop(1, '#efe9dc');
        ctx.fillStyle = paper;
        ctx.fill('evenodd');
        // The photo sits *in* the card: a faint inner shadow says so.
        ctx.strokeStyle = 'rgba(0,0,0,0.18)';
        ctx.lineWidth = Math.max(1, W * 0.002);
        ctx.strokeRect(side, top, W - side * 2, H - top - bottom);
    }

    /** A strip of film, sprockets rolling past. @private */
    _film(ctx, W, H, t) {
        const bar = H * 0.1;
        ctx.fillStyle = '#0d0d0d';
        ctx.fillRect(0, 0, W, bar);
        ctx.fillRect(0, H - bar, W, bar);
        const hole = { w: W * 0.022, h: bar * 0.38 };
        const gap = W / 26;
        const roll = (t * W * 0.04) % gap;
        ctx.fillStyle = 'rgba(245,240,225,0.92)';
        for (let x = -gap + roll; x < W + gap; x += gap) {
            for (const y of [bar * 0.31, H - bar * 0.69]) {
                roundRectPath(ctx, x, y, hole.w, hole.h, hole.h * 0.25);
                ctx.fill();
            }
        }
        ctx.fillStyle = 'rgba(255,170,60,0.85)';
        ctx.font = `bold ${Math.round(bar * 0.16)}px "Courier New", monospace`;
        ctx.textBaseline = 'middle';
        const frame = Math.floor(t * 2) % 36 + 1;
        for (let k = 0; k < 4; k++) ctx.fillText(`♡ ${String(frame + k).padStart(2, '0')}A`, W * (0.06 + k * 0.25), bar * 0.88);
    }

    /** Letterbox bars for a wide-screen look. @private */
    _cinema(ctx, W, H) {
        const bar = Math.max(H * 0.1, (H - W / 2.39) / 2);
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, W, bar);
        ctx.fillRect(0, H - bar, W, bar);
    }

    /** Soft pastel haze at the edges with sparkles drifting in it. @private */
    _dreamy(ctx, W, H, t) {
        ctx.save();
        ctx.translate(W / 2, H / 2);
        ctx.scale(W / 2, H / 2);
        const g = ctx.createRadialGradient(0, 0, 0.55, 0, 0, 1.12);
        const hue = 300 + Math.sin(t * 0.4) * 30;
        g.addColorStop(0, `hsla(${hue},100%,85%,0)`);
        g.addColorStop(0.6, `hsla(${hue},100%,88%,0.35)`);
        g.addColorStop(1, `hsla(${hue + 20},100%,92%,0.9)`);
        ctx.fillStyle = g;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
        this._edgeTwinkles(ctx, W, H, t, ['@sparkle', '@sparkle-pink'], 18, 0.06);
    }

    /** A fine white line with stars twinkling along it. @private */
    _sparkleFrame(ctx, W, H, t, preset) {
        const inset = W * 0.025;
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth = Math.max(1, W * 0.002);
        ctx.shadowColor = 'rgba(255,255,255,0.9)';
        ctx.shadowBlur = W * 0.008;
        ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
        ctx.shadowBlur = 0;
        this._edgeTwinkles(ctx, W, H, t, preset.glyphs, 34, 0.075, inset);
    }

    /** @private */
    _edgeTwinkles(ctx, W, H, t, glyphs, count, sizeShare, inset = W * 0.03) {
        const perimeter = 2 * ((W - inset * 2) + (H - inset * 2));
        ctx.globalCompositeOperation = 'screen';
        for (let i = 0; i < count; i++) {
            const along = ((i + hash01(i, 50) * 0.6) / count) * perimeter;
            const w = W - inset * 2, h = H - inset * 2;
            let x, y;
            if (along < w) { x = inset + along; y = inset; }
            else if (along < w + h) { x = W - inset; y = inset + along - w; }
            else if (along < 2 * w + h) { x = W - inset - (along - w - h); y = H - inset; }
            else { x = inset; y = H - inset - (along - 2 * w - h); }
            const glow = Math.max(0, Math.sin(t * (1.4 + hash01(i, 51) * 1.4) + hash01(i, 52) * TAU));
            if (glow < 0.02) continue;
            const s = W * sizeShare * (0.4 + 0.8 * glow) * (0.6 + 0.6 * hash01(i, 53));
            ctx.globalAlpha = glow;
            ctx.drawImage(emojiSprites.get(glyphs[i % glyphs.length]), x - s / 2, y - s / 2, s, s);
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
    }

    /** Clusters in each corner, swaying gently, leaving the middle clear. @private */
    _corners(ctx, W, H, t, preset) {
        const base = W * 0.085;
        const corners = [[0, 0, 1, 1], [W, 0, -1, 1], [W, H, -1, -1], [0, H, 1, -1]];
        corners.forEach(([cx, cy, dx, dy], c) => {
            for (let k = 0; k < 7; k++) {
                // A quarter fan: the biggest piece tucked into the corner,
                // smaller ones trailing out along both edges.
                const a = (k / 6) * (Math.PI / 2);
                const reach = k === 0 ? 0.02 : 0.06 + (k % 3) * 0.035;
                const x = cx + dx * (Math.cos(a) * reach * W + W * 0.035);
                const y = cy + dy * (Math.sin(a) * reach * W + W * 0.035);
                const s = base * (k === 0 ? 1.45 : 0.65 + hash01(c * 7 + k, 60) * 0.5)
                    * (1 + Math.sin(t * 1.3 + k + c) * 0.05);
                const glyph = preset.glyphs[(c * 3 + k) % preset.glyphs.length];
                ctx.save();
                ctx.translate(x, y);
                ctx.rotate(Math.sin(t * 0.9 + k * 1.3 + c) * 0.12 + (hash01(c * 7 + k, 61) - 0.5) * 0.8);
                ctx.drawImage(emojiSprites.get(glyph), -s / 2, -s / 2, s, s);
                ctx.restore();
            }
        });
    }

    // --- caption ---------------------------------------------------------

    /** @private */
    drawCaption(canvas, ctx) {
        const text = this.caption.trim();
        const { width: W, height: H } = canvas;
        const style = CAPTION_STYLES[this.captionStyle] || CAPTION_STYLES.script;
        const kind = this.border === 'custom' ? 'ring' : BORDER_PRESETS[this.border]?.kind;

        // Where the frame leaves room for it: the card's chin, the cinema
        // bar, or just above the bottom edge.
        let y = H * 0.88, ink = '#ffffff', shadow = true, size = H * 0.075;
        if (kind === 'polaroid') { y = H * 0.915; ink = '#3a2f2f'; shadow = false; size = H * 0.08; }
        else if (kind === 'cinema') { y = H - Math.max(H * 0.1, (H - W / 2.39) / 2) / 2; size = H * 0.05; }
        else if (kind === 'film') { y = H * 0.82; }

        ctx.save();
        ctx.font = `${style.weight}${Math.round(size)}px ${style.font}`;
        // Shrink a long caption to fit rather than run off the sides.
        const max = W * 0.86;
        const measured = ctx.measureText?.(text).width || 0;
        if (measured > max) ctx.font = `${style.weight}${Math.round(size * max / measured)}px ${style.font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (shadow) {
            ctx.shadowColor = 'rgba(0,0,0,0.65)';
            ctx.shadowBlur = size * 0.25;
            ctx.shadowOffsetY = size * 0.04;
        }
        ctx.fillStyle = ink;
        ctx.fillText(text, W / 2, y);
        ctx.restore();
    }
}
