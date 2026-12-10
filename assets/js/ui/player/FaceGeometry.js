// @ts-check
/**
 * FaceGeometry - from 478-point facial landmarks (FaceWorker) to an accurate
 * anatomical coordinate frame per face, smoothed with a 1-Euro adaptive filter.
 *
 * Origin (0, 0) is midway between the eyes, x runs eye-to-eye (100 units),
 * y runs down the face. Real landmarks from FaceLandmarker supply the exact
 * hairline (#10), temples (#234/#454), nasal bridge (#6), cheekbones
 * (#118/#347), chin (#152) and 3D yaw foreshortening -- eliminating blind
 * offsets so crowns, headbands, eyewear and cheek glam lock cleanly to any face.
 */

/** Eye-to-eye distance in the face's frame. */
export const UNIT = 100;

const HOLD_MS = 450;
const FADE_OUT_MS = 250;
const FADE_IN_MS = 160;
/** 1-Euro adaptive smoothing: rock-steady when still, snappy when moving fast. */
const TAU_STILL_MS = 80;
const TAU_FAST_MS = 16;
const SPEED_BETA = 1.6;
/** Two answers more than this far apart in time are not one movement. */
const GAP_MS = 600;

/**
 * @typedef {{x: number, y: number}} Pt
 * @typedef {import('../../processing/vision/FaceTracker.js').DetectedFace} DetectedFace
 */

/**
 * Anatomical anchors of one face in its own local frame (eye-to-eye = 100).
 * @typedef {Object} FacePose
 * @property {number} x - between the eyes (canvas pixels)
 * @property {number} y
 * @property {number} scale - pixels per local unit
 * @property {number} roll - radians; 0 is upright
 * @property {number} yaw - approximate 3D head turn in radians (-left .. +right)
 * @property {number} pitch - approximate 3D head nod (-up .. +down)
 * @property {number} yawScale - horizontal foreshortening cos(yaw) in [0.58..1]
 * @property {Pt} nose - nose tip
 * @property {Pt} mouth - mouth center
 * @property {Pt} bridge - nasal bridge (exact resting point for eyewear)
 * @property {Pt} forehead - top of forehead / hairline (#10)
 * @property {Pt} chin - chin bottom (#152)
 * @property {Pt} templeMid - midpoint between cheek-ear edges (#234/#454)
 * @property {number} templeSpan - ear-to-ear face width in local units
 * @property {number} upperTempleSpan - upper temple width (#127/#356) for eyewear/tiaras
 * @property {number} earSpan - outer ear-to-ear head width for headphones/headbands
 * @property {number} earY - vertical ear center in local units
 * @property {number} skullTopY - estimated top of skull above forehead hairline
 * @property {Pt} cheekMid - midpoint between upper cheekbones (#118/#347)
 * @property {number} cheekSpan - cheekbone-to-cheekbone width in local units
 * @property {number} headHeight - chin.y - forehead.y in local units
 */

/** @param {number} v @param {number} lo @param {number} hi */
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * @param {DetectedFace} face - fractions of the picture
 * @param {number} W
 * @param {number} H
 * @returns {FacePose}
 */
export function poseFromFace(face, W, H) {
    const px = face.points.map(p => ({ x: p.x * W, y: p.y * H }));
    let a = px[0], b = px[1];
    if (a.x > b.x) [a, b] = [b, a];
    const dx = b.x - a.x, dy = b.y - a.y;
    const eyes = Math.hypot(dx, dy);

    const templePx = (px[4] && px[5]) ? Math.hypot(px[5].x - px[4].x, px[5].y - px[4].y) : 0;
    const width = face.box.w * W;
    // Temple width stays reliable even when the face turns sideways.
    const span = Math.max(eyes, templePx * 0.44, width * 0.42, 1);
    const roll = Math.atan2(dy, dx);
    const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
    const scale = span / UNIT;
    const frame = { x, y, scale, roll };
    const local = (/** @type {Pt} */ p) => toLocal(frame, p);

    const nose = px[2] ? local(px[2]) : { x: 0, y: 55 };
    const mouth = px[3] ? local(px[3]) : { x: 0, y: 105 };
    const bridge = px[8] ? local(px[8]) : { x: nose.x * 0.35, y: 2 };
    const forehead = px[6] ? local(px[6]) : { x: 0, y: -125 };
    const chin = px[7] ? local(px[7]) : { x: 0, y: 165 };

    let templeMid = { x: 0, y: 12 };
    let templeSpan = 225;
    let yaw = clamp((nose.x / 55) * 0.75, -0.9, 0.9);
    if (px[4] && px[5]) {
        let tl = local(px[4]), tr = local(px[5]);
        if (tl.x > tr.x) [tl, tr] = [tr, tl];
        templeMid = { x: (tl.x + tr.x) / 2, y: (tl.y + tr.y) / 2 };
        templeSpan = clamp(tr.x - tl.x, 165, 290);
        const dL = Math.max(1, bridge.x - tl.x);
        const dR = Math.max(1, tr.x - bridge.x);
        yaw = clamp(((dL - dR) / (dL + dR)) * 1.35, -0.9, 0.9);
    }

    let upperTempleSpan = templeSpan * 0.96;
    if (px[11] && px[12]) {
        let utl = local(px[11]), utr = local(px[12]);
        if (utl.x > utr.x) [utl, utr] = [utr, utl];
        upperTempleSpan = clamp(utr.x - utl.x, 165, 290);
    }

    let cheekMid = { x: bridge.x * 0.6, y: nose.y * 0.82 };
    let cheekSpan = 152;
    if (px[9] && px[10]) {
        let cl = local(px[9]), cr = local(px[10]);
        if (cl.x > cr.x) [cl, cr] = [cr, cl];
        cheekMid = { x: (cl.x + cr.x) / 2, y: (cl.y + cr.y) / 2 };
        cheekSpan = clamp(cr.x - cl.x, 110, 225);
    }

    const yawScale = Math.max(0.58, Math.cos(yaw * 0.85));
    const headHeight = clamp(chin.y - forehead.y, 200, 380);
    // Estimate pitch (nodding up/down) from upper vs lower face ratio.
    const upperRatio = clamp((nose.y - forehead.y) / Math.max(1, headHeight), 0.35, 0.85);
    const pitch = clamp((upperRatio - 0.62) * 2.2, -0.45, 0.45);
    // Top of the skull sits ~24% of face height above forehead hairline (#10).
    const skullTopY = forehead.y - headHeight * clamp(0.24 + pitch * 0.14, 0.14, 0.34);
    // Outer ears sit slightly wider than pre-auricular #234/#454 at eye-to-nose height.
    const earSpan = Math.max(templeSpan, upperTempleSpan) * 1.08;
    const earY = templeMid.y * 0.65 + nose.y * 0.35;

    return {
        x, y, scale, roll, yaw, pitch, yawScale,
        nose, mouth, bridge, forehead, chin,
        templeMid, templeSpan, upperTempleSpan, earSpan, earY, skullTopY,
        cheekMid, cheekSpan, headHeight,
    };
}

/**
 * A point on the picture, in a face's frame.
 * @param {{x: number, y: number, scale: number, roll: number}} pose
 * @param {Pt} p
 * @returns {Pt}
 */
export function toLocal(pose, p) {
    const c = Math.cos(-pose.roll), s = Math.sin(-pose.roll);
    const dx = (p.x - pose.x) / pose.scale, dy = (p.y - pose.y) / pose.scale;
    return { x: dx * c - dy * s, y: dx * s + dy * c };
}

/**
 * A point in a face's frame, on the picture.
 * @param {{x: number, y: number, scale: number, roll: number}} pose
 * @param {Pt} p
 * @returns {Pt}
 */
export function toPicture(pose, p) {
    const c = Math.cos(pose.roll), s = Math.sin(pose.roll);
    return {
        x: pose.x + (p.x * c - p.y * s) * pose.scale,
        y: pose.y + (p.x * s + p.y * c) * pose.scale,
    };
}

/**
 * @typedef {Object} Track
 * @property {number} id
 * @property {DetectedFace} face - smoothed
 * @property {number} born
 * @property {number} seen - when last found
 */

/** @param {DetectedFace} f */
const centre = f => ({ x: (f.points[0].x + f.points[1].x) / 2, y: (f.points[0].y + f.points[1].y) / 2 });

export class FaceTracks {
    constructor() {
        /** @type {Track[]} */
        this.tracks = [];
        this.nextId = 1;
        /** Time of the last update, or -Infinity. */
        this.last = -Infinity;
    }

    reset() {
        this.tracks = [];
        this.last = -Infinity;
    }

    /**
     * Take a new set of answers from the detector, smoothing each tracked face
     * adaptively (1-Euro style): steady when still, snappy when moving fast.
     * @param {DetectedFace[]} faces
     * @param {number} now - ms, on whatever clock the caller keeps
     */
    update(faces, now) {
        const dt = now - this.last;
        const fresh = !(dt >= 0 && dt <= GAP_MS);
        if (fresh) this.tracks = [];
        this.last = now;

        const free = new Set(this.tracks);
        for (const face of faces) {
            const c = centre(face);
            let best = null, bestD = Infinity;
            for (const t of free) {
                const tc = centre(t.face);
                const d = Math.hypot(tc.x - c.x, tc.y - c.y);
                if (d < Math.max(face.box.w, t.face.box.w) * 0.9 && d < bestD) { best = t; bestD = d; }
            }
            if (best) {
                free.delete(best);
                const dtSec = Math.max(dt, 1) / 1000;
                const normSpeed = (bestD / Math.max(face.box.w, 0.02)) / dtSec;
                const tau = TAU_FAST_MS + (TAU_STILL_MS - TAU_FAST_MS) / (1 + normSpeed * SPEED_BETA);
                const k = fresh ? 1 : 1 - Math.exp(-Math.max(dt, 1) / tau);
                best.face = blend(best.face, face, k);
                best.seen = now;
            } else {
                this.tracks.push({ id: this.nextId++, face, born: fresh ? now - FADE_IN_MS : now, seen: now });
            }
        }
        this.tracks = this.tracks.filter(t => now - t.seen < HOLD_MS + FADE_OUT_MS);
    }

    /**
     * The faces to draw at `now`, each with how visible it is.
     * @param {number} now
     * @returns {{id: number, face: DetectedFace, alpha: number}[]}
     */
    current(now) {
        const out = [];
        for (const t of this.tracks) {
            const fadeIn = Math.min(1, Math.max(0, (now - t.born) / FADE_IN_MS));
            const unseen = now - t.seen;
            const fadeOut = unseen <= HOLD_MS ? 1 : Math.max(0, 1 - (unseen - HOLD_MS) / FADE_OUT_MS);
            const alpha = fadeIn * fadeOut;
            if (alpha > 0.01) out.push({ id: t.id, face: t.face, alpha });
        }
        return out;
    }
}

/**
 * @param {DetectedFace} a @param {DetectedFace} b @param {number} k
 * @returns {DetectedFace}
 */
function blend(a, b, k) {
    const mix = (/** @type {number} */ p, /** @type {number} */ q) => p + (q - p) * k;
    const points = b.points.map((q, i) => {
        const p = a.points[i] || q;
        return { x: mix(p.x, q.x), y: mix(p.y, q.y) };
    });
    return {
        box: { x: mix(a.box.x, b.box.x), y: mix(a.box.y, b.box.y), w: mix(a.box.w, b.box.w), h: mix(a.box.h, b.box.h) },
        points,
        score: b.score,
    };
}
