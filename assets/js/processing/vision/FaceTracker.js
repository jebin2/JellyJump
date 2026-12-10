// @ts-check
/**
 * FaceTracker - where the faces are in a picture, for the face props (a
 * crown on a head, glasses on the eyes).
 *
 * MediaPipe's face detector (BlazeFace, short range): a box and six points
 * per face -- both eyes, the nose tip, the mouth and both ears -- which is
 * all a prop needs to sit on a head, tilt with it and scale with it. It runs
 * on this device; no picture leaves it.
 *
 * The detector itself lives in a worker (FaceWorker.js), so however slow it
 * is on a given device, the picture never waits for it. This side only makes
 * a small copy of the frame -- DETECT_PX on the long side; the model looks at
 * 128x128 anyway -- and hands it over.
 *
 * Everything is served from our own origin: the model (230 KB, in
 * assets/models) and the engine (about 15 MB of WebAssembly from the npm
 * package, 4 MB compressed). Nothing loads until someone first picks a face
 * prop, and the service worker never precaches it (vite.config.js).
 *
 * Model: blaze_face_short_range.tflite, float16, version 1, from
 * storage.googleapis.com/mediapipe-models; sha256
 * b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f.
 */

/** Long side of the copy the detector sees. */
const DETECT_PX = 480;

/**
 * One face, in fractions of the picture's width and height (0..1).
 * @typedef {Object} DetectedFace
 * @property {{x: number, y: number, w: number, h: number}} box
 * @property {{x: number, y: number}[]} points - right eye, left eye, nose
 *   tip, mouth, right ear, left ear (the person's own right and left)
 * @property {number} score
 */

export class FaceTracker {
    /** @param {Worker} worker */
    constructor(worker) {
        this.worker = worker;
        /** @type {Map<number, (faces: DetectedFace[]) => void>} */
        this.pending = new Map();
        this.nextId = 1;
        /** How long answers take in the worker, smoothed (ms). */
        this.ms = 0;
        /** 'GPU' or 'CPU', as the worker last said. */
        this.delegate = '';
        worker.addEventListener('message', (event) => {
            const msg = event.data || {};
            if (msg.type !== 'faces') return;
            this.ms = this.ms ? this.ms * 0.7 + msg.ms * 0.3 : msg.ms;
            if (msg.delegate) this.delegate = msg.delegate;
            const resolve = this.pending.get(msg.id);
            this.pending.delete(msg.id);
            resolve?.(msg.faces || []);
        });
    }

    /** True while an answer is still on its way. */
    get busy() { return this.pending.size > 0; }

    /**
     * Find the faces in `source`. The copy is taken now, synchronously, so
     * a frame that is closed straight after this call is fine.
     * @param {CanvasImageSource} source
     * @returns {Promise<DetectedFace[]>}
     */
    detect(source) {
        const s = /** @type {any} */ (source);
        const sw = s.displayWidth || s.videoWidth || s.naturalWidth || s.width;
        const sh = s.displayHeight || s.videoHeight || s.naturalHeight || s.height;
        if (!sw || !sh) return Promise.resolve([]);
        const scale = Math.min(1, DETECT_PX / Math.max(sw, sh));
        const w = Math.max(1, Math.round(sw * scale)), h = Math.max(1, Math.round(sh * scale));
        let image;
        try {
            const canvas = new OffscreenCanvas(w, h);
            const ctx = /** @type {OffscreenCanvasRenderingContext2D} */ (canvas.getContext('2d'));
            ctx.drawImage(source, 0, 0, w, h);
            image = canvas.transferToImageBitmap();
        } catch {
            return Promise.resolve([]);   // a closed frame, or pixels we may not read
        }
        const id = this.nextId++;
        return new Promise((resolve) => {
            this.pending.set(id, resolve);
            this.worker.postMessage({ type: 'detect', id, image }, [image]);
        });
    }

    close() {
        this.worker.terminate();
        for (const resolve of this.pending.values()) resolve([]);
        this.pending.clear();
    }
}

/** @type {Promise<FaceTracker>|null} */
let loading = null;

/**
 * The tracker, starting the worker and loading the engine the first time.
 * @returns {Promise<FaceTracker>}
 */
export function loadFaceTracker() {
    loading ??= new Promise((resolve, reject) => {
        const worker = new Worker(new URL('./FaceWorker.js', import.meta.url), { type: 'module' });
        const onMessage = (/** @type {MessageEvent} */ event) => {
            const msg = event.data || {};
            if (msg.type === 'ready') {
                worker.removeEventListener('message', onMessage);
                const tracker = new FaceTracker(worker);
                tracker.delegate = msg.delegate;
                resolve(tracker);
            } else if (msg.type === 'error') {
                worker.removeEventListener('message', onMessage);
                worker.terminate();
                reject(new Error(msg.message));
            }
        };
        worker.addEventListener('message', onMessage);
        worker.addEventListener('error', (event) => {
            worker.terminate();
            reject(new Error(event.message || 'The face finder failed to start.'));
        }, { once: true });
        worker.postMessage({ type: 'init' });
    });
    /** @type {Promise<FaceTracker>} */ (loading).catch(() => { loading = null; });   // let the next pick try again
    return /** @type {Promise<FaceTracker>} */ (loading);
}
