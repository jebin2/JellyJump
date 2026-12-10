import { emojiSprites } from '../../shared/utils/EmojiSprites.js';
import { FRAME_CORNERS, artLabel, artUrl } from './DecorationArt.js';
import { effectImage, loadEffectImage, onEffectImage } from '../../shared/utils/EffectImages.js';
import { splitEmoji } from '../../shared/utils/EmojiImages.js';

/**
 * DecorationLayer - things that cover the whole frame rather than sit
 * somewhere in it: a frame around the picture, pieces falling (or floating,
 * twinkling, bursting) across it, a caption, and the finishing light -- a
 * vignette, a light leak, film grain.
 *
 * Nothing here is stored between frames. Each piece's position and each frame's
 * animation is a pure function of its index and the clock, so the whole scene
 * seeks accurately, replays identically, screenshots accurately, and exports
 * identically to preview.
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
 * Curated 1-tap Sprinkle Vibes shown in the Sprinkle tab: each pairs studio
 * WebP sprites with the motion, optical blend mode and scale that makes it
 * look cinematic straight away.
 */
export const SPRINKLE_VIBES = {
    bokeh: { label: '🌅 Golden Bokeh', glyphs: ['@bokeh-gold', '@bokeh-rose', '@firefly'], style: 'twinkle', blend: 'screen', size: 1.65, density: 42 },
    goldleaf: { label: '✨ Gold Leaf', glyphs: ['@foil-gold', '@foil-gold', '@sparkle-gold'], style: 'flutter', size: 0.95, density: 50 },
    roses: { label: '🌹 Velvet Roses', glyphs: ['@petal-rose', '@petal-rose', '@foil-gold'], style: 'flutter', density: 48 },
    sakura: { label: '🌸 Sakura Drift', glyphs: ['@petal-sakura', '@petal-sakura', '@petal-white'], style: 'flutter', density: 54 },
    embers: { label: '🔥 Midnight Embers', glyphs: ['@ember', '@firefly', '@sparkle-gold'], style: 'rise', blend: 'screen', size: 0.9, speed: 1.25, density: 65 },
    prism: { label: '💎 Prism Glint', glyphs: ['@sparkle', '@bokeh-prism', '@prism-shard'], style: 'twinkle', blend: 'screen', size: 1.35, density: 45 },
    y2k: { label: '🪩 Y2K Chrome', glyphs: ['@heart-chrome', '@star-chrome', '@foil-silver', '@sparkle'], style: 'rise', size: 0.95, density: 42 },
    morpho: { label: '🦋 Morpho Dream', glyphs: ['@butterfly', '@petal-white', '@firefly'], style: 'wander', flap: true, size: 1.05, density: 32 },
    feathers: { label: '🪶 Angel Feathers', glyphs: ['@feather', '@sparkle', '@bokeh-rose'], style: 'flutter', size: 1.15, speed: 0.75, density: 38 },
    snow: { label: '❄️ Crystal Snow', glyphs: ['@snowflake', '@snowflake', '@sparkle'], style: 'snow', density: 75 },
    bubbles: { label: '🫧 Glass Bubbles', glyphs: ['@bubble', '@bokeh-prism'], style: 'rise', size: 1.25, density: 40 },
    rain: { label: '🌧️ Cinema Rain', glyphs: ['@raindrop'], style: 'streak', density: 110 },
};

/**
 * All rain presets (the 12 curated vibes plus legacy presets so older scenes
 * and scripts keep working seamlessly).
 */
export const RAIN_PRESETS = {
    ...SPRINKLE_VIBES,
    hearts: { label: '💖 Crystal Hearts', glyphs: ['@heart-glass', '@heart-chrome', '@sparkle'], style: 'fall' },
    flowers: { label: '🌸 Petals', glyphs: ['@petal-sakura', '@petal-rose', '@petal-white'], style: 'flutter' },
    sparkles: { label: '✨ Diamond Glints', glyphs: ['@sparkle', '@sparkle-gold'], style: 'twinkle', blend: 'screen' },
    fireflies: { label: '🌙 Golden Dust', glyphs: ['@firefly'], style: 'wander', blend: 'screen', size: 0.7 },
    fireworks: { label: '🎆 Sparkle Burst', glyphs: ['@sparkle-gold', '@sparkle', '@ember'], style: 'burst', blend: 'screen' },
    confetti: { label: '🎉 Holo Confetti', glyphs: ['@confetti-holo', '@foil-gold', '@foil-silver'], style: 'flutter', speed: 1.5 },
    autumn: { label: '🍁 Autumn Maple', glyphs: ['@leaf-autumn', '@leaf-gold'], style: 'flutter' },
    butterflies: { label: '🦋 Butterflies', glyphs: ['@butterfly'], style: 'wander', flap: true, size: 1.1 },
};

/**
 * Per-piece optical & motion traits for custom mixes: light sprites screen-blend
 * like optical lens highlights, butterflies flap, bokeh draws larger.
 * @type {Object<string, {blend?: GlobalCompositeOperation, size?: number, flap?: boolean}>}
 */
const GLYPH_TRAITS = {
    '@bokeh-gold': { blend: 'screen', size: 1.7 },
    '@bokeh-rose': { blend: 'screen', size: 1.7 },
    '@bokeh-prism': { blend: 'screen', size: 1.7 },
    '@bokeh-pink': { blend: 'screen', size: 1.7 },
    '@bokeh-warm': { blend: 'screen', size: 1.7 },
    '@sparkle': { blend: 'screen', size: 1.15 },
    '@sparkle-gold': { blend: 'screen', size: 1.15 },
    '@sparkle-pink': { blend: 'screen', size: 1.15 },
    '@ember': { blend: 'screen', size: 0.9 },
    '@firefly': { blend: 'screen', size: 0.75 },
    '@prism-shard': { blend: 'screen', size: 1.05 },
    '@butterfly': { flap: true, size: 1.1 },
    '🦋': { flap: true, size: 1.1 },
};

/** The motion that suits a glyph best, for "Auto". */
const STYLE_HINTS = [
    ['flutter', /^@(petal|leaf|foil|feather|confetti)|^[🍁🍂🍃🌸🎉🎊💸💵]/u],
    ['twinkle', /^@(bokeh|sparkle|prism)|^[✨💫🌟]/u],
    ['wander', /^@(firefly|butterfly)|^🦋/u],
    ['rise', /^@(bubble|ember|heart-chrome|star-chrome)|^[🎈🫧]/u],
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

/** A glyph in words: its emoji, or the name of the studio art piece. */
export function glyphName(glyph) {
    return glyph.startsWith('@') ? artLabel(glyph) : splitEmoji(glyph).char;
}

/** Curated editorial, cinema, luxury and Y2K frames (zero childish emoji rings). */
export const BORDER_PRESETS = {
    camcorder: { label: '📹 DV Camcorder', kind: 'camcorder' },
    film: { label: '🎞️ 35mm Kodak', kind: 'film' },
    super8: { label: '📽️ Super 8', kind: 'super8' },
    cinema: { label: '🎬 Cinema Scope', kind: 'cinema' },
    polaroid: { label: '📸 Instant Film', kind: 'polaroid' },
    magazine: { label: '📰 Editorial', kind: 'magazine' },
    frosted: { label: '🧊 Frosted Glass', kind: 'frosted' },
    gold: { label: '👑 Art Deco Gold', kind: 'cornerArt', corner: 'deco', rim: 'gold', sizeShare: 0.28 },
    rosecorner: { label: '🌹 Velvet Roses', kind: 'cornerArt', corner: 'roses', sway: true, sizeShare: 0.30 },
    sakuracorner: { label: '🌸 Sakura', kind: 'cornerArt', corner: 'sakura', sway: true, sizeShare: 0.30 },
    chrome: { label: '🪩 Y2K Chrome', kind: 'cornerArt', corner: 'chrome', rim: 'chrome', sizeShare: 0.28 },
    lightburn: { label: '🌅 Light Burn', kind: 'lightburn' },
    prism: { label: '💎 Prism Haze', kind: 'prism' },
    neon: { label: '⚡ Neon Pulse', kind: 'neon', palette: [190, 315, 265] },
};

/** Finishing light & optical film textures, laid over the picture beneath stickers/frames. */
export const FINISHES = {
    promist:  { label: '✨ Pro-Mist' },
    flare:    { label: '☀️ Sun Flare' },
    dust:     { label: '📽️ 16mm Dust' },
    vhs:      { label: '📺 VHS Scan' },
    leak:     { label: '🌅 Light Leak' },
    grain:    { label: '🎞️ 35mm Grain' },
    vignette: { label: '🌑 Vignette' },
    glow:     { label: '💗 Rosy Bloom' },
};

export const CAPTION_STYLES = {
    script: { label: '✒️ Script', font: '"Snell Roundhand", "Segoe Script", "Brush Script MT", "Lucida Handwriting", cursive', weight: '' },
    serif: { label: '🖋️ Serif', font: 'Georgia, "Times New Roman", serif', weight: 'italic ' },
    bold: { label: '🅰️ Bold', font: '"Trebuchet MS", "Helvetica Neue", Arial, sans-serif', weight: 'bold ' },
};

/** Pieces on screen at once. ~0.3ms a frame at 720p on a modest GPU. */
export const DEFAULT_DENSITY = 60;
export const MAX_DENSITY = 300;
/** How many glyphs someone may pick for their own rain or border. */
export const MAX_CUSTOM_GLYPHS = 8;

function hash01(i, salt) {
    let h = (i * 374761393 + salt * 668265263) | 0;
    h = (h ^ (h >>> 13)) * 1274126177 | 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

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

/** Format seconds into classic 24fps SMPTE timecode HH:MM:SS:FF. */
function formatTimecode(seconds) {
    const total = Math.max(0, seconds);
    const hrs = Math.floor(total / 3600) % 24;
    const mins = Math.floor((total % 3600) / 60);
    const secs = Math.floor(total % 60);
    const frames = Math.floor((total % 1) * 24);
    const pad = n => String(n).padStart(2, '0');
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}:${pad(frames)}`;
}

export class DecorationLayer {
    /** @param {Object} player - CorePlayer */
    constructor(player) {
        this.player = player;
        this.border = null;
        this.rain = null;
        this.density = DEFAULT_DENSITY;
        this.rainSpeed = 1;
        this.rainSize = 1;
        this.wind = 0;
        this.rainStyle = null;
        this.customRain = [];
        this.customBorder = [];
        this.caption = '';
        this.captionStyle = 'script';
        /** @type {Set<string>} keys of FINISHES */
        this.finishes = new Set();
        /** Temporarily hides finishes while holding "Compare" in the Looks tab. */
        this.finishesBypass = false;

        this._back = this.drawBehind.bind(this);
        this._front = this.drawFront.bind(this);
        this._grain = null;
        this._unsubArt = onEffectImage(() => {
            if (this.isActive()) this.player.redraw?.();
        });
        this.player.addRenderCallback?.(this._back);
    }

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

    /**
     * Apply one of the curated 1-tap Sprinkle Vibes into the custom mix so the
     * user immediately sees its pieces and can tweak or add to them.
     * @param {string} key - key of SPRINKLE_VIBES
     */
    applyVibe(key) {
        const vibe = SPRINKLE_VIBES[key];
        if (!vibe) return;
        this.customRain = [...vibe.glyphs];
        this.rain = 'custom';
        this.rainStyle = vibe.style || null;
        this.density = vibe.density ?? DEFAULT_DENSITY;
        this.rainSpeed = vibe.speed ?? 1;
        this.rainSize = vibe.size ?? 1;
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

    /** @param {string} name @param {boolean} [on] */
    setFinish(name, on) {
        if (!FINISHES[name]) return;
        const want = on ?? !this.finishes.has(name);
        if (want) this.finishes.add(name); else this.finishes.delete(name);
        this._repaint();
    }

    /** Replace the active finish set in one repaint (used by 1-tap Signature Looks). @param {string[]} list */
    setFinishes(list) {
        this.finishes = new Set((list || []).filter(f => FINISHES[f]));
        this._repaint();
    }

    /** Temporarily hide finishes while holding "Compare". @param {boolean} on */
    setFinishesBypass(on) {
        const next = !!on;
        if (next === this.finishesBypass) return;
        this.finishesBypass = next;
        this.player.redraw?.();
    }

    isActive() { return !!(this.border || this.rain || this.caption.trim() || this.finishes.size); }

    clear() {
        this.border = null; this.rain = null; this.caption = ''; this.finishes.clear();
        this._repaint();
    }

    /** Ensure every active WebP asset (rain sprites & corner ornaments) is decoded before export. */
    ensureReady() {
        const urls = new Set();
        const preset = this._rainPreset();
        if (preset) {
            for (const g of preset.glyphs) {
                const u = g.startsWith('@') ? artUrl(g) : '';
                if (u && !effectImage(u)) urls.add(u);
            }
        }
        const borderPreset = this.border && this.border !== 'custom' ? BORDER_PRESETS[this.border] : null;
        if (borderPreset?.corner) {
            const u = FRAME_CORNERS[borderPreset.corner];
            if (u && !effectImage(u)) urls.add(u);
        }
        if (borderPreset?.kind === 'prism' || borderPreset?.rim === 'gold') {
            for (const key of ['@sparkle', '@sparkle-gold']) {
                const u = artUrl(key);
                if (u && !effectImage(u)) urls.add(u);
            }
        }
        if (!urls.size) return null;
        return Promise.all([...urls].map(loadEffectImage));
    }

    getState() {
        return {
            border: this.border, rain: this.rain, density: this.density, rainSpeed: this.rainSpeed,
            rainSize: this.rainSize, wind: this.wind, rainStyle: this.rainStyle,
            customRain: [...this.customRain], customBorder: [...this.customBorder],
            caption: this.caption, captionStyle: this.captionStyle, finishes: [...this.finishes],
        };
    }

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
        this._unsubArt?.();
        this.player.removeRenderCallback?.(this._back);
        this.player.removeRenderCallback?.(this._front);
    }

    /** @private */
    _repaint() {
        this.player.redraw?.({ overlaysChanged: true });
    }

    /** @private */
    _clock(timeMs) {
        return (timeMs ?? this.player.overlayTimeMs?.() ?? performance.now()) / 1000;
    }

    // --- passes ----------------------------------------------------------

    drawBehind(canvas, ctx, timeMs) {
        if (this.finishes.size && !this.finishesBypass) this.drawFinishes(canvas, ctx, timeMs);
        if (this.rain) this.drawRain(canvas, ctx, timeMs);
    }

    drawFront(canvas, ctx, timeMs) {
        if (this.border) this.drawBorder(canvas, ctx, timeMs);
        if (this.caption.trim()) this.drawCaption(canvas, ctx);
    }

    drawInto(canvas, ctx, timeMs) {
        this.drawBehind(canvas, ctx, timeMs);
        this.drawFront(canvas, ctx, timeMs);
    }

    // --- rain ------------------------------------------------------------

    /** @private */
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

    /** @private */
    _piece(i, t, { W, H, style, preset, speed, sizeMul, wind, flap = false }) {
        const depth = hash01(i, 8);
        const near = 0.6 + 0.8 * depth;
        const column = hash01(i, 1);
        const phase = hash01(i, 4);
        let size = (0.035 + hash01(i, 2) * 0.045) * W * near * sizeMul;
        const out = { x: 0, y: 0, w: size, h: size, rot: 0, sx: 1, sy: 1, alpha: 0.55 + 0.4 * depth };

        const descend = (period, up = false) => {
            const progress = (t * speed * near / period + phase) % 1;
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
                const period = 0.9 + hash01(i, 3) * 0.8;
                const progress = (t * speed * near / period + phase) % 1;
                out.h = size * 2.4;
                out.w = size * 0.5;
                out.y = progress * (H + out.h * 2) - out.h;
                out.x = column * W + wind * progress * H * 0.35;
                out.rot = -wind * 0.35;
                out.alpha = 0.28 + 0.52 * depth;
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
        out.x = wrap(out.x, -size / 2, W + size / 2);
        return out;
    }

    // --- finishing light ---------------------------------------------------

    /** @private */
    drawFinishes(canvas, ctx, timeMs) {
        const t = this._clock(timeMs);
        const { width: W, height: H } = canvas;
        ctx.save();
        if (this.finishes.has('promist')) this._finishProMist(ctx, W, H);
        if (this.finishes.has('flare')) this._finishFlare(ctx, W, H, t);
        if (this.finishes.has('glow')) this._finishGlow(ctx, W, H);
        if (this.finishes.has('leak')) this._finishLeak(ctx, W, H, t);
        if (this.finishes.has('vhs')) this._finishVhs(ctx, W, H, t);
        if (this.finishes.has('dust')) this._finishDust(ctx, W, H, t);
        if (this.finishes.has('vignette')) this._finishVignette(ctx, W, H);
        if (this.finishes.has('grain')) this._finishGrain(ctx, W, H, t);
        ctx.restore();
    }

    /** Tiffen Black Pro-Mist style warm diffusion veil & highlight lift. @private */
    _finishProMist(ctx, W, H) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const veil = ctx.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
        veil.addColorStop(0, 'rgba(255,244,228,0.16)');
        veil.addColorStop(0.55, 'rgba(255,226,204,0.11)');
        veil.addColorStop(1, 'rgba(220,195,225,0.06)');
        ctx.fillStyle = veil;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
    }

    /** Drifting anamorphic cinema sun-flare streak & subtle lens ghost rings. @private */
    _finishFlare(ctx, W, H, t) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const cx = W * (0.24 + Math.sin(t * 0.28) * 0.14);
        const cy = H * (0.26 + Math.cos(t * 0.21) * 0.08);
        const streakH = H * 0.18;
        // Horizontal anamorphic streak.
        const streak = ctx.createLinearGradient(0, cy - streakH / 2, 0, cy + streakH / 2);
        streak.addColorStop(0, 'rgba(255,190,100,0)');
        streak.addColorStop(0.45, 'rgba(255,210,130,0.22)');
        streak.addColorStop(0.5, 'rgba(255,245,215,0.44)');
        streak.addColorStop(0.55, 'rgba(255,195,115,0.22)');
        streak.addColorStop(1, 'rgba(255,190,100,0)');
        ctx.fillStyle = streak;
        ctx.fillRect(0, cy - streakH / 2, W, streakH);
        // Core sun orb + opposite axis ghost orb.
        const orbs = [
            { x: cx, y: cy, r: W * 0.22, c0: 'rgba(255,235,180,0.45)', c1: 'rgba(255,150,70,0.14)' },
            { x: W - cx * 0.85, y: H - cy * 0.85, r: W * 0.09, c0: 'rgba(130,220,255,0.20)', c1: 'rgba(180,120,255,0.08)' },
        ];
        for (const o of orbs) {
            const g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, o.r);
            g.addColorStop(0, o.c0);
            g.addColorStop(0.5, o.c1);
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.fillRect(o.x - o.r, o.y - o.r, o.r * 2, o.r * 2);
        }
        ctx.restore();
    }

    /** Soft romantic rosy edge bloom. @private */
    _finishGlow(ctx, W, H) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.5;
        ctx.translate(W / 2, H / 2);
        ctx.scale(W / 2, H / 2);
        const g = ctx.createRadialGradient(0, 0, 0.5, 0, 0, 1.15);
        g.addColorStop(0, 'rgba(255,170,200,0)');
        g.addColorStop(1, 'rgba(255,150,195,0.78)');
        ctx.fillStyle = g;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
    }

    /** Organic 35mm analog warm light leak drifting gently. @private */
    _finishLeak(ctx, W, H, t) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const leaks = [
            { x: -0.04 + Math.sin(t * 0.21) * 0.06, y: 0.25 + Math.sin(t * 0.13) * 0.2, c: '255,120,40', r: 0.55 },
            { x: 1.04 + Math.sin(t * 0.17 + 2) * 0.06, y: 0.8 + Math.cos(t * 0.11) * 0.15, c: '255,60,120', r: 0.5 },
        ];
        for (const l of leaks) {
            const g = ctx.createRadialGradient(l.x * W, l.y * H, 0, l.x * W, l.y * H, l.r * W);
            g.addColorStop(0, `rgba(${l.c},0.52)`);
            g.addColorStop(0.5, `rgba(${l.c},0.16)`);
            g.addColorStop(1, `rgba(${l.c},0)`);
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, W, H);
        }
        ctx.restore();
    }

    /** Subtle analog VHS scanlines + slow rolling tape tracking shimmer. @private */
    _finishVhs(ctx, W, H, t) {
        ctx.save();
        const step = Math.max(3, Math.round(H / 180));
        ctx.fillStyle = 'rgba(0,0,0,0.16)';
        for (let y = 0; y < H; y += step * 2) ctx.fillRect(0, y, W, step);
        // Rolling horizontal tape tracking band.
        const bandY = ((t * 0.18) % 1.25 - 0.12) * H;
        const bandH = H * 0.065;
        const g = ctx.createLinearGradient(0, bandY, 0, bandY + bandH);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.5, 'rgba(235,245,255,0.16)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, bandY, W, bandH);
        ctx.restore();
    }

    /** Authentic 16mm flickering dust specks, micro-hairs and faint emulsion scratches. @private */
    _finishDust(ctx, W, H, t) {
        const frame = Math.floor(t * 16);
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        // Subtle vertical scratch appearing on ~35% of frames.
        if (hash01(frame, 70) < 0.35) {
            const sx = hash01(frame, 71) * W;
            ctx.strokeStyle = `rgba(255,248,235,${0.12 + hash01(frame, 72) * 0.16})`;
            ctx.lineWidth = Math.max(1, W * 0.0009);
            ctx.beginPath();
            ctx.moveTo(sx, 0);
            ctx.lineTo(sx + (hash01(frame, 73) - 0.5) * W * 0.008, H);
            ctx.stroke();
        }
        // Fine dust specks and micro-fibers.
        for (let i = 0; i < 14; i++) {
            const seed = frame * 31 + i;
            const x = hash01(seed, 74) * W;
            const y = hash01(seed, 75) * H;
            const r = (0.0008 + hash01(seed, 76) * 0.0022) * W;
            ctx.fillStyle = `rgba(255,250,240,${0.18 + hash01(seed, 77) * 0.38})`;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, TAU);
            ctx.fill();
        }
        ctx.restore();
    }

    /** Natural cinema lens vignette. @private */
    _finishVignette(ctx, W, H) {
        ctx.save();
        ctx.translate(W / 2, H / 2);
        ctx.scale(W / 2, H / 2);
        const g = ctx.createRadialGradient(0, 0, 0.5, 0, 0, 1.1);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(0,0,0,0.58)');
        ctx.fillStyle = g;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
    }

    /** Organic 24fps 35mm film grain. @private */
    _finishGrain(ctx, W, H, t) {
        const tile = this._grainTile();
        if (!tile) return;
        const frame = Math.floor(t * 24);
        const ox = Math.floor(hash01(frame, 30) * 256), oy = Math.floor(hash01(frame, 31) * 256);
        const pattern = ctx.createPattern(tile, 'repeat');
        if (!pattern) return;
        ctx.save();
        ctx.globalCompositeOperation = 'overlay';
        ctx.globalAlpha = 0.28;
        ctx.translate(-ox, -oy);
        ctx.fillStyle = pattern;
        ctx.fillRect(ox, oy, W, H);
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
            case 'camcorder': this._camcorder(ctx, W, H, t); break;
            case 'film': this._film(ctx, W, H, t); break;
            case 'super8': this._super8(ctx, W, H, t); break;
            case 'cinema': this._cinema(ctx, W, H); break;
            case 'polaroid': this._polaroid(ctx, W, H); break;
            case 'magazine': this._magazine(ctx, W, H); break;
            case 'frosted': this._frosted(ctx, W, H); break;
            case 'cornerArt': this._cornerArt(ctx, W, H, t, preset); break;
            case 'lightburn': this._lightburn(ctx, W, H, t); break;
            case 'prism': this._prism(ctx, W, H, t); break;
            case 'neon': this._neon(ctx, W, H, t, preset); break;
            default: this._ring(ctx, W, H, t, preset);
        }
        ctx.restore();
    }

    /** Custom emoji ring border ("Your own frame"). @private */
    _ring(ctx, W, H, t, preset) {
        const inset = Math.max(4, W * 0.012);
        ctx.lineWidth = inset;
        ctx.strokeStyle = preset.colour;
        ctx.strokeRect(inset / 2, inset / 2, W - inset, H - inset);

        const perimeter = 2 * (W + H);
        const size = Math.max(18, W * 0.062);
        for (let i = 0; i < preset.count; i++) {
            const along = ((i + 0.5) / preset.count) * perimeter;
            let x, y;
            if (along < W) { x = along; y = 0; }
            else if (along < W + H) { x = W; y = along - W; }
            else if (along < 2 * W + H) { x = W - (along - W - H); y = H; }
            else { x = 0; y = H - (along - 2 * W - H); }

            const scale = 1 + Math.sin(t * 1.2 + i) * 0.08;
            const glyph = preset.glyphs[i % preset.glyphs.length];
            const s = size * scale;
            ctx.drawImage(emojiSprites.get(glyph), x - s / 2, y - s / 2, s, s);
        }
    }

    /** Authentic handheld DV camcorder viewfinder HUD with live ticking timecode. @private */
    _camcorder(ctx, W, H, t) {
        const m = Math.min(W, H);
        const pad = m * 0.055;
        const arm = m * 0.07;
        const lw = Math.max(1.5, m * 0.004);
        ctx.strokeStyle = 'rgba(255,255,255,0.88)';
        ctx.lineWidth = lw;
        ctx.shadowColor = 'rgba(0,0,0,0.65)';
        ctx.shadowBlur = m * 0.01;

        // Four crisp viewfinder L-brackets.
        const corners = [
            [pad, pad, 1, 1], [W - pad, pad, -1, 1],
            [W - pad, H - pad, -1, -1], [pad, H - pad, 1, -1],
        ];
        ctx.beginPath();
        for (const [cx, cy, dx, dy] of corners) {
            ctx.moveTo(cx, cy + dy * arm);
            ctx.lineTo(cx, cy);
            ctx.lineTo(cx + dx * arm, cy);
        }
        // Subtle center autofocus crosshair.
        const cross = m * 0.022;
        ctx.moveTo(W / 2 - cross, H / 2);
        ctx.lineTo(W / 2 + cross, H / 2);
        ctx.moveTo(W / 2, H / 2 - cross);
        ctx.lineTo(W / 2, H / 2 + cross);
        ctx.stroke();

        // Top-left blinking REC tally.
        const fontPx = Math.max(10, Math.round(m * 0.032));
        ctx.font = `700 ${fontPx}px "Space Mono", "Courier New", monospace`;
        ctx.textBaseline = 'middle';
        const hudY = pad + fontPx * 0.9;
        const blink = Math.sin(t * Math.PI * 2) > -0.25;
        if (blink) {
            ctx.fillStyle = '#ff2b3a';
            ctx.beginPath();
            ctx.arc(pad + fontPx * 0.85, hudY, fontPx * 0.34, 0, TAU);
            ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.textAlign = 'left';
        ctx.fillText('REC', pad + fontPx * 1.45, hudY);

        // Top-right battery icon & mode readout.
        const batW = fontPx * 1.7, batH = fontPx * 0.85;
        const batX = W - pad - batW - fontPx * 0.45, batY = hudY - batH / 2;
        ctx.strokeRect(batX, batY, batW, batH);
        ctx.fillRect(batX + batW, batY + batH * 0.25, fontPx * 0.16, batH * 0.5);
        for (let b = 0; b < 3; b++) {
            ctx.fillRect(batX + batW * (0.1 + b * 0.29), batY + batH * 0.18, batW * 0.22, batH * 0.64);
        }

        // Bottom bar: SP 24FPS left, live SMPTE timecode right.
        const botY = H - pad - fontPx * 0.85;
        ctx.fillText('SP · 24FPS · 4K', pad + fontPx * 0.45, botY);
        ctx.textAlign = 'right';
        ctx.fillText(formatTimecode(t), W - pad - fontPx * 0.45, botY);
    }

    /** 35mm Kodak film strip with warm gate halation, rolling sprockets and amber edge code. @private */
    _film(ctx, W, H, t) {
        const bar = H * 0.105;
        ctx.fillStyle = '#0a0909';
        ctx.fillRect(0, 0, W, bar);
        ctx.fillRect(0, H - bar, W, bar);

        // Subtle warm orange-red analog film halation bleeding softly off the gate edge.
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const topGlow = ctx.createLinearGradient(0, bar, 0, bar + H * 0.04);
        topGlow.addColorStop(0, 'rgba(255,115,35,0.22)');
        topGlow.addColorStop(1, 'rgba(255,115,35,0)');
        ctx.fillStyle = topGlow;
        ctx.fillRect(0, bar, W, H * 0.04);
        const botGlow = ctx.createLinearGradient(0, H - bar, 0, H - bar - H * 0.04);
        botGlow.addColorStop(0, 'rgba(255,115,35,0.22)');
        botGlow.addColorStop(1, 'rgba(255,115,35,0)');
        ctx.fillStyle = botGlow;
        ctx.fillRect(0, H - bar - H * 0.04, W, H * 0.04);
        ctx.restore();

        const hole = { w: W * 0.022, h: bar * 0.42 };
        const gap = W / 24;
        const roll = (t * W * 0.035) % gap;
        ctx.fillStyle = 'rgba(246,240,226,0.92)';
        for (let x = -gap + roll; x < W + gap; x += gap) {
            for (const y of [bar * 0.24, H - bar * 0.66]) {
                roundRectPath(ctx, x, y, hole.w, hole.h, hole.h * 0.24);
                ctx.fill();
            }
        }
        ctx.fillStyle = 'rgba(255,175,65,0.88)';
        ctx.font = `700 ${Math.max(8, Math.round(bar * 0.17))}px "Space Mono", "Courier New", monospace`;
        ctx.textBaseline = 'middle';
        const frame = Math.floor(t * 2) % 36 + 1;
        for (let k = 0; k < 3; k++) {
            const code = `${String(frame + k).padStart(2, '0')}A`;
            ctx.fillText(`KODAK PORTRA 400   ▸ ${code}`, W * (0.04 + k * 0.34), bar * 0.85);
            ctx.fillText(`${code}   ▪   SAFETY FILM`, W * (0.08 + k * 0.34), H - bar * 0.15);
        }
    }

    /** Vintage Super 8 rounded film gate with gentle organic gate weave and left frame notch. @private */
    _super8(ctx, W, H, t) {
        const weaveX = Math.sin(t * 17.3) * W * 0.0012;
        const weaveY = Math.cos(t * 23.1) * H * 0.0014;
        const padX = W * 0.045, padY = H * 0.055;
        const r = Math.min(W, H) * 0.065;
        const ix = padX + weaveX, iy = padY + weaveY;
        const iw = W - padX * 2, ih = H - padY * 2;

        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        // Inner rounded aperture window (cut out via evenodd).
        ctx.moveTo(ix + r, iy);
        ctx.lineTo(ix + iw - r, iy);
        ctx.quadraticCurveTo(ix + iw, iy, ix + iw, iy + r);
        ctx.lineTo(ix + iw, iy + ih - r);
        ctx.quadraticCurveTo(ix + iw, iy + ih, ix + iw - r, iy + ih);
        ctx.lineTo(ix + r, iy + ih);
        ctx.quadraticCurveTo(ix, iy + ih, ix, iy + ih - r);
        ctx.lineTo(ix, iy + r);
        ctx.quadraticCurveTo(ix, iy, ix + r, iy);
        ctx.closePath();
        ctx.fillStyle = '#070606';
        ctx.fill('evenodd');

        // Classic Super-8 sprocket notch peeking on the left gate edge.
        const notchW = padX * 0.55, notchH = H * 0.16;
        roundRectPath(ctx, -notchW * 0.35, H * 0.42 + weaveY, notchW, notchH, notchW * 0.25);
        ctx.fillStyle = 'rgba(245,235,215,0.88)';
        ctx.fill();

        // Soft optical vignette inside the rounded gate.
        ctx.save();
        ctx.translate(W / 2, H / 2);
        ctx.scale(W / 2, H / 2);
        const vg = ctx.createRadialGradient(0, 0, 0.58, 0, 0, 1.05);
        vg.addColorStop(0, 'rgba(0,0,0,0)');
        vg.addColorStop(1, 'rgba(0,0,0,0.48)');
        ctx.fillStyle = vg;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
    }

    /** Letterbox bars for an anamorphic 2.39:1 cinema look. @private */
    _cinema(ctx, W, H) {
        const bar = Math.max(H * 0.105, (H - W / 2.39) / 2);
        ctx.fillStyle = '#040404';
        ctx.fillRect(0, 0, W, bar);
        ctx.fillRect(0, H - bar, W, bar);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(0, bar, W, Math.max(1, H * 0.0015));
        ctx.fillRect(0, H - bar, W, Math.max(1, H * 0.0015));
    }

    /** Tactile instant-photo card with subtle paper grain and inner recessed bevel. @private */
    _polaroid(ctx, W, H) {
        const side = W * 0.036, top = side, bottom = H * 0.175;
        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        ctx.rect(side, top, W - side * 2, H - top - bottom);
        const paper = ctx.createLinearGradient(0, 0, W, H);
        paper.addColorStop(0, '#fcf9f2');
        paper.addColorStop(0.5, '#f5f0e6');
        paper.addColorStop(1, '#ebe3d4');
        ctx.fillStyle = paper;
        ctx.fill('evenodd');

        // Subtle tactile matte paper grain strictly on the card border.
        const tile = this._grainTile();
        if (tile) {
            ctx.save();
            ctx.clip('evenodd');
            const pat = ctx.createPattern(tile, 'repeat');
            if (pat) {
                ctx.globalAlpha = 0.07;
                ctx.fillStyle = pat;
                ctx.fillRect(0, 0, W, H);
            }
            ctx.restore();
        }
        ctx.strokeStyle = 'rgba(35,28,22,0.28)';
        ctx.lineWidth = Math.max(1, W * 0.0022);
        ctx.strokeRect(side, top, W - side * 2, H - top - bottom);
    }

    /** Minimalist luxury fashion magazine editorial cover layout. @private */
    _magazine(ctx, W, H) {
        const m = Math.min(W, H);
        const pad = m * 0.038;
        ctx.strokeStyle = 'rgba(255,255,255,0.78)';
        ctx.lineWidth = Math.max(1, m * 0.0024);
        ctx.strokeRect(pad, pad, W - pad * 2, H - pad * 2);

        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = m * 0.018;
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const titleSize = Math.max(14, Math.round(m * 0.095));
        ctx.font = `400 ${titleSize}px Georgia, "Times New Roman", serif`;
        ctx.fillText('E D I T I O N', W / 2, pad + m * 0.022);

        const metaSize = Math.max(8, Math.round(m * 0.02));
        ctx.font = `600 ${metaSize}px "Space Grotesk", "Helvetica Neue", sans-serif`;
        ctx.textAlign = 'left';
        ctx.fillText('ISSUE 09 · SPECIAL', pad + m * 0.025, pad + m * 0.024);
        ctx.textAlign = 'right';
        ctx.fillText('ARCHIVE', W - pad - m * 0.025, pad + m * 0.024);
    }

    /** Modern translucent frosted-glass gallery matte with crisp luminous rim. @private */
    _frosted(ctx, W, H) {
        const pad = Math.min(W, H) * 0.055;
        const r = Math.min(W, H) * 0.032;
        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        ctx.moveTo(pad + r, pad);
        ctx.lineTo(W - pad - r, pad);
        ctx.quadraticCurveTo(W - pad, pad, W - pad, pad + r);
        ctx.lineTo(W - pad, H - pad - r);
        ctx.quadraticCurveTo(W - pad, H - pad, W - pad - r, H - pad);
        ctx.lineTo(pad + r, H - pad);
        ctx.quadraticCurveTo(pad, H - pad, pad, H - pad - r);
        ctx.lineTo(pad, pad + r);
        ctx.quadraticCurveTo(pad, pad, pad + r, pad);
        ctx.closePath();

        const glass = ctx.createLinearGradient(0, 0, W, H);
        glass.addColorStop(0, 'rgba(255,255,255,0.24)');
        glass.addColorStop(0.5, 'rgba(230,238,255,0.16)');
        glass.addColorStop(1, 'rgba(255,255,255,0.26)');
        ctx.fillStyle = glass;
        ctx.fill('evenodd');

        roundRectPath(ctx, pad, pad, W - pad * 2, H - pad * 2, r);
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.lineWidth = Math.max(1.2, Math.min(W, H) * 0.0028);
        ctx.stroke();
    }

    /**
     * Studio WebP L-shaped corner ornaments mirrored cleanly into all 4 corners,
     * with optional metallic rim and gentle organic breathing motion.
     * @private
     */
    _cornerArt(ctx, W, H, t, preset) {
        const url = FRAME_CORNERS[preset.corner];
        const img = effectImage(url);
        const m = Math.min(W, H);

        if (preset.rim === 'gold') this._metallicRim(ctx, W, H, t, ['#8b6920', '#f5df94', '#b6892e', '#fffbe6', '#8d6a24']);
        else if (preset.rim === 'chrome') this._metallicRim(ctx, W, H, t, ['#707a8a', '#f2f7ff', '#8b96a8', '#ffffff', '#687488']);

        if (!img) return;
        const size = m * (preset.sizeShare || 0.30);
        const pad = m * 0.012;
        const corners = [
            [pad, pad, 1, 1],
            [W - pad, pad, -1, 1],
            [W - pad, H - pad, -1, -1],
            [pad, H - pad, 1, -1],
        ];
        ctx.imageSmoothingQuality = 'high';
        corners.forEach(([cx, cy, sx, sy], idx) => {
            ctx.save();
            ctx.translate(cx, cy);
            if (preset.sway) {
                const breath = 1 + Math.sin(t * 1.1 + idx * 1.5) * 0.02;
                ctx.scale(sx * breath, sy * breath);
                ctx.rotate(Math.sin(t * 0.75 + idx * 1.3) * 0.025);
            } else {
                ctx.scale(sx, sy);
            }
            ctx.drawImage(img, 0, 0, size, size);
            ctx.restore();
        });

        if (preset.rim === 'gold') {
            this._edgeTwinkles(ctx, W, H, t, ['@sparkle-gold'], 8, 0.055, m * 0.045);
        }
    }

    /** Thin sweeping metallic hairline frame for Art Deco Gold & Y2K Chrome corners. @private */
    _metallicRim(ctx, W, H, t, palette) {
        const sweep = ((t * 0.22) % 1.5) - 0.25;
        const g = ctx.createLinearGradient(0, 0, W, H);
        palette.forEach((c, i) => g.addColorStop(i / (palette.length - 1), c));
        const s = Math.max(0.02, Math.min(0.98, sweep));
        g.addColorStop(s, '#ffffff');
        const inset = Math.min(W, H) * 0.026;
        ctx.strokeStyle = g;
        ctx.lineWidth = Math.max(1.5, Math.min(W, H) * 0.0045);
        ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
    }

    /** Analog 35mm film light-burn framing the edges in warm amber, crimson and rose. @private */
    _lightburn(ctx, W, H, t) {
        ctx.globalCompositeOperation = 'screen';
        const blooms = [
            { x: 0.02 + Math.sin(t * 0.35) * 0.04, y: 0.15 + Math.cos(t * 0.27) * 0.1, r: 0.55, stops: ['rgba(255,155,55,0.68)', 'rgba(255,70,40,0.34)', 'rgba(255,40,80,0)'] },
            { x: 0.98 + Math.cos(t * 0.31) * 0.04, y: 0.85 + Math.sin(t * 0.23) * 0.1, r: 0.58, stops: ['rgba(255,90,110,0.62)', 'rgba(255,140,45,0.28)', 'rgba(255,120,40,0)'] },
            { x: 0.96, y: 0.12 + Math.sin(t * 0.19) * 0.08, r: 0.35, stops: ['rgba(255,210,120,0.45)', 'rgba(255,120,50,0.16)', 'rgba(255,90,40,0)'] },
        ];
        for (const b of blooms) {
            const g = ctx.createRadialGradient(b.x * W, b.y * H, 0, b.x * W, b.y * H, b.r * Math.max(W, H));
            g.addColorStop(0, b.stops[0]);
            g.addColorStop(0.45, b.stops[1]);
            g.addColorStop(1, b.stops[2]);
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, W, H);
        }
        ctx.globalCompositeOperation = 'source-over';
    }

    /** Dreamy iridescent prism haze framing the perimeter with crisp optical diamond glints. @private */
    _prism(ctx, W, H, t) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.translate(W / 2, H / 2);
        ctx.scale(W / 2, H / 2);
        const hue = 270 + Math.sin(t * 0.45) * 45;
        const g = ctx.createRadialGradient(0, 0, 0.62, 0, 0, 1.14);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.68, `hsla(${hue},95%,78%,0.22)`);
        g.addColorStop(0.88, `hsla(${(hue + 55) % 360},95%,80%,0.42)`);
        g.addColorStop(1, `hsla(${(hue + 115) % 360},95%,86%,0.65)`);
        ctx.fillStyle = g;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
        this._edgeTwinkles(ctx, W, H, t, ['@sparkle', '@sparkle-gold'], 18, 0.065);
    }

    /** Sleek glowing double neon tube around the picture. @private */
    _neon(ctx, W, H, t, preset) {
        const m = Math.min(W, H);
        const pad = m * 0.036, r = m * 0.04;
        const hues = preset.palette || [190, 315, 265];
        const g = ctx.createLinearGradient(0, 0, W, H);
        for (let k = 0; k <= 4; k++) {
            const hue = hues[k % hues.length] + Math.sin(t * 1.1 + k) * 14;
            g.addColorStop(k / 4, `hsl(${hue},100%,64%)`);
        }
        const flicker = 0.88 + 0.12 * Math.sin(t * 2.2);
        roundRectPath(ctx, pad, pad, W - pad * 2, H - pad * 2, r);
        ctx.strokeStyle = g;
        ctx.shadowColor = `hsla(${hues[1]},100%,65%,${flicker})`;
        ctx.globalAlpha = flicker;
        for (const [width, blur] of [[m * 0.015, m * 0.04], [m * 0.008, m * 0.016]]) {
            ctx.lineWidth = width;
            ctx.shadowBlur = blur;
            ctx.stroke();
        }
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 0.92;
        ctx.lineWidth = Math.max(1.2, m * 0.003);
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.stroke();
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

    // --- caption ---------------------------------------------------------

    /** @private */
    drawCaption(canvas, ctx) {
        const text = this.caption.trim();
        const { width: W, height: H } = canvas;
        const style = CAPTION_STYLES[this.captionStyle] || CAPTION_STYLES.script;
        const kind = this.border === 'custom' ? 'ring' : BORDER_PRESETS[this.border]?.kind;

        let y = H * 0.88, ink = '#ffffff', shadow = true, size = H * 0.075;
        if (kind === 'polaroid') { y = H * 0.915; ink = '#3a2f2f'; shadow = false; size = H * 0.08; }
        else if (kind === 'cinema') { y = H - Math.max(H * 0.105, (H - W / 2.39) / 2) / 2; size = H * 0.05; }
        else if (kind === 'film') { y = H * 0.82; }
        else if (kind === 'magazine') { y = H * 0.87; size = H * 0.068; }
        else if (kind === 'camcorder') { y = H * 0.80; size = H * 0.062; }

        ctx.save();
        ctx.font = `${style.weight}${Math.round(size)}px ${style.font}`;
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
