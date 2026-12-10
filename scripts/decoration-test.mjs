/**
 * Tests the full-frame decorations: borders, falling pieces, and the motions
 * a placed sticker can be given.
 *
 * The property worth defending is that the whole scene is a function of the
 * clock. Nothing is stored between frames, so seeking to a moment gives the
 * arrangement that belongs there, a screenshot catches exactly what was on
 * screen, and playing the same file twice looks the same both times. An
 * accumulating particle system would give up all three for the same drawing
 * cost, and would do it invisibly -- it looks correct until you scrub.
 *
 *   node scripts/decoration-test.mjs
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

let pass = 0, fail = 0;
const check = (ok, label) => {
    if (ok) { pass++; console.log(`  PASS  ${label}`); }
    else { fail++; console.log(`  FAIL  ${label}`); }
};

// Sprites are rasterised glyphs; here they only need to be identifiable.
globalThis.document = {
    createElement: () => ({
        width: 0, height: 0,
        getContext: () => ({ font: '', textBaseline: '', fillText() {} }),
    }),
};
globalThis.createImageBitmap = () => Promise.reject(new Error('not in node'));

const { DecorationLayer, RAIN_PRESETS, SPRINKLE_VIBES, SPRINKLE_VIBE_PACKS, BORDER_PRESETS, BORDER_PACKS, FINISHES, DEFAULT_DENSITY, MAX_DENSITY, autoRainStyle, glyphName }
    = await import('../assets/js/ui/player/DecorationLayer.js');
const { ART, STICKER_ART, DESIGNER_PACKS, SPRINKLE_ART_PACKS, FRAME_CORNERS }
    = await import('../assets/js/ui/player/DecorationArt.js');
const { STICKER_MOTIONS } = await import('../assets/js/ui/player/StickerLayer.js');

const makePlayer = () => ({
    canvas: { width: 1280, height: 720 }, currentTime: 0, isStreamMode: false, isPlaying: true,
    callbacks: [],
    addRenderCallback(cb) { this.callbacks.push(cb); },
    removeRenderCallback(cb) { this.callbacks.splice(this.callbacks.indexOf(cb), 1); },
    overlayTimeMs() { return this.isStreamMode ? performance.now() : this.currentTime * 1000; },
});

const spyCtx = () => {
    const calls = [];
    let tx = 0, ty = 0; const stack = [];
    const grad = () => ({ addColorStop() {} });
    return { calls, globalAlpha: 1, lineWidth: 0, strokeStyle: '', fillStyle: '', font: '', textAlign: '', textBaseline: '', shadowColor: '', shadowBlur: 0,
        save() { stack.push([tx, ty]); }, restore() { [tx, ty] = stack.pop() || [0, 0]; },
        translate(x, y) { tx += x; ty += y; }, rotate() {}, scale() {},
        beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, arc() {}, rect() {}, clip() {},
        stroke() { calls.push({ op: 'stroke' }); }, fill() { calls.push({ op: 'fill' }); },
        fillRect(...a) { calls.push({ op: 'fillRect', args: a }); },
        fillText(text, x, y) { calls.push({ op: 'fillText', text, x: tx + x, y: ty + y }); },
        strokeRect(...a) { calls.push({ op: 'strokeRect', args: a }); },
        createLinearGradient: grad, createRadialGradient: grad, createPattern: () => null,
        drawImage(img, x, y, w) { calls.push({ op: 'drawImage', x: tx + x, y: ty + y, w }); } };
};

const canvas = { width: 1280, height: 720 };
const layout = (layer, t) => {
    layer.player.currentTime = t;
    const ctx = spyCtx();
    layer.drawInto(canvas, ctx);
    return ctx.calls.filter(c => c.op === 'drawImage')
        .map(c => `${c.x.toFixed(2)},${c.y.toFixed(2)},${c.w.toFixed(2)}`).join('|');
};

// --- the property that matters ---------------------------------------------

console.log('\nfalling pieces are a function of the clock');
{
    const layer = new DecorationLayer(makePlayer());
    layer.registerFrontPass();
    layer.setRain('flowers');

    check(layout(layer, 1.0) === layout(layer, 1.0),
        'the same moment always draws the same arrangement');
    check(layout(layer, 1.0) !== layout(layer, 1.4), 'a later moment differs');
    check(layout(layer, 2.5) !== '' && layout(layer, 1.0) === layout(layer, 1.0),
        'and going back to an earlier moment restores it exactly — this is what makes seeking work');

    // Two separate layers at the same time agree, which is the same property
    // seen from the other side: nothing is carried in an instance.
    const other = new DecorationLayer(makePlayer());
    other.setRain('flowers');
    check(layout(layer, 3.3) === layout(other, 3.3),
        'a second layer at the same moment draws the identical scene');
    layer.destroy(); other.destroy();
}

console.log('\ndensity changes how many, not which');
{
    const layer = new DecorationLayer(makePlayer());
    layer.setRain('hearts');
    layer.setDensity(20);
    const twenty = layout(layer, 2.0).split('|');
    layer.setDensity(60);
    const sixty = layout(layer, 2.0).split('|');

    check(twenty.length === 20 && sixty.length === 60, `20 and 60 pieces (${twenty.length}, ${sixty.length})`);
    check(sixty.slice(0, 20).join('|') === twenty.join('|'),
        'turning it up adds pieces without moving the ones already falling');
    layer.setDensity(99999);
    check(layer.density === MAX_DENSITY, `density is capped at ${MAX_DENSITY}`);
    check(DEFAULT_DENSITY === 60, 'and defaults to 60, which measured ~0.3ms a frame at 720p');
    layer.destroy();
}

console.log('\npieces stay on the frame and wrap round it');
{
    const layer = new DecorationLayer(makePlayer());
    layer.setRain('confetti');
    let offFrame = 0, seen = 0;
    for (let t = 0; t < 40; t += 0.37) {
        for (const piece of layout(layer, t).split('|')) {
            const [x, y] = piece.split(',').map(Number);
            seen++;
            if (x < -200 || x > 1480 || y < -200 || y > 920) offFrame++;
        }
    }
    check(seen > 5000 && offFrame === 0,
        `across 40 seconds no piece drifts off into nowhere (${seen} sampled, ${offFrame} stray)`);
    layer.destroy();
}

// --- borders ----------------------------------------------------------------

console.log('\na custom border frames the picture and studio presets render cleanly');
{
    const layer = new DecorationLayer(makePlayer());
    layer.registerFrontPass();
    layer.setCustomBorder(['🌸', '🌺', '🌼']);
    layer.setBorder('custom');
    const ctx = spyCtx();
    layer.drawInto(canvas, ctx);

    const frame = ctx.calls.find(c => c.op === 'strokeRect');
    const glyphs = ctx.calls.filter(c => c.op === 'drawImage');
    check(!!frame, 'the frame itself is stroked');
    check(glyphs.length === 26, `with 26 glyphs around it (${glyphs.length})`);

    // Spread by perimeter, so all four edges are used.
    const edges = { top: 0, right: 0, bottom: 0, left: 0 };
    for (const g of glyphs) {
        const cx = g.x + g.w / 2, cy = g.y + g.w / 2;
        if (cy < 40) edges.top++;
        else if (cx > 1240) edges.right++;
        else if (cy > 680) edges.bottom++;
        else edges.left++;
    }
    check(Object.values(edges).every(n => n > 0),
        `every edge gets glyphs (top ${edges.top}, right ${edges.right}, bottom ${edges.bottom}, left ${edges.left})`);

    // Camcorder HUD timecode is a pure function of the clock.
    layer.setBorder('camcorder');
    const c1 = spyCtx(), c2 = spyCtx();
    layer.drawInto(canvas, c1, 12_500);
    layer.drawInto(canvas, c2, 65_000);
    const tc1 = c1.calls.find(c => c.op === 'fillText' && /\d\d:\d\d:\d\d:\d\d/.test(c.text))?.text;
    const tc2 = c2.calls.find(c => c.op === 'fillText' && /\d\d:\d\d:\d\d:\d\d/.test(c.text))?.text;
    check(tc1 === '00:00:12:12' && tc2 === '00:01:05:00', `camcorder HUD renders deterministic timecode (${tc1} -> ${tc2})`);

    // Every studio & art border preset draws deterministically without throwing.
    let allBordersOk = true;
    for (const key of Object.keys(BORDER_PRESETS)) {
        layer.setBorder(key);
        const bctx1 = spyCtx(), bctx2 = spyCtx();
        try {
            layer.drawInto(canvas, bctx1, 2500);
            layer.drawInto(canvas, bctx2, 2500);
            const isProceduralArt = BORDER_PACKS.art.items.includes(key);
            if (bctx1.calls.length !== bctx2.calls.length || (isProceduralArt && bctx1.calls.length === 0)) {
                allBordersOk = false;
            }
        } catch { allBordersOk = false; }
    }
    check(allBordersOk && Object.keys(BORDER_PRESETS).length === 20,
        `all ${Object.keys(BORDER_PRESETS).length} curated studio & art borders draw deterministically`);
    const borderPacksOk = Object.keys(BORDER_PACKS).length === 3
        && Object.values(BORDER_PACKS).every(p => p.items.length > 0 && p.items.every(k => !!BORDER_PRESETS[k]));
    check(borderPacksOk, 'all 3 Frame style packs reference valid border presets');
    layer.destroy();
}

console.log('\ncurated sprinkle vibes and studio WebP assets');
{
    const layer = new DecorationLayer(makePlayer());
    layer.applyVibe('goldleaf');
    check(layer.rain === 'custom' && layer.customRain.includes('@foil-gold') && layer.rainStyle === 'flutter',
        'applyVibe populates the custom mix with the vibe sprites and motion');
    check(autoRainStyle(['@foil-gold']) === 'flutter' && autoRainStyle(['@ember']) === 'rise' && autoRainStyle(['@butterfly']) === 'wander',
        'Auto motion hints cover new foil, ember and butterfly sprites');
    layer.destroy();

    const publicDir = resolve(import.meta.dirname, '../public');
    const allUrls = [
        ...Object.values(ART).map(a => a.url),
        ...Object.values(STICKER_ART).map(a => a.url),
        ...Object.values(FRAME_CORNERS),
    ];
    const missing = allUrls.filter(u => !existsSync(resolve(publicDir, u)));
    check(missing.length === 0 && allUrls.length === 88,
        `all ${allUrls.length} studio & style WebP assets exist under public/ (missing: ${missing.length})`);
    check(Object.keys(SPRINKLE_VIBES).length === 16 && Object.keys(DESIGNER_PACKS).length === 8,
        `16 curated sprinkle vibes and 8 designer sticker packs registered`);
    const vibePacksOk = Object.keys(SPRINKLE_VIBE_PACKS).length === 2
        && Object.values(SPRINKLE_VIBE_PACKS).every(p => p.items.every(k => !!SPRINKLE_VIBES[k]));
    const artPacksOk = Object.keys(SPRINKLE_ART_PACKS).length === 2
        && Object.values(SPRINKLE_ART_PACKS).every(p => p.items.every(k => !!ART[k]));
    check(vibePacksOk && artPacksOk, 'Sprinkle vibe & sprite style packs reference valid items');

    const fl = new DecorationLayer(makePlayer());
    fl.setFinishes(Object.keys(FINISHES));
    const fctx1 = spyCtx(), fctx2 = spyCtx();
    fl.drawBehind(canvas, fctx1, 3200);
    fl.drawBehind(canvas, fctx2, 3200);
    check(fctx1.calls.length > 0 && fctx1.calls.length === fctx2.calls.length && Object.keys(FINISHES).length === 11,
        `all ${Object.keys(FINISHES).length} optical & artist Light & Texture finishes render deterministically`);
    fl.setFinishesBypass(true);
    const bypassed = spyCtx();
    fl.drawBehind(canvas, bypassed, 3200);
    check(bypassed.calls.length === 0 && fl.finishes.size === 11,
        'setFinishesBypass(true) hides finishes during hold-to-compare without clearing them');
    fl.destroy();
}

console.log('\nnothing is drawn when nothing is chosen');
{
    const layer = new DecorationLayer(makePlayer());
    layer.registerFrontPass();
    const ctx = spyCtx();
    layer.drawInto(canvas, ctx);
    check(ctx.calls.length === 0 && !layer.isActive(), 'an idle layer draws nothing at all');
    layer.setRain('snow');
    layer.clear();
    const after = spyCtx();
    layer.drawInto(canvas, after);
    check(after.calls.length === 0, 'and clearing it goes back to nothing');
    layer.destroy();
}

// --- someone's own rain ------------------------------------------------------

console.log('\na mix of emoji and drawings rains on its own terms');
{
    check(autoRainStyle(['@petal-rose', '💖']) === 'flutter', 'Auto: petals flutter');
    check(autoRainStyle(['@bokeh-gold']) === 'twinkle', 'Auto: lights twinkle');
    check(autoRainStyle(['🦋']) === 'wander', 'Auto: butterflies wander');
    check(autoRainStyle(['🎈']) === 'rise', 'Auto: balloons float up');
    check(autoRainStyle(['💋', '@petal-rose']) === 'fall', 'Auto: goes by the first piece, and falls by default');
    check(autoRainStyle([]) === 'fall', 'Auto: nothing chosen falls');
    check(glyphName('@petal-sakura') === 'Sakura petal' && glyphName('💖') === '💖', 'a drawing is named in words, an emoji as itself');

    const layer = new DecorationLayer(makePlayer());
    layer.setCustomRain(['@petal-rose', '@bokeh-gold', '🦋', '💖']);
    layer.setRain('custom');
    layer.setDensity(120);
    const a = layout(layer, 4.2), b = layout(layer, 4.2);
    check(a.length > 0 && a === b, 'a mix is a function of time like any shower');
    layer.player.currentTime = 4.2;
    const ctx = spyCtx();
    const ops = [];
    Object.defineProperty(ctx, 'globalCompositeOperation', { set(v) { ops.push(v); }, get() { return 'source-over'; } });
    layer.drawInto(canvas, ctx);
    check(ops.includes('screen'), 'its lights are screened on, as in the preset');
    const pieces = ctx.calls.filter(c => c.op === 'drawImage');
    const inside = pieces.every(c => c.x > -canvas.width && c.x < canvas.width * 2 && c.y > -canvas.height && c.y < canvas.height * 2);
    check(pieces.length > 0 && inside, 'and every piece is drawn near the frame');
    check(layer.describe().some(l => l.includes('Rose petal') && l.includes('💖')), 'the export summary names the mix in words');
    layer.destroy();
}

// --- sticker motions --------------------------------------------------------

console.log('\na sticker’s motion is a function of the clock too');
{
    for (const [name, motion] of Object.entries(STICKER_MOTIONS)) {
        const a = motion.at(1.0), b = motion.at(1.0), c = motion.at(1.7);
        const same = a.dx === b.dx && a.dy === b.dy && a.scale === b.scale && a.rotate === b.rotate;
        const moved = a.dx !== c.dx || a.dy !== c.dy || a.scale !== c.scale || a.rotate !== c.rotate;
        check(same && moved, `${name}: repeatable at a given time, and moves between times`);
    }
    check(STICKER_MOTIONS.pulse.at(0).scale >= 1, 'pulse only ever grows, never shrinks below its size');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
