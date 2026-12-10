// @ts-check
/**
 * FaceGeometry - from the detector's six points to where a prop goes, and
 * steady from one detection to the next.
 *
 * A prop is drawn in the face's own frame of reference: the origin between
 * the eyes, x along the line from one eye to the other, y down the face,
 * and one hundred units from eye to eye. In that frame a crown is "about
 * 190 up, 230 wide" for every face, near or far, tilted or not, which is
 * what lets each prop be written once (FaceArt).
 *
 * The detector is run a dozen-odd times a second and its answers jitter by a
 * few pixels each time, which on a crown reads as shaking. FaceTracks
 * follows each face from one answer to the next and eases towards the new
 * position at a rate set by the time between answers, not the number of
 * them, so it settles the same at 10 detections a second as at 30. A face
 * that is not found for a moment (a blink of motion blur) keeps its props
 * for HOLD_MS before they fade, rather than flicker.
 */

/** Eye-to-eye distance in the face's frame. */
export const UNIT = 100;

const HOLD_MS = 450;
const FADE_OUT_MS = 250;
const FADE_IN_MS = 160;
/** Easing time constant: about 63% of the way to a new answer in this long. */
const TAU_MS = 70;
/** Two answers more than this far apart in time are not one movement. */
const GAP_MS = 600;

/**
 * @typedef {{x: number, y: number}} Pt
 * @typedef {import('../../processing/vision/FaceTracker.js').DetectedFace} DetectedFace
 */

/**
 * Where a face is on a frame of `W` x `H` pixels.
 * @typedef {Object} FacePose
 * @property {number} x - between the eyes
 * @property {number} y
 * @property {number} scale - pixels per unit
 * @property {number} roll - radians; 0 is upright
 * @property {Pt} nose - in the face's frame (units)
 * @property {Pt} mouth - in the face's frame (units)
 */

/**
 * @param {DetectedFace} face - fractions of the picture
 * @param {number} W
 * @param {number} H
 * @returns {FacePose}
 */
export function poseFromFace(face, W, H) {
    const px = face.points.map(p => ({ x: p.x * W, y: p.y * H }));
    // The person's right eye is on the picture's left, mostly; take the
    // pair left to right on the picture so "upright" is roll 0.
    let a = px[0], b = px[1];
    if (a.x > b.x) [a, b] = [b, a];
    const dx = b.x - a.x, dy = b.y - a.y;
    const eyes = Math.hypot(dx, dy);
    // Turned away, the eyes close up while the head does not shrink: the
    // box's width keeps the size honest.
    const width = face.box.w * W;
    const span = Math.max(eyes, width * 0.42, 1);
    const roll = Math.atan2(dy, dx);
    const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
    const scale = span / UNIT;
    const local = (/** @type {Pt} */ p) => toLocal({ x, y, scale, roll }, p);
    return {
        x, y, scale, roll,
        nose: px[2] ? local(px[2]) : { x: 0, y: 55 },
        mouth: px[3] ? local(px[3]) : { x: 0, y: 105 },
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
     * Take a new set of answers from the detector.
     * @param {DetectedFace[]} faces
     * @param {number} now - ms, on whatever clock the caller keeps
     */
    update(faces, now) {
        const dt = now - this.last;
        // Backwards (a seek) or a long gap: start over, and show the faces
        // found at once rather than fading them in.
        const fresh = !(dt >= 0 && dt <= GAP_MS);
        if (fresh) this.tracks = [];
        const k = fresh ? 1 : 1 - Math.exp(-Math.max(dt, 1) / TAU_MS);
        this.last = now;

        const free = new Set(this.tracks);
        for (const face of faces) {
            const c = centre(face);
            let best = null, bestD = Infinity;
            for (const t of free) {
                const tc = centre(t.face);
                const d = Math.hypot(tc.x - c.x, tc.y - c.y);
                // The same face moves less than its own width between answers.
                if (d < Math.max(face.box.w, t.face.box.w) * 0.9 && d < bestD) { best = t; bestD = d; }
            }
            if (best) {
                free.delete(best);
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
 * Part of the way from `a` to `b`.
 * @param {DetectedFace} a @param {DetectedFace} b @param {number} k
 * @returns {DetectedFace}
 */
function blend(a, b, k) {
    const mix = (/** @type {number} */ p, /** @type {number} */ q) => p + (q - p) * k;
    // Eased point by point, so a nod moves the mouth and not just the eyes.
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

