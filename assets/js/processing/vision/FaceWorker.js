// @ts-check
/**
 * FaceWorker - the face detector, off the main thread.
 *
 * Detection takes a few milliseconds on a good GPU and far longer on a weak
 * one; in the page, a slow answer would be a frozen picture. Here it only
 * makes the props a little later to catch up.
 *
 * Protocol (page -> worker):
 *   { type: 'init' }
 *   { type: 'detect', id, image: ImageBitmap (transferred) }
 * (worker -> page):
 *   { type: 'ready', delegate }      or { type: 'error', message }
 *   { type: 'faces', id, faces: DetectedFace[], ms }
 *
 * The GPU is tried first and kept only if it is quicker than the CPU on
 * this device: on some machines the GPU path is the slow one (software
 * WebGL, a busy integrated chip), and the first few answers tell.
 */
import { FaceDetector } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';
import modelAssetPath from '../../../models/blaze_face_short_range.tflite?url';

/** @typedef {import('./FaceTracker.js').DetectedFace} DetectedFace */

const scope = /** @type {any} */ (self);

/** Answers to time on each delegate before choosing (after a warm-up one). */
const TRIAL = 3;

/** @type {FaceDetector|null} */
let detector = null;
/** @type {'GPU'|'CPU'} */
let delegate = 'GPU';
let timestamp = 0;
/** @type {{GPU: number[], CPU: number[]}} */
const timings = { GPU: [], CPU: [] };
let settled = false;
/** The detector in use has not answered yet. */
let fresh = true;

/** @param {'GPU'|'CPU'} which */
function make(which) {
    return FaceDetector.createFromOptions(
        /** @type {any} */ ({ wasmLoaderPath, wasmBinaryPath }),
        {
            baseOptions: { modelAssetPath, delegate: which },
            runningMode: 'VIDEO',
            minDetectionConfidence: 0.5,
            minSuppressionThreshold: 0.3,
        },
    );
}

async function init() {
    try {
        detector = await make('GPU');
        delegate = 'GPU';
    } catch {
        detector = await make('CPU');   // no WebGL2 here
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
        // Fast enough not to bother finding out.
        if (median(timings.GPU) < 12) { settled = true; return; }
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
        } catch { /* the CPU it is */ }
    }
}

/** @param {ImageBitmap} image @returns {DetectedFace[]} */
function detect(image) {
    if (!detector) return [];
    timestamp = Math.max(timestamp + 1, Math.floor(performance.now()));
    const result = detector.detectForVideo(image, timestamp);
    const w = image.width, h = image.height;
    return (result.detections || []).map((d) => {
        const b = d.boundingBox || { originX: 0, originY: 0, width: 0, height: 0 };
        return {
            box: { x: b.originX / w, y: b.originY / h, w: b.width / w, h: b.height / h },
            points: (d.keypoints || []).map(k => ({ x: k.x, y: k.y })),
            score: d.categories?.[0]?.score ?? 0,
        };
    }).filter(f => f.points.length >= 4);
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
                scope.postMessage({ type: 'error', message: String(/** @type {any} */ (error)?.message || error) });
            }
            return;
        }
        if (msg.type === 'detect') {
            const image = /** @type {ImageBitmap} */ (msg.image);
            const t0 = performance.now();
            let faces = [];
            try {
                faces = detect(image);
            } catch (error) {
                scope.postMessage({ type: 'faces', id: msg.id, faces: [], ms: 0, error: String(error) });
                image.close?.();
                return;
            }
            const ms = performance.now() - t0;
            image.close?.();
            // The first answer on a fresh detector includes its warm-up.
            if (!settled) {
                if (fresh) fresh = false;
                else timings[delegate].push(ms);
            }
            scope.postMessage({ type: 'faces', id: msg.id, faces, ms, delegate });
            await maybeSwitch();
        }
    });
};
