// @ts-check
/**
 * DecorationArt - hand-drawn vector pieces for the rain, the frames and the
 * stickers: rose and sakura petals, glossy hearts, bokeh light, sparkles,
 * snowflakes, bubbles, confetti ribbons and the rest.
 *
 * Drawn with paths and gradients rather than shipped as image files: nothing
 * to download, nothing to cache-bust, and each piece is rendered at whatever
 * size it is asked for, so a heart sticker half the frame wide is as sharp as
 * a petal the size of a thumbnail. Emoji are great, but they look like emoji;
 * these are what make a shower of petals look like petals.
 *
 * Each painter draws into a square of side `S`, centred, and is called once
 * per size by the sprite cache -- never per frame.
 *
 * A piece is named with a leading "@" ("@petal-rose") so it can travel in the
 * same glyph lists as emoji and be told apart at the one place it matters.
 */
import { registerSpritePainter } from '../../shared/utils/EmojiSprites.js';

/** @typedef {CanvasRenderingContext2D} Ctx */
/** @typedef {(ctx: Ctx, S: number) => void} Painter */

const TAU = Math.PI * 2;

/** @param {Ctx} ctx @param {number} cx @param {number} cy @param {number} r @param {string[]} stops */
function radial(ctx, cx, cy, r, stops) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
    return g;
}

// --- hearts ------------------------------------------------------------------

/** @param {Ctx} ctx @param {number} k */
function heartPath(ctx, k) {
    ctx.beginPath();
    ctx.moveTo(0, k * 0.8);
    ctx.bezierCurveTo(-k * 0.35, k * 0.5, -k * 1.15, k * 0.05, -k * 1.0, -k * 0.45);
    ctx.bezierCurveTo(-k * 0.88, -k * 0.98, -k * 0.2, -k * 1.05, 0, -k * 0.5);
    ctx.bezierCurveTo(k * 0.2, -k * 1.05, k * 0.88, -k * 0.98, k * 1.0, -k * 0.45);
    ctx.bezierCurveTo(k * 1.15, k * 0.05, k * 0.35, k * 0.5, 0, k * 0.8);
    ctx.closePath();
}

/** @param {string} light @param {string} mid @param {string} dark @param {string} glow @returns {Painter} */
function glossyHeart(light, mid, dark, glow) {
    return (ctx, S) => {
        const k = S * 0.36;
        ctx.translate(S / 2, S * 0.53);
        heartPath(ctx, k);
        const g = ctx.createRadialGradient(-k * 0.4, -k * 0.5, k * 0.05, 0, 0, k * 1.35);
        g.addColorStop(0, light);
        g.addColorStop(0.45, mid);
        g.addColorStop(1, dark);
        ctx.shadowColor = glow;
        ctx.shadowBlur = S * 0.07;
        ctx.fillStyle = g;
        ctx.fill();
        ctx.shadowBlur = 0;
        // The shine that makes it read as glossy rather than flat.
        ctx.beginPath();
        ctx.ellipse(-k * 0.52, -k * 0.48, k * 0.24, k * 0.12, -0.75, 0, TAU);
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(-k * 0.2, -k * 0.66, k * 0.05, 0, TAU);
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.fill();
    };
}

// --- petals ------------------------------------------------------------------

/** @param {Ctx} ctx @param {number} r @param {boolean} notched */
function petalPath(ctx, r, notched) {
    ctx.beginPath();
    ctx.moveTo(0, r);
    ctx.bezierCurveTo(-r * 0.55, r * 0.75, -r * 1.0, r * 0.1, -r * 0.82, -r * 0.42);
    if (notched) {
        ctx.bezierCurveTo(-r * 0.7, -r * 0.85, -r * 0.25, -r * 0.95, -r * 0.1, -r * 0.78);
        ctx.lineTo(0, -r * 0.6);
        ctx.lineTo(r * 0.1, -r * 0.78);
        ctx.bezierCurveTo(r * 0.25, -r * 0.95, r * 0.7, -r * 0.85, r * 0.82, -r * 0.42);
    } else {
        ctx.bezierCurveTo(-r * 0.68, -r * 0.92, -r * 0.2, -r * 1.02, r * 0.1, -r * 0.92);
        ctx.bezierCurveTo(r * 0.55, -r * 0.82, r * 0.95, -r * 0.6, r * 0.82, -r * 0.3);
    }
    ctx.bezierCurveTo(r * 1.0, r * 0.1, r * 0.55, r * 0.75, 0, r);
    ctx.closePath();
}

/** @param {string} base @param {string} mid @param {string} edge @param {boolean} notched @returns {Painter} */
function petal(base, mid, edge, notched) {
    return (ctx, S) => {
        const r = S * 0.4;
        ctx.translate(S / 2, S / 2);
        ctx.rotate(-0.35);
        petalPath(ctx, r, notched);
        const g = ctx.createLinearGradient(0, r, 0, -r);
        g.addColorStop(0, base);
        g.addColorStop(0.55, mid);
        g.addColorStop(1, edge);
        ctx.fillStyle = g;
        ctx.shadowColor = 'rgba(0,0,0,0.25)';
        ctx.shadowBlur = S * 0.03;
        ctx.shadowOffsetY = S * 0.01;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        // A curled, lit edge and a faint vein: what makes it a petal.
        ctx.save();
        ctx.clip();
        ctx.fillStyle = radial(ctx, -r * 0.3, -r * 0.55, r * 0.9,
            ['rgba(255,255,255,0.45)', 'rgba(255,255,255,0.08)', 'rgba(255,255,255,0)']);
        ctx.fillRect(-r * 1.2, -r * 1.2, r * 2.4, r * 2.4);
        ctx.restore();
        ctx.beginPath();
        ctx.moveTo(0, r * 0.9);
        ctx.quadraticCurveTo(r * 0.08, 0, -r * 0.02, -r * 0.55);
        ctx.strokeStyle = 'rgba(255,255,255,0.18)';
        ctx.lineWidth = S * 0.012;
        ctx.lineCap = 'round';
        ctx.stroke();
    };
}

/** @type {Painter} */
function autumnLeaf(ctx, S) {
    const r = S * 0.4;
    ctx.translate(S / 2, S / 2);
    ctx.rotate(0.5);
    ctx.beginPath();
    ctx.moveTo(0, r);
    ctx.bezierCurveTo(-r * 0.9, r * 0.4, -r * 0.8, -r * 0.6, 0, -r);
    ctx.bezierCurveTo(r * 0.8, -r * 0.6, r * 0.9, r * 0.4, 0, r);
    ctx.closePath();
    const g = ctx.createLinearGradient(-r, r, r, -r);
    g.addColorStop(0, '#9c2f0f');
    g.addColorStop(0.5, '#e8641c');
    g.addColorStop(1, '#ffc14d');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,30,5,0.55)';
    ctx.lineWidth = S * 0.015;
    ctx.beginPath();
    ctx.moveTo(0, r * 1.15);
    ctx.lineTo(0, -r * 0.85);
    for (let i = -2; i <= 2; i++) {
        if (!i) continue;
        const y = i * r * 0.28;
        ctx.moveTo(0, y + r * 0.2);
        ctx.lineTo(Math.sign(i) * r * 0.45, y - r * 0.05);
        ctx.moveTo(0, y + r * 0.2);
        ctx.lineTo(-Math.sign(i) * r * 0.45, y - r * 0.05);
    }
    ctx.stroke();
}

// --- light -------------------------------------------------------------------

/** @param {string} core @param {string} rim @returns {Painter} */
function bokeh(core, rim) {
    return (ctx, S) => {
        const r = S * 0.46;
        ctx.translate(S / 2, S / 2);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        ctx.fillStyle = radial(ctx, 0, 0, r, [core, core, rim, 'rgba(0,0,0,0)']);
        ctx.fill();
        // The slightly brighter edge a real out-of-focus highlight has.
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.8, 0, TAU);
        ctx.strokeStyle = rim;
        ctx.lineWidth = S * 0.03;
        ctx.globalAlpha = 0.6;
        ctx.stroke();
    };
}

/** @param {string} colour @param {string} glow @returns {Painter} */
function sparkle(colour, glow) {
    return (ctx, S) => {
        ctx.translate(S / 2, S / 2);
        ctx.fillStyle = radial(ctx, 0, 0, S * 0.45, [glow, 'rgba(0,0,0,0)']);
        ctx.fillRect(-S / 2, -S / 2, S, S);
        /** @param {number} R @param {number} w @param {number} rot */
        const star = (R, w, rot) => {
            ctx.save();
            ctx.rotate(rot);
            ctx.beginPath();
            ctx.moveTo(0, -R);
            ctx.quadraticCurveTo(w, -w, R, 0);
            ctx.quadraticCurveTo(w, w, 0, R);
            ctx.quadraticCurveTo(-w, w, -R, 0);
            ctx.quadraticCurveTo(-w, -w, 0, -R);
            ctx.fill();
            ctx.restore();
        };
        ctx.fillStyle = colour;
        ctx.shadowColor = colour;
        ctx.shadowBlur = S * 0.08;
        star(S * 0.44, S * 0.06, 0);
        ctx.globalAlpha = 0.7;
        star(S * 0.22, S * 0.04, Math.PI / 4);
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(0, 0, S * 0.06, 0, TAU);
        ctx.fillStyle = '#fff';
        ctx.fill();
    };
}

/** @type {Painter} */
function firefly(ctx, S) {
    ctx.translate(S / 2, S / 2);
    ctx.fillStyle = radial(ctx, 0, 0, S * 0.48,
        ['rgba(255,255,220,1)', 'rgba(250,240,120,0.85)', 'rgba(200,230,80,0.25)', 'rgba(0,0,0,0)']);
    ctx.fillRect(-S / 2, -S / 2, S, S);
}

// --- shapes ------------------------------------------------------------------

/** @type {Painter} */
function goldStar(ctx, S) {
    const R = S * 0.42, r = R * 0.45;
    ctx.translate(S / 2, S * 0.52);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5;
        const d = i % 2 ? r : R;
        ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    }
    ctx.closePath();
    const g = ctx.createLinearGradient(-R, -R, R, R);
    g.addColorStop(0, '#fff6c8');
    g.addColorStop(0.35, '#ffd54a');
    g.addColorStop(0.7, '#e09b12');
    g.addColorStop(1, '#a8650a');
    ctx.shadowColor = 'rgba(255,200,60,0.8)';
    ctx.shadowBlur = S * 0.08;
    ctx.fillStyle = g;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineJoin = 'round';
    ctx.lineWidth = S * 0.018;
    ctx.strokeStyle = 'rgba(255,250,220,0.8)';
    ctx.stroke();
}

/** @type {Painter} */
function snowflake(ctx, S) {
    const R = S * 0.42;
    ctx.translate(S / 2, S / 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineCap = 'round';
    ctx.lineWidth = S * 0.035;
    ctx.shadowColor = 'rgba(190,225,255,0.95)';
    ctx.shadowBlur = S * 0.06;
    for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate(i * Math.PI / 3);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -R);
        for (const [at, len] of [[0.45, 0.22], [0.72, 0.16]]) {
            ctx.moveTo(0, -R * at);
            ctx.lineTo(-R * len, -R * (at + len));
            ctx.moveTo(0, -R * at);
            ctx.lineTo(R * len, -R * (at + len));
        }
        ctx.stroke();
        ctx.restore();
    }
}

/** @type {Painter} */
function bubble(ctx, S) {
    const r = S * 0.44;
    ctx.translate(S / 2, S / 2);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fillStyle = radial(ctx, 0, 0, r,
        ['rgba(255,255,255,0.02)', 'rgba(200,230,255,0.06)', 'rgba(170,210,255,0.35)', 'rgba(255,255,255,0.7)']);
    ctx.fill();
    // An oil-film sheen around the rim.
    const g = ctx.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, 'rgba(255,120,200,0.55)');
    g.addColorStop(0.35, 'rgba(120,200,255,0.5)');
    g.addColorStop(0.7, 'rgba(160,255,190,0.45)');
    g.addColorStop(1, 'rgba(255,230,120,0.5)');
    ctx.lineWidth = S * 0.025;
    ctx.strokeStyle = g;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-r * 0.42, -r * 0.42, r * 0.22, r * 0.11, -0.8, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fill();
}

/** @param {string} a @param {string} b @returns {Painter} */
function ribbon(a, b) {
    return (ctx, S) => {
        ctx.translate(S / 2, S / 2);
        ctx.rotate(0.3);
        const w = S * 0.22, h = S * 0.62;
        const g = ctx.createLinearGradient(-w, 0, w, 0);
        g.addColorStop(0, b);
        g.addColorStop(0.45, a);
        g.addColorStop(0.55, '#ffffff');
        g.addColorStop(0.7, a);
        g.addColorStop(1, b);
        ctx.fillStyle = g;
        ctx.beginPath();
        // A slight curl, so it tumbles like paper rather than a tile.
        ctx.moveTo(-w / 2, -h / 2);
        ctx.quadraticCurveTo(0, -h / 2 - S * 0.05, w / 2, -h / 2);
        ctx.quadraticCurveTo(w / 2 + S * 0.06, 0, w / 2, h / 2);
        ctx.quadraticCurveTo(0, h / 2 + S * 0.05, -w / 2, h / 2);
        ctx.quadraticCurveTo(-w / 2 + S * 0.06, 0, -w / 2, -h / 2);
        ctx.fill();
    };
}

/** @type {Painter} */
function raindrop(ctx, S) {
    ctx.translate(S / 2, 0);
    const g = ctx.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, 'rgba(210,225,255,0)');
    g.addColorStop(0.7, 'rgba(215,230,255,0.45)');
    g.addColorStop(1, 'rgba(240,248,255,0.95)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-S * 0.025, 0);
    ctx.lineTo(S * 0.025, 0);
    ctx.lineTo(S * 0.05, S * 0.96);
    ctx.arc(0, S * 0.96, S * 0.05, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
}

/** Every piece, by name. Labels are for the sticker grid. */
export const ART = {
    '@heart-red': { label: 'Glossy red heart', paint: glossyHeart('#ff8a9c', '#ff1744', '#9e0022', 'rgba(255,40,80,0.6)') },
    '@heart-pink': { label: 'Glossy pink heart', paint: glossyHeart('#ffd1e3', '#ff5fa2', '#c2185b', 'rgba(255,95,162,0.6)') },
    '@heart-gold': { label: 'Gold heart', paint: glossyHeart('#fff7d1', '#ffcc33', '#a86b00', 'rgba(255,200,60,0.6)') },
    '@heart-lilac': { label: 'Lilac heart', paint: glossyHeart('#f1e2ff', '#b678ff', '#6a1fbf', 'rgba(182,120,255,0.6)') },
    '@petal-rose': { label: 'Rose petal', paint: petal('#6d0016', '#c2102e', '#ff4d6a', false) },
    '@petal-rose2': { label: 'Rose petal', paint: petal('#8a0a24', '#e0284a', '#ff8095', false) },
    '@petal-sakura': { label: 'Sakura petal', paint: petal('#f58cb0', '#ffc2d6', '#fff0f5', true) },
    '@petal-white': { label: 'White petal', paint: petal('#e9dcd6', '#fff8f3', '#ffffff', true) },
    '@leaf-autumn': { label: 'Autumn leaf', paint: autumnLeaf },
    '@bokeh-gold': { label: 'Gold light', paint: bokeh('rgba(255,214,120,0.55)', 'rgba(255,190,90,0.7)') },
    '@bokeh-pink': { label: 'Pink light', paint: bokeh('rgba(255,150,200,0.5)', 'rgba(255,110,180,0.7)') },
    '@bokeh-warm': { label: 'Warm light', paint: bokeh('rgba(255,240,210,0.5)', 'rgba(255,225,180,0.65)') },
    '@sparkle': { label: 'Sparkle', paint: sparkle('#ffffff', 'rgba(200,225,255,0.55)') },
    '@sparkle-gold': { label: 'Gold sparkle', paint: sparkle('#ffe9a8', 'rgba(255,200,80,0.55)') },
    '@sparkle-pink': { label: 'Pink sparkle', paint: sparkle('#ffd6ec', 'rgba(255,120,190,0.55)') },
    '@firefly': { label: 'Firefly', paint: firefly },
    '@star-gold': { label: 'Gold star', paint: goldStar },
    '@snowflake': { label: 'Snowflake', paint: snowflake },
    '@bubble': { label: 'Bubble', paint: bubble },
    '@confetti-gold': { label: 'Gold confetti', paint: ribbon('#ffd54a', '#b07a0c') },
    '@confetti-pink': { label: 'Pink confetti', paint: ribbon('#ff7eb6', '#b3245f') },
    '@confetti-teal': { label: 'Teal confetti', paint: ribbon('#5ee6d0', '#138a78') },
    '@confetti-lilac': { label: 'Lilac confetti', paint: ribbon('#c7a3ff', '#6c3fc1') },
    '@raindrop': { label: 'Raindrop', paint: raindrop },
};

/** The pieces offered as stickers (the rest are only good in a crowd). */
export const ART_STICKERS = [
    '@heart-red', '@heart-pink', '@heart-gold', '@heart-lilac', '@star-gold', '@sparkle-gold',
    '@sparkle-pink', '@petal-rose', '@petal-sakura', '@snowflake', '@bubble', '@bokeh-pink',
];

/**
 * Render one piece into a fresh square canvas.
 * @param {string} key - a key of ART
 * @param {number} size - side in pixels
 * @returns {HTMLCanvasElement}
 */
export function renderArt(key, size) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    ART[/** @type {keyof typeof ART} */ (key)]?.paint(ctx, size);
    return canvas;
}

/** A data: URL for a piece, for showing one in a button. Cached. */
const previews = new Map();
/** @param {string} key @param {number} [size] */
export function artPreviewUrl(key, size = 64) {
    const id = `${key}@${size}`;
    if (!previews.has(id)) {
        try { previews.set(id, renderArt(key, size).toDataURL()); } catch { previews.set(id, ''); }
    }
    return previews.get(id);
}

for (const [key, art] of Object.entries(ART)) registerSpritePainter(key, art.paint);
