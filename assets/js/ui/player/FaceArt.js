// @ts-check
/**
 * FaceArt - the props that sit on faces: crowns, halos, ears, glasses...
 *
 * Each prop is drawn in the face's own frame (FaceGeometry): origin between
 * the eyes, 100 units from eye to eye, y down the face. So "a crown 230
 * wide, its band 175 above the eyes" is right for every face, and the
 * caller only sets up the transform.
 *
 * The drawings are vector, like DecorationArt's, but rendered into their own
 * cache at the size the face needs (up to SPRITE_MAX pixels): a crown on a
 * face filling a 4K frame is several hundred pixels wide, and the shared
 * sprite cache's 160 px would show as blur. Each sprite is drawn once per
 * size bucket and blitted after that; nothing with a shadow or a gradient
 * is drawn per frame.
 */
import { emojiImage, emojiImageUrl, onEmojiImage, splitEmoji } from '../../shared/utils/EmojiImages.js';

/** @typedef {CanvasRenderingContext2D} Ctx */
/** @typedef {(ctx: Ctx, S: number) => void} Painter */

const TAU = Math.PI * 2;
const SPRITE_MAX = 512;
const SPRITE_MIN = 64;
const EMOJI_FONT = '"Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';

/** @param {Ctx} ctx @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 @param {string[]} stops */
function linear(ctx, x0, y0, x1, y1, stops) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
    return g;
}

/** @param {Ctx} ctx @param {number} cx @param {number} cy @param {number} r @param {string[]} stops */
function radial(ctx, cx, cy, r, stops) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
    return g;
}

/** A glossy ball: a gem, a pearl, a nose. @param {Ctx} ctx */
function ball(ctx, x, y, r, light, mid, dark) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
    g.addColorStop(0, light);
    g.addColorStop(0.5, mid);
    g.addColorStop(1, dark);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x - r * 0.35, y - r * 0.42, r * 0.3, r * 0.18, -0.5, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fill();
}

// --- painters (each into a square of side S, centred) ------------------------

/** @type {Painter} */
function crown(ctx, S) {
    ctx.translate(S / 2, S / 2);
    const w = S * 0.43, base = S * 0.2, valley = -S * 0.02;
    const tipOuter = -S * 0.2, tipMid = -S * 0.27, tipTop = -S * 0.34;
    const xs = [-0.95, -0.72, -0.48, -0.24, 0, 0.24, 0.48, 0.72, 0.95].map(f => f * w);
    const ys = [tipOuter, valley, tipMid, valley, tipTop, valley, tipMid, valley, tipOuter];
    ctx.beginPath();
    ctx.moveTo(-w, base);
    xs.forEach((x, i) => ctx.lineTo(x, ys[i]));
    ctx.lineTo(w, base);
    ctx.quadraticCurveTo(0, base + S * 0.05, -w, base);
    ctx.closePath();
    ctx.shadowColor = 'rgba(255,190,40,0.65)';
    ctx.shadowBlur = S * 0.06;
    ctx.fillStyle = linear(ctx, 0, tipTop, 0, base, ['#fff6c4', '#ffd54a', '#f0a91a', '#a86b00']);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineJoin = 'round';
    ctx.lineWidth = S * 0.012;
    ctx.strokeStyle = '#8a5a00';
    ctx.stroke();
    // Facets: a lighter face on the left of each point.
    ctx.fillStyle = 'rgba(255,255,230,0.28)';
    for (let i = 0; i < 9; i += 2) {
        ctx.beginPath();
        ctx.moveTo(xs[i], ys[i]);
        ctx.lineTo(xs[i] - S * 0.04, base - S * 0.1);
        ctx.lineTo(xs[i] + S * 0.01, base - S * 0.1);
        ctx.closePath();
        ctx.fill();
    }
    // The band.
    const bandTop = base - S * 0.11;
    ctx.beginPath();
    ctx.moveTo(-w, bandTop);
    ctx.quadraticCurveTo(0, bandTop + S * 0.05, w, bandTop);
    ctx.lineTo(w, base);
    ctx.quadraticCurveTo(0, base + S * 0.05, -w, base);
    ctx.closePath();
    ctx.fillStyle = linear(ctx, 0, bandTop, 0, base, ['#ffe680', '#e8a317', '#9a6200']);
    ctx.fill();
    ctx.stroke();
    // Jewels on the band, pearls on the points.
    const gems = [['#ff9aa8', '#e0102f', '#6d0016'], ['#9fd8ff', '#1e74d6', '#0b2f66'], ['#b5ffcf', '#18a957', '#07502a']];
    [-0.62, 0, 0.62].forEach((f, i) => {
        const g = gems[i === 1 ? 0 : i === 0 ? 1 : 2];
        ball(ctx, f * w, bandTop + S * 0.065 + (f === 0 ? S * 0.012 : 0), S * (f === 0 ? 0.045 : 0.034), g[0], g[1], g[2]);
    });
    for (let i = 0; i < 9; i += 2) ball(ctx, xs[i], ys[i] - S * 0.02, S * 0.028, '#ffffff', '#f2ece4', '#b8ad9e');
}

/** @type {Painter} */
function halo(ctx, S) {
    ctx.translate(S / 2, S / 2);
    const rx = S * 0.4, ry = S * 0.12;
    ctx.lineWidth = S * 0.055;
    ctx.shadowColor = 'rgba(255,220,120,0.95)';
    ctx.shadowBlur = S * 0.08;
    ctx.strokeStyle = linear(ctx, -rx, 0, rx, 0, ['#ffd24a', '#fff4c2', '#ffcf3d', '#fff4c2', '#ffd24a']);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.lineWidth = S * 0.012;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.ellipse(0, -S * 0.008, rx, ry, 0, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
}

/** One horn, the left one; the right is this mirrored. @type {Painter} */
function horn(ctx, S) {
    ctx.translate(S / 2, S / 2);
    ctx.beginPath();
    ctx.moveTo(-S * 0.17, S * 0.38);
    ctx.bezierCurveTo(-S * 0.24, S * 0.02, -S * 0.12, -S * 0.3, -S * 0.3, -S * 0.44);
    ctx.bezierCurveTo(S * 0.02, -S * 0.3, S * 0.2, S * 0.02, S * 0.17, S * 0.38);
    ctx.quadraticCurveTo(0, S * 0.45, -S * 0.17, S * 0.38);
    ctx.closePath();
    ctx.shadowColor = 'rgba(255,40,40,0.55)';
    ctx.shadowBlur = S * 0.06;
    ctx.fillStyle = linear(ctx, -S * 0.2, -S * 0.4, S * 0.2, S * 0.4, ['#ff8a80', '#e01b1b', '#8e0000']);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = S * 0.018;
    ctx.strokeStyle = '#5c0000';
    ctx.stroke();
    // Ridges.
    ctx.strokeStyle = 'rgba(90,0,0,0.45)';
    ctx.lineWidth = S * 0.012;
    for (const y of [0.22, 0.06, -0.1]) {
        ctx.beginPath();
        ctx.moveTo(-S * 0.17, S * y);
        ctx.quadraticCurveTo(0, S * (y + 0.05), S * 0.14, S * (y - 0.02));
        ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,220,220,0.6)';
    ctx.lineWidth = S * 0.02;
    ctx.beginPath();
    ctx.moveTo(-S * 0.12, S * 0.3);
    ctx.bezierCurveTo(-S * 0.16, S * 0.05, -S * 0.1, -S * 0.2, -S * 0.22, -S * 0.34);
    ctx.stroke();
}

/** The left ear; the right is this mirrored. @param {string} outer @param {string} inner @returns {Painter} */
function catEar(outer, inner) {
    return (ctx, S) => {
        ctx.translate(S / 2, S / 2);
        const tri = (/** @type {number} */ k) => {
            ctx.beginPath();
            ctx.moveTo(-S * 0.36 * k, S * 0.36 * k);
            ctx.quadraticCurveTo(-S * 0.25 * k, -S * 0.2 * k, -S * 0.04 * k, -S * 0.42 * k);
            ctx.quadraticCurveTo(S * 0.06 * k, -S * 0.44 * k, S * 0.12 * k, -S * 0.32 * k);
            ctx.quadraticCurveTo(S * 0.3 * k, -S * 0.02 * k, S * 0.36 * k, S * 0.36 * k);
            ctx.quadraticCurveTo(0, S * 0.3 * k, -S * 0.36 * k, S * 0.36 * k);
            ctx.closePath();
        };
        tri(1);
        ctx.shadowColor = 'rgba(0,0,0,0.35)';
        ctx.shadowBlur = S * 0.04;
        ctx.fillStyle = outer;
        ctx.fill();
        ctx.shadowBlur = 0;
        // A soft rim, so a dark ear still reads against dark hair.
        ctx.lineWidth = S * 0.02;
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.stroke();
        ctx.save();
        ctx.translate(S * 0.01, S * 0.06);
        tri(0.62);
        ctx.fillStyle = radial(ctx, 0, S * 0.05, S * 0.3, ['#ffd1e3', inner, '#e2689a']);
        ctx.fill();
        ctx.restore();
    };
}

/** @type {Painter} */
function bunnyEar(ctx, S) {
    ctx.translate(S / 2, S / 2);
    ctx.beginPath();
    ctx.ellipse(0, 0, S * 0.15, S * 0.46, 0, 0, TAU);
    ctx.shadowColor = 'rgba(0,0,0,0.3)';
    ctx.shadowBlur = S * 0.04;
    ctx.fillStyle = linear(ctx, -S * 0.15, 0, S * 0.15, 0, ['#e9e4e8', '#ffffff', '#f1edf0']);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = S * 0.01;
    ctx.strokeStyle = 'rgba(160,150,160,0.6)';
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, S * 0.03, S * 0.08, S * 0.36, 0, 0, TAU);
    ctx.fillStyle = linear(ctx, 0, -S * 0.36, 0, S * 0.4, ['#ffc6d8', '#ff9bbd', '#ffb3cb']);
    ctx.fill();
}

/** @type {Painter} */
function partyHat(ctx, S) {
    ctx.translate(S / 2, S / 2);
    const apex = { x: 0, y: -S * 0.36 }, bl = { x: -S * 0.3, y: S * 0.36 }, br = { x: S * 0.3, y: S * 0.36 };
    const cone = () => {
        ctx.beginPath();
        ctx.moveTo(apex.x, apex.y);
        ctx.lineTo(br.x, br.y);
        ctx.quadraticCurveTo(0, S * 0.45, bl.x, bl.y);
        ctx.closePath();
    };
    cone();
    ctx.shadowColor = 'rgba(0,0,0,0.3)';
    ctx.shadowBlur = S * 0.04;
    ctx.fillStyle = '#ff5fa2';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.save();
    cone();
    ctx.clip();
    const colours = ['#36d6c3', '#ffd54a', '#ff5fa2', '#8f6bff'];
    for (let i = -6; i < 8; i++) {
        ctx.beginPath();
        const y = i * S * 0.12;
        ctx.moveTo(-S, y + S * 0.3);
        ctx.lineTo(S, y - S * 0.3);
        ctx.lineTo(S, y - S * 0.24);
        ctx.lineTo(-S, y + S * 0.36);
        ctx.closePath();
        ctx.fillStyle = colours[(i + 8) % colours.length];
        ctx.fill();
    }
    ctx.fillStyle = linear(ctx, -S * 0.3, 0, S * 0.3, 0, ['rgba(0,0,0,0.25)', 'rgba(255,255,255,0.15)', 'rgba(0,0,0,0.3)']);
    ctx.fillRect(-S, -S, S * 2, S * 2);
    ctx.restore();
    // The trim and the pompom.
    ctx.lineWidth = S * 0.045;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(bl.x, bl.y);
    ctx.quadraticCurveTo(0, S * 0.45, br.x, br.y);
    ctx.stroke();
    for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU;
        ball(ctx, Math.cos(a) * S * 0.04, apex.y + Math.sin(a) * S * 0.04, S * 0.05, '#fffbe0', '#ffd54a', '#d18e00');
    }
    ball(ctx, 0, apex.y, S * 0.055, '#fffbe0', '#ffd54a', '#d18e00');
}

/** @type {Painter} */
function shades(ctx, S) {
    ctx.translate(S / 2, S / 2);
    const lens = (/** @type {number} */ cx) => {
        ctx.beginPath();
        ctx.moveTo(cx - S * 0.2, -S * 0.1);
        ctx.lineTo(cx + S * 0.2, -S * 0.1);
        ctx.quadraticCurveTo(cx + S * 0.21, S * 0.04, cx + S * 0.12, S * 0.12);
        ctx.quadraticCurveTo(cx, S * 0.17, cx - S * 0.12, S * 0.12);
        ctx.quadraticCurveTo(cx - S * 0.21, S * 0.04, cx - S * 0.2, -S * 0.1);
        ctx.closePath();
    };
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = S * 0.03;
    for (const cx of [-S * 0.24, S * 0.24]) {
        lens(cx);
        ctx.fillStyle = linear(ctx, cx - S * 0.2, -S * 0.1, cx + S * 0.15, S * 0.15, ['#3a3a48', '#0b0b12', '#1d1d2a']);
        ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.lineWidth = S * 0.022;
    ctx.strokeStyle = '#05050a';
    for (const cx of [-S * 0.24, S * 0.24]) { lens(cx); ctx.stroke(); }
    // Bridge and the top bar.
    ctx.beginPath();
    ctx.moveTo(-S * 0.46, -S * 0.1);
    ctx.lineTo(S * 0.46, -S * 0.1);
    ctx.lineWidth = S * 0.03;
    ctx.stroke();
    // Glare.
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = S * 0.018;
    ctx.lineCap = 'round';
    for (const cx of [-S * 0.24, S * 0.24]) {
        ctx.beginPath();
        ctx.moveTo(cx - S * 0.12, S * 0.04);
        ctx.lineTo(cx - S * 0.04, -S * 0.05);
        ctx.moveTo(cx - S * 0.06, S * 0.07);
        ctx.lineTo(cx + S * 0.0, S * 0.0);
        ctx.stroke();
    }
}

/** @type {Painter} */
function moustache(ctx, S) {
    ctx.translate(S / 2, S / 2);
    const half = () => {
        ctx.beginPath();
        ctx.moveTo(0, -S * 0.06);
        ctx.bezierCurveTo(S * 0.1, -S * 0.15, S * 0.24, -S * 0.12, S * 0.32, -S * 0.04);
        ctx.bezierCurveTo(S * 0.38, S * 0.0, S * 0.44, -S * 0.04, S * 0.45, -S * 0.12);
        ctx.bezierCurveTo(S * 0.5, -S * 0.02, S * 0.42, S * 0.08, S * 0.32, S * 0.06);
        ctx.bezierCurveTo(S * 0.2, S * 0.05, S * 0.1, S * 0.08, 0, S * 0.03);
        ctx.closePath();
    };
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = S * 0.02;
    for (const flip of [1, -1]) {
        ctx.save();
        ctx.scale(flip, 1);
        half();
        ctx.fillStyle = linear(ctx, 0, -S * 0.12, 0, S * 0.08, ['#6b4426', '#3b2414', '#1f120a']);
        ctx.fill();
        ctx.restore();
    }
    ctx.shadowBlur = 0;
}

/** @type {Painter} */
function clownNose(ctx, S) {
    ctx.translate(S / 2, S / 2);
    ctx.shadowColor = 'rgba(120,0,0,0.5)';
    ctx.shadowBlur = S * 0.08;
    ball(ctx, 0, 0, S * 0.4, '#ff9a9a', '#ef1d1d', '#8a0000');
    ctx.shadowBlur = 0;
}

/** @type {Painter} */
function heart(ctx, S) {
    const k = S * 0.36;
    ctx.translate(S / 2, S * 0.53);
    ctx.beginPath();
    ctx.moveTo(0, k * 0.8);
    ctx.bezierCurveTo(-k * 0.35, k * 0.5, -k * 1.15, k * 0.05, -k * 1.0, -k * 0.45);
    ctx.bezierCurveTo(-k * 0.88, -k * 0.98, -k * 0.2, -k * 1.05, 0, -k * 0.5);
    ctx.bezierCurveTo(k * 0.2, -k * 1.05, k * 0.88, -k * 0.98, k * 1.0, -k * 0.45);
    ctx.bezierCurveTo(k * 1.15, k * 0.05, k * 0.35, k * 0.5, 0, k * 0.8);
    ctx.closePath();
    ctx.shadowColor = 'rgba(255,40,80,0.6)';
    ctx.shadowBlur = S * 0.07;
    ctx.fillStyle = radial(ctx, -k * 0.4, -k * 0.5, k * 1.5, ['#ff8a9c', '#ff1744', '#9e0022']);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.ellipse(-k * 0.45, -k * 0.45, k * 0.25, k * 0.14, -0.6, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fill();
}

/** @type {Painter} */
function star(ctx, S) {
    const R = S * 0.42, r = R * 0.45;
    ctx.translate(S / 2, S * 0.52);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5;
        const d = i % 2 ? r : R;
        ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    }
    ctx.closePath();
    ctx.shadowColor = 'rgba(255,200,60,0.8)';
    ctx.shadowBlur = S * 0.08;
    ctx.fillStyle = linear(ctx, -R, -R, R, R, ['#fff6c8', '#ffd54a', '#e09b12', '#a8650a']);
    ctx.fill();
    ctx.shadowBlur = 0;
}

/** @type {Painter} */
function blush(ctx, S) {
    ctx.translate(S / 2, S / 2);
    ctx.fillStyle = radial(ctx, 0, 0, S * 0.48, ['rgba(255,105,140,0.55)', 'rgba(255,120,150,0.3)', 'rgba(255,140,160,0)']);
    ctx.beginPath();
    ctx.ellipse(0, 0, S * 0.48, S * 0.34, 0, 0, TAU);
    ctx.fill();
}

/** @type {Record<string, Painter>} */
const PAINTERS = {
    crown, halo, horn, bunnyEar, partyHat, shades, moustache, clownNose, heart, star, blush,
    catEar: catEar('#2e2a2b', '#ff9ec2'),
};

// --- the sprite cache ----------------------------------------------------------

/** @type {Map<string, HTMLCanvasElement>} */
const cache = new Map();
const CACHE_MAX = 48;
/** The emoji sprites, and how each was drawn, to redraw them when their picture lands. */
/** @type {Map<string, {key: string, size: number, url: string|null, picture: boolean}>} */
const fromFont = new Map();
onEmojiImage(() => {
    for (const [id, e] of [...fromFont]) {
        const url = emojiImageUrl(e.key, e.size);
        if (url !== e.url || (!e.picture && url && emojiImage(e.key, e.size))) {
            cache.delete(id);
            fromFont.delete(id);
        }
    }
});

/**
 * A square sprite of a painter (or an emoji) at least `px` pixels wide.
 * @param {string} key - a painter's name, or an emoji
 * @param {number} px
 * @returns {HTMLCanvasElement|null}
 */
export function sprite(key, px) {
    let size = SPRITE_MIN;
    while (size < px && size < SPRITE_MAX) size *= 2;
    const id = `${key}@${size}`;
    const hit = cache.get(id);
    if (hit) {
        cache.delete(id);
        cache.set(id, hit);   // most recently used last
        return hit;
    }
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const paint = PAINTERS[key];
    const picture = paint ? null : emojiImage(key, size);
    try {
        if (paint) paint(ctx, size);
        else if (picture) {
            const side = size * 0.9;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(picture, (size - side) / 2, (size - side) / 2, side, side);
        } else {
            ctx.font = `${Math.round(size * 0.82)}px ${EMOJI_FONT}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(splitEmoji(key).char, size / 2, size * 0.54);
        }
    } catch { /* a painter's mistake leaves a blank sprite, not a broken frame */ }
    cache.set(id, canvas);
    if (!paint) fromFont.set(id, { key, size, url: emojiImageUrl(key, size), picture: !!picture });
    if (cache.size > CACHE_MAX) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) { cache.delete(oldest); fromFont.delete(oldest); }
    }
    return canvas;
}

/** A data: URL of a sprite, for the panel's buttons. @param {string} key @param {number} [px] */
export function propPreviewUrl(key, px = 96) {
    try { return sprite(key, px)?.toDataURL() || ''; } catch { return ''; }
}

// --- the props -----------------------------------------------------------------

/**
 * What a prop's draw is handed. `put` draws a sprite centred at (x, y) in
 * the face's frame, `w` units wide.
 * @typedef {Object} PropKit
 * @property {(key: string, x: number, y: number, w: number, opts?: {rot?: number, alpha?: number, flip?: boolean, h?: number}) => void} put
 * @property {number} t - seconds, for the props that move
 * @property {{x: number, y: number}} nose
 * @property {{x: number, y: number}} mouth
 * @property {number} seed - differs per face, so two crowns do not bob in step
 */

/**
 * @typedef {Object} FaceProp
 * @property {'head'|'eyes'|'face'} slot
 * @property {string} label
 * @property {string} icon - painter or emoji for the button
 * @property {(kit: PropKit) => void} draw
 */

const FLOWERS = ['🌸', '🌼', '🌺', '🌷', '🌸', '🌺', '🌼'];

/** @type {Record<string, FaceProp>} */
export const FACE_PROPS = {
    crown: {
        slot: 'head', label: 'Crown', icon: 'crown',
        draw: ({ put }) => put('crown', 0, -232, 250),
    },
    flowers: {
        slot: 'head', label: 'Flower crown', icon: '🌸',
        draw: ({ put, t, seed }) => {
            // Along the hairline: an arch, highest in the middle.
            const n = FLOWERS.length;
            for (let i = 0; i < n; i++) {
                const u = (i / (n - 1)) * 2 - 1;    // -1 left .. 1 right
                const x = u * 135;
                const y = -150 - 42 * (1 - u * u);
                const bob = Math.sin(t * 2 + i + seed) * 3;
                if (i % 2 === 0) put('🌿', x + u * 14, y + 16, 48, { rot: u * 1.1 });
                put(FLOWERS[i], x, y + bob, i % 2 ? 58 : 68, { rot: u * 0.5 });
            }
        },
    },
    halo: {
        slot: 'head', label: 'Halo', icon: 'halo',
        draw: ({ put, t, seed }) => put('halo', 0, -240 + Math.sin(t * 1.8 + seed) * 7, 240),
    },
    horns: {
        slot: 'head', label: 'Devil horns', icon: 'horn',
        draw: ({ put }) => {
            put('horn', -80, -175, 120, { rot: -0.2 });
            put('horn', 80, -175, 120, { rot: 0.2, flip: true });
        },
    },
    cat: {
        slot: 'head', label: 'Cat ears', icon: 'catEar',
        draw: ({ put }) => {
            put('catEar', -95, -190, 130, { rot: -0.32 });
            put('catEar', 95, -190, 130, { rot: 0.32, flip: true });
        },
    },
    bunny: {
        slot: 'head', label: 'Bunny ears', icon: 'bunnyEar',
        draw: ({ put, t, seed }) => {
            const sway = Math.sin(t * 2.2 + seed) * 0.06;
            put('bunnyEar', -48, -300, 250, { rot: -0.2 + sway });
            put('bunnyEar', 48, -300, 250, { rot: 0.24 + sway * 1.3, flip: true });
        },
    },
    party: {
        slot: 'head', label: 'Party hat', icon: 'partyHat',
        draw: ({ put }) => put('partyHat', 25, -250, 200, { rot: 0.2 }),
    },
    fire: {
        slot: 'head', label: 'On fire', icon: '🔥',
        draw: ({ put, t, seed }) => {
            const flames = [[-95, 70], [-50, 95], [0, 120], [50, 95], [95, 70], [-25, 80], [28, 82]];
            flames.forEach(([x, w], i) => {
                const flick = Math.sin(t * (9 + i) + seed * 3 + i * 1.7);
                const lift = (Math.sin(t * 5 + i * 2.3 + seed) + 1) * 6;
                put('🔥', x + flick * 3, -165 - w * 0.45 - lift, w * (1 + flick * 0.06), { rot: flick * 0.05 });
            });
        },
    },
    hearts: {
        slot: 'head', label: 'Love orbit', icon: 'heart',
        draw: ({ put, t, seed }) => orbit(put, t + seed, 'heart', 6, 72),
    },
    stars: {
        slot: 'head', label: 'Dizzy stars', icon: 'star',
        draw: ({ put, t, seed }) => orbit(put, t * 1.4 + seed, 'star', 5, 64),
    },

    shades: {
        slot: 'eyes', label: 'Shades', icon: 'shades',
        draw: ({ put }) => put('shades', 0, 6, 255),
    },
    heartEyes: {
        slot: 'eyes', label: 'Heart eyes', icon: 'heart',
        draw: ({ put, t, seed }) => {
            const beat = 1 + Math.max(0, Math.sin(t * 6 + seed)) * 0.15;
            put('heart', -50, 2, 78 * beat);
            put('heart', 50, 2, 78 * beat);
        },
    },
    starEyes: {
        slot: 'eyes', label: 'Star eyes', icon: 'star',
        draw: ({ put, t }) => {
            put('star', -50, 2, 80, { rot: t * 0.8 });
            put('star', 50, 2, 80, { rot: -t * 0.8 });
        },
    },

    blush: {
        slot: 'face', label: 'Blush', icon: 'blush',
        draw: ({ put }) => {
            put('blush', -78, 72, 95);
            put('blush', 78, 72, 95);
        },
    },
    moustache: {
        slot: 'face', label: 'Moustache', icon: 'moustache',
        draw: ({ put, nose, mouth }) => put('moustache', (nose.x + mouth.x) / 2, nose.y + (mouth.y - nose.y) * 0.55, 165),
    },
    clown: {
        slot: 'face', label: 'Clown nose', icon: 'clownNose',
        draw: ({ put, nose }) => put('clownNose', nose.x, nose.y - 4, 62),
    },
    kiss: {
        slot: 'face', label: 'Kiss mark', icon: '💋',
        draw: ({ put }) => put('💋', 82, 78, 58, { rot: -0.25 }),
    },
};

/**
 * Pieces circling the head on a tilted ring; the near half larger and
 * brighter than the far half, so it reads as round.
 * @param {PropKit['put']} put @param {number} t @param {string} key @param {number} n @param {number} w
 */
function orbit(put, t, key, n, w) {
    for (let i = 0; i < n; i++) {
        const a = t * 1.6 + (i / n) * TAU;
        const depth = (Math.sin(a) + 1) / 2;   // 0 far, 1 near
        put(key, Math.cos(a) * 155, -175 + Math.sin(a) * 38, w * (0.65 + 0.45 * depth), { alpha: 0.55 + 0.45 * depth });
    }
}

/** The slots, in the order the panel shows them. */
export const FACE_SLOTS = /** @type {const} */ ({
    head: { label: '👑 On the head' },
    eyes: { label: '👀 On the eyes' },
    face: { label: '😊 On the face' },
});
