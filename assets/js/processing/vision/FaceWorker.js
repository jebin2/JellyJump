// @ts-check
/**
 * FaceWorker - 478-point 3D face landmarking off the main thread.
 *
 * Uses MediaPipe FaceLandmarker (`face_landmarker.task`) instead of coarse
 * 6-point BlazeFace so crowns lock to the real hairline (#10), headbands and
 * headphones match true temple-to-temple width (#234-#454), glasses sit on
 * the nasal bridge (#6), and cheek glam tracks the cheekbones (#118/#347)
 * with 3D yaw foreshortening.
 *
 * Protocol (page -> worker):
 *   { type: 'init' }
 *   { type: 'detect', id, image: ImageBitmap (transferred) }
 * (worker -> page):
 *   { type: 'ready', delegate }      or { type: 'error', message }
 *   { type: 'faces', id, faces: DetectedFace[], ms }
 */
import { FaceLandmarker } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';
import modelAssetPath from '../../../models/face_landmarker.task?url';

/** @typedef {import('./FaceTracker.js').DetectedFace} DetectedFace */

const scope = /** @type {any} */ (self);

/** Answers to time on each delegate before choosing (after a warm-up one). */
const TRIAL = 3;
const MAX_FACES = 4;

/** @type {FaceLandmarker|null} */
let detector = null;
/** @type {'GPU'|'CPU'} */
let delegate = 'GPU';
let timestamp = 0;
/** @type {{GPU: number[], CPU: number[]}} */
const timings = { GPU: [], CPU: [] };
let settled = false;
let fresh = true;

/** @param {'GPU'|'CPU'} which */
function make(which) {
    return FaceLandmarker.createFromOptions(
        /** @type {any} */ ({ wasmLoaderPath, wasmBinaryPath }),
        {
            baseOptions: { modelAssetPath, delegate: which },
            runningMode: 'VIDEO',
            numFaces: MAX_FACES,
            minFaceDetectionConfidence: 0.45,
            minFacePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
            outputFaceBlendshapes: false,
            outputFacialTransformationMatrixes: false,
        },
    );
}

async function init() {
    try {
        detector = await make('GPU');
        delegate = 'GPU';
    } catch {
        detector = await make('CPU');
        delegate = 'CPU';
        settled = true;
    }
}

/** @param {number[]} list */
const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

/** After a few answers on each, keep the quicker one. */
async function maybeSwitch() {
    if (settled || timings[delegate].length < TRIAL) return;
    if (delegate === 'GPU') {
        if (median(timings.GPU) < 22) { settled = true; return; }
        try {
            const cpu = await make('CPU');
            detector?.close();
            detector = cpu;
            delegate = 'CPU';
            fresh = true;
        } catch {
            settled = true;
        }
        return;
    }
    settled = true;
    if (median(timings.GPU) < median(timings.CPU)) {
        try {
            const gpu = await make('GPU');
            detector?.close();
            detector = gpu;
            delegate = 'GPU';
            fresh = true;
        } catch { /* keep CPU */ }
    }
}

/** @param {{x: number, y: number}} a @param {{x: number, y: number}} b */
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** @param {{x: number, y: number}[]} lm @returns {DetectedFace} */
function toFace(lm) {
    let minX = 1, minY = 1, maxX = 0, maxY = 0;
    for (let i = 0; i < lm.length; i++) {
        const p = lm[i];
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
    }
    // Canonical 468/478 MediaPipe Face Mesh indices:
    // 0: right eye center (33/133), 1: left eye center (362/263), 2: nose tip (1),
    // 3: mouth center (13/14), 4: right cheek-ear edge (234), 5: left cheek-ear edge (454),
    // 6: forehead hairline (10), 7: chin (152), 8: nose bridge (6),
    // 9: right cheekbone (118), 10: left cheekbone (347),
    // 11: right upper temple (127), 12: left upper temple (356),
    // 13: right brow arch (105), 14: left brow arch (334).
    return {
        box: { x: minX, y: minY, w: Math.max(0.01, maxX - minX), h: Math.max(0.01, maxY - minY) },
        points: [
            mid(lm[33], lm[133]),
            mid(lm[362], lm[263]),
            { x: lm[1].x, y: lm[1].y },
            mid(lm[13], lm[14]),
            { x: lm[234].x, y: lm[234].y },
            { x: lm[454].x, y: lm[454].y },
            { x: lm[10].x, y: lm[10].y },
            { x: lm[152].x, y: lm[152].y },
            { x: lm[6].x, y: lm[6].y },
            { x: lm[118].x, y: lm[118].y },
            { x: lm[347].x, y: lm[347].y },
            { x: lm[127].x, y: lm[127].y },
            { x: lm[356].x, y: lm[356].y },
            { x: lm[105].x, y: lm[105].y },
            { x: lm[334].x, y: lm[334].y },
        ],
        score: 1,
    };
}

/** @param {ImageBitmap} image @returns {DetectedFace[]} */
function detect(image) {
    if (!detector) return [];
    timestamp = Math.max(timestamp + 1, Math.floor(performance.now()));
    const result = detector.detectForVideo(image, timestamp);
    return (result.faceLandmarks || [])
        .filter(lm => lm.length >= 468)
        .map(toFace);
}

/** One message at a time, in order: the detector is not re-entrant. */
let queue = Promise.resolve();

scope.onmessage = (/** @type {MessageEvent} */ event) => {
    const msg = event.data || {};
    queue = queue.then(async () => {
        if (msg.type === 'init') {
            try {
                await init();
                scope.postMessage({ type: 'ready', delegate });
            } catch (error) {
                scope.postMessage({ type: 'error', message: error?.message || String(error) });
            }
            return;
        }
        if (msg.type === 'detect' && msg.image) {
            const t0 = performance.now();
            let faces = [];
            try {
                faces = detect(msg.image);
            } finally {
                msg.image.close();
            }
            const ms = performance.now() - t0;
            if (fresh) fresh = false;
            else if (!settled) timings[delegate].push(ms);
            scope.postMessage({ type: 'faces', id: msg.id, faces, ms, delegate });
            await maybeSwitch();
        }
    });
};
