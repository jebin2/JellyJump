/**
 * Face props: the geometry that puts a prop on a face, and the smoothing
 * that keeps it there (FaceGeometry), plus the props table (FaceArt).
 * Pure logic; the detector itself needs a browser and is not run here.
 *
 *   node scripts/face-test.mjs
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

let pass = 0, fail = 0;
const check = (ok, label) => {
    if (ok) { pass++; console.log(`  PASS  ${label}`); }
    else { fail++; console.log(`  FAIL  ${label}`); }
};
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

const { poseFromFace, toLocal, toPicture, FaceTracks, UNIT } = await import('../assets/js/ui/player/FaceGeometry.js');
const { FACE_PROPS, FACE_PRESETS, FACE_STYLE_PACKS, FACE_SLOTS, FACE_ART_URLS } = await import('../assets/js/ui/player/FaceArt.js');

/** A face with its eyes at (x ± d/2, y), turned by `roll`, in fractions of a W x H picture. */
const W = 1280, H = 720;
function face({ x = 0.5, y = 0.4, d = 0.08, roll = 0, nose = 0.55, mouth = 1.05 } = {}) {
    const dx = Math.cos(roll) * d / 2, dy = Math.sin(roll) * d / 2;
    const px = (fx, fy) => ({ x: fx, y: fy });
    // Eye distance in pixels, and the "down the face" direction in fractions.
    const downX = -Math.sin(roll) * d * W / W, downY = Math.cos(roll) * d * W / H;
    return {
        box: { x: x - d, y: y - d, w: d * 2, h: d * 3 },
        points: [
            px(x + dx, y + dy * W / H),          // the person's right eye: picture right here
            px(x - dx, y - dy * W / H),
            px(x + downX * nose, y + downY * nose),
            px(x + downX * mouth, y + downY * mouth),
        ],
        score: 0.9,
    };
}

console.log('\na prop is placed in the face’s own frame');
{
    const p = poseFromFace(face(), W, H);
    check(near(p.x, 0.5 * W, 0.01) && near(p.y, 0.4 * H, 0.01), 'the origin is between the eyes');
    check(near(p.scale * UNIT, 0.08 * W, 0.01), 'a hundred units from eye to eye');
    check(near(p.roll, 0, 1e-9), 'upright is roll 0, whichever eye the detector lists first');
    check(near(p.nose.x, 0, 0.5) && near(p.nose.y, 55, 0.5), 'the nose comes out below the eyes, on the middle line');
    check(near(p.mouth.y, 105, 0.5), 'and the mouth below it');

    const tilted = poseFromFace(face({ roll: 0.3 }), W, H);
    check(near(tilted.roll, 0.3, 1e-6), 'a tilted head gives its tilt');
    check(near(tilted.nose.x, 0, 0.5) && near(tilted.nose.y, 55, 0.5), 'and its nose is still straight down in its own frame');

    const top = toPicture(tilted, { x: 0, y: -200 });
    check(top.x > tilted.x, 'tilted right, the top of the head is right of the eyes (a crown leans with it)');
    const back = toLocal(tilted, top);
    check(near(back.x, 0, 1e-6) && near(back.y, -200, 1e-6), 'toLocal undoes toPicture');

    const turned = face({ d: 0.02 });
    turned.box.w = 0.16;   // eyes close together, head as wide as ever: turned away
    check(poseFromFace(turned, W, H).scale * UNIT >= 0.16 * W * 0.42 - 1e-6, 'a head turned away keeps its size from the box');

    // Full 11-point FaceLandmarker geometry: hairline, temples, bridge, cheeks & 3D yaw.
    const meshFace = (bridgeShift = 0) => ({
        box: { x: 0.4, y: 0.25, w: 0.2, h: 0.35 },
        points: [
            { x: 0.54, y: 0.40 },                 // 0: right eye
            { x: 0.46, y: 0.40 },                 // 1: left eye
            { x: 0.50 + bridgeShift, y: 0.48 },   // 2: nose tip
            { x: 0.50 + bridgeShift, y: 0.54 },   // 3: mouth
            { x: 0.41, y: 0.42 },                 // 4: right temple
            { x: 0.59, y: 0.42 },                 // 5: left temple
            { x: 0.50, y: 0.26 },                 // 6: forehead hairline (#10)
            { x: 0.50, y: 0.60 },                 // 7: chin (#152)
            { x: 0.50 + bridgeShift, y: 0.405 },  // 8: nasal bridge (#6)
            { x: 0.44, y: 0.46 },                 // 9: right cheek (#118)
            { x: 0.56, y: 0.46 },                 // 10: left cheek (#347)
        ],
        score: 1,
    });
    const straight = poseFromFace(meshFace(0), W, H);
    const yawed = poseFromFace(meshFace(0.045), W, H);
    check(straight.forehead.y < -80 && straight.templeSpan > 180 && straight.cheekSpan > 110,
        `11-point FaceLandmarker anchors forehead (${straight.forehead.y.toFixed(0)}), temples (${straight.templeSpan.toFixed(0)}) and cheeks (${straight.cheekSpan.toFixed(0)})`);
    check(Math.abs(straight.yaw) < 0.05 && yawed.yaw > 0.4 && yawed.yawScale < 0.95,
        `3D head turn computes yaw (${yawed.yaw.toFixed(2)} rad) and foreshortening (${yawed.yawScale.toFixed(2)})`);
    check(existsSync(resolve(import.meta.dirname, '../assets/models/face_landmarker.task')),
        'face_landmarker.task model is vendored in assets/models/');
}

console.log('\nfaces are followed and smoothed between answers');
{
    const tracks = new FaceTracks();
    tracks.update([face({ x: 0.3 })], 1000);
    let cur = tracks.current(1000);
    check(cur.length === 1 && cur[0].alpha === 1, 'a first answer shows at once');

    tracks.update([face({ x: 0.32 })], 1033);
    cur = tracks.current(1033);
    const cx = (cur[0].face.points[0].x + cur[0].face.points[1].x) / 2;
    check(cx > 0.3 && cx < 0.32, 'a jump is eased, not copied');
    const id = cur[0].id;

    for (let t = 1066; t <= 1600; t += 33) tracks.update([face({ x: 0.32 })], t);
    cur = tracks.current(1600);
    const settled = (cur[0].face.points[0].x + cur[0].face.points[1].x) / 2;
    check(near(settled, 0.32, 1e-4) && cur[0].id === id, 'and settles where the face is, as the same face');

    tracks.update([], 1700);
    check(tracks.current(1700)[0]?.alpha === 1, 'a face missed for a moment keeps its props');
    tracks.update([], 2150);
    const fading = tracks.current(2150)[0];
    check(fading && fading.alpha > 0 && fading.alpha < 1, 'then fades');
    tracks.update([], 2400);
    check(tracks.current(2400).length === 0, 'then goes');

    tracks.update([face({ x: 0.3 }), face({ x: 0.7 })], 2433);
    check(tracks.current(2433 + 200).length === 2, 'two faces, two sets of props');
    tracks.update([face({ x: 0.7 }), face({ x: 0.3 })], 2466);
    const ids = tracks.current(2466).map(t => t.id);
    check(new Set(ids).size === 2, 'and each keeps its own track when they come back in another order');

    tracks.update([face({ x: 0.6 })], 1000);
    check(tracks.current(1000).length === 1 && tracks.current(1000)[0].alpha === 1, 'back in time (a seek) starts afresh, shown at once');
    const born = tracks.current(1000)[0].id;
    tracks.update([face({ x: 0.6 }), face({ x: 0.2 })], 1033);
    const two = tracks.current(1033 + 80);
    check(two.length === 2 && two.some(t => t.id !== born && t.alpha < 1), 'a face that appears mid-play fades in, the other is held');
}

console.log('\nthe props');
{
    const slots = Object.keys(FACE_SLOTS);
    check(Object.values(FACE_PROPS).every(p => slots.includes(p.slot)), 'every prop belongs to a slot');
    for (const slot of slots) check(Object.values(FACE_PROPS).some(p => p.slot === slot), `${slot} has props to choose`);
    const calls = [];
    const put = (key, x, y, w) => calls.push({ key, x, y, w });
    let ok = true;
    for (const [name, prop] of Object.entries(FACE_PROPS)) {
        calls.length = 0;
        prop.draw({ put, t: 1.5, nose: { x: 0, y: 55 }, mouth: { x: 0, y: 105 }, seed: 1 });
        const sane = calls.length > 0 && calls.every(c => Number.isFinite(c.x) && Number.isFinite(c.y) && c.w > 0
            && Math.abs(c.x) < 400 && c.y > -450 && c.y < 300);
        if (!sane) { ok = false; console.log(`    ${name}: ${JSON.stringify(calls)}`); }
    }
    check(ok, 'every prop draws something, near its face');
    const head = [];
    FACE_PROPS.crown.draw({ put: (k, x, y, w) => head.push({ y, w }), t: 0, nose: { x: 0, y: 55 }, mouth: { x: 0, y: 105 }, seed: 0 });
    check(head[0].y < -150, 'the crown is above the eyes, on the head');

    // Headphones inner earcup gap (0.43W) must clear earSpan so cups sit outside the ears.
    const hp = [];
    FACE_PROPS.headphones.draw({
        put: (k, x, y, w, opts) => hp.push({ y, w, h: opts?.h }),
        t: 0, nose: { x: 0, y: 55 }, mouth: { x: 0, y: 105 },
        templeSpan: 220, earSpan: 238, earY: 24, skullTopY: -195, seed: 0,
    });
    check(hp[0].w * 0.45 >= 238 && hp[0].h > 200 && hp[0].h < 360,
        `headphones inner gap clears earSpan (${(hp[0].w * 0.45).toFixed(0)} >= 238) with independent h=${hp[0].h?.toFixed(0)}`);

    const publicDir = resolve(import.meta.dirname, '../public');
    const missing = Object.values(FACE_ART_URLS).filter(u => !existsSync(resolve(publicDir, u)));
    check(missing.length === 0 && Object.keys(FACE_ART_URLS).length === 43,
        `all ${Object.keys(FACE_ART_URLS).length} studio & style Face AR WebP assets exist under public/ (missing: ${missing.length})`);

    const iconsOk = Object.values(FACE_PROPS).every(p => !!FACE_ART_URLS[p.icon] && p.assets.every(a => !!FACE_ART_URLS[a]));
    check(iconsOk, `every prop icon and asset resolves to a registered WebP (${Object.keys(FACE_PROPS).length} props)`);

    const presetsOk = Object.values(FACE_PRESETS).every(pr =>
        (!pr.head || FACE_PROPS[pr.head]?.slot === 'head')
        && (!pr.eyes || FACE_PROPS[pr.eyes]?.slot === 'eyes')
        && (!pr.face || FACE_PROPS[pr.face]?.slot === 'face'));
    check(presetsOk && Object.keys(FACE_PRESETS).length === 10,
        `all ${Object.keys(FACE_PRESETS).length} one-tap Face AR presets match their slots`);

    const facePacksOk = Object.keys(FACE_STYLE_PACKS).length === 2 && Object.values(FACE_STYLE_PACKS).every(p =>
        p.presets.every(k => !!FACE_PRESETS[k])
        && Object.entries(p.props).every(([slot, keys]) => keys.every(k => FACE_PROPS[k]?.slot === slot)));
    check(facePacksOk, 'Face AR style packs reference valid presets and slot props');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
