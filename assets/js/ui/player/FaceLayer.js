// @ts-check
/**
 * FaceLayer - props that follow faces: a crown on each head, shades on the
 * eyes, a blush on the cheeks. One prop per slot (head, eyes, face), so they
 * combine like the rest of the effects panel.
 *
 * Unlike the rain and the frames, this is not a function of time alone: it
 * depends on what is in the picture. So it looks at the picture.
 *
 *  - Playing, each frame is handed to observe() before any effect is put on
 *    it (FramePresenter's frame taps), so the Robot look or a grade cannot
 *    hide a face from the detector. The detector runs in a worker; a frame
 *    is sent whenever it is free, and the props are drawn where the latest
 *    answer put them, smoothed by FaceTracks. The picture never waits.
 *  - A screenshot or an export calls prepare() with each frame it composes
 *    and waits for the answer, so a file agrees with its own pictures, not
 *    with whatever playback last saw.
 *
 * The detector (FaceTracker, processing/vision) is loaded the first time a
 * prop is picked: about 15 MB, once, then cached by the browser.
 */
import { FACE_PROPS, FACE_PRESETS, FACE_SLOTS, preloadFaceProps, sprite } from './FaceArt.js';
import { FaceTracks, poseFromFace } from './FaceGeometry.js';
import { onEffectImage } from '../../shared/utils/EffectImages.js';
import { Logger } from '../../shared/utils/Logger.js';

/** Drawn back to front: cheeks and noses, then eyes, then hats. */
const DRAW_ORDER = /** @type {const} */ (['face', 'eyes', 'head']);

/** @typedef {keyof typeof FACE_SLOTS} FaceSlot */
/** @typedef {'idle'|'loading'|'ready'|'failed'} FaceStatus */

export class FaceLayer {
    /** @param {any} player */
    constructor(player) {
        this.player = player;
        /** @type {Record<FaceSlot, string|null>} */
        this.props = { head: null, eyes: null, face: null };
        /** Optional user fit adjustments: head-only height/size + eyewear height. */
        this.fitY = 0;
        this.fitScale = 1;
        this.eyeOffsetY = 0;
        /** @type {FaceStatus} */
        this.status = 'idle';
        /** @type {import('../../processing/vision/FaceTracker.js').FaceTracker|null} */
        this.tracker = null;
        /** Faces in the last frame looked at during playback. */
        this.facesFound = 0;
        /** Told when the status or the number of faces changes (the panel). @type {(() => void)|null} */
        this.onStatus = null;

        this.live = new FaceTracks();
        this.still = new FaceTracks();
        /** The time prepare() last found faces for, or null. @type {number|null} */
        this._preparedAt = null;
        /** Paused, the frame last sent (its time), so a redraw of it is not sent again. */
        this._pausedAt = NaN;
        /** The load in flight, shared by everyone waiting on it. @type {Promise<any>|null} */
        this._loading = null;
        this._draw = (/** @type {any} */ canvas, /** @type {CanvasRenderingContext2D} */ ctx) => this.drawLive(canvas, ctx);
        this._tap = (/** @type {CanvasImageSource} */ source) => this.observe(source);
        this._unsubArt = onEffectImage(() => {
            if (this.isActive()) this.player.redraw?.();
        });
        player.addRenderCallback?.(this._draw);
    }

    isActive() { return Object.values(this.props).some(Boolean); }

    /** @param {string} slot @param {string|null} key - null for none */
    setProp(slot, key) {
        if (!(slot in FACE_SLOTS)) return;
        const prop = key ? FACE_PROPS[key] : null;
        this.props[/** @type {FaceSlot} */ (slot)] = prop && prop.slot === slot ? key : null;
        this._sync();
    }

    /** Apply one of the curated 1-tap Face AR presets cleanly. @param {string} key */
    applyPreset(key) {
        const preset = FACE_PRESETS[/** @type {keyof typeof FACE_PRESETS} */ (key)];
        if (!preset) return;
        this.props = {
            head: preset.head && FACE_PROPS[preset.head] ? preset.head : null,
            eyes: preset.eyes && FACE_PROPS[preset.eyes] ? preset.eyes : null,
            face: preset.face && FACE_PROPS[preset.face] ? preset.face : null,
        };
        this._sync();
    }

    /** Replace all three prop slots at once (used by EffectsTimeline). @param {{head?: string|null, eyes?: string|null, face?: string|null}} next @param {{silent?: boolean}} [options] */
    setProps(next, { silent = false } = {}) {
        const head = next.head && FACE_PROPS[next.head]?.slot === 'head' ? next.head : null;
        const eyes = next.eyes && FACE_PROPS[next.eyes]?.slot === 'eyes' ? next.eyes : null;
        const face = next.face && FACE_PROPS[next.face]?.slot === 'face' ? next.face : null;
        if (this.props.head === head && this.props.eyes === eyes && this.props.face === face) return;
        this.props = { head, eyes, face };
        this._sync({ silent });
    }

    clear({ silent = false } = {}) {
        this.props = { head: null, eyes: null, face: null };
        this.fitY = 0;
        this.fitScale = 1;
        this.eyeOffsetY = 0;
        this._sync({ silent });
    }

    /** Optional fine-tune fit: head height/size (for hair) and eyewear height. @param {{offsetY?: number, scale?: number, eyeOffsetY?: number}} fit */
    setFit({ offsetY, scale, eyeOffsetY }) {
        if (offsetY !== undefined) this.fitY = Math.max(-60, Math.min(60, Number(offsetY) || 0));
        if (scale !== undefined) this.fitScale = Math.max(0.75, Math.min(1.35, Number(scale) || 1));
        if (eyeOffsetY !== undefined) this.eyeOffsetY = Math.max(-25, Math.min(25, Number(eyeOffsetY) || 0));
        this.player.redraw?.();
    }

    getState() { return { ...this.props, fitY: this.fitY, fitScale: this.fitScale, eyeOffsetY: this.eyeOffsetY }; }

    /** What the viewer will get, in words. For the export summary. */
    describe() {
        const names = DRAW_ORDER.slice().reverse().map(s => this.props[s]).filter(Boolean)
            .map(k => FACE_PROPS[/** @type {string} */ (k)].label);
        return names.length ? [`On faces: ${names.join(', ')}`] : [];
    }

    /** @private @param {{silent?: boolean}} [options] */
    _sync({ silent = false } = {}) {
        const taps = (this.player.frameTaps ||= []);
        const at = taps.indexOf(this._tap);
        if (this.isActive()) {
            if (at < 0) taps.push(this._tap);
            this.ensureTracker();
        } else {
            if (at >= 0) taps.splice(at, 1);
            this.live.reset();
            this.facesFound = 0;
            this._pausedAt = NaN;
        }
        if (!silent) this.player.redraw?.({ overlaysChanged: true });
        this.onStatus?.();
    }

    /**
     * The detector, loading it the first time. Everyone who asks while it
     * loads (the panel, an export started meanwhile) waits for the same load.
     * @returns {Promise<import('../../processing/vision/FaceTracker.js').FaceTracker|null>}
     */
    ensureTracker() {
        if (this.tracker) return Promise.resolve(this.tracker);
        this._loading ??= (async () => {
            this.status = 'loading';
            this.onStatus?.();
            try {
                const { loadFaceTracker } = await import('../../processing/vision/FaceTracker.js');
                this.tracker = await loadFaceTracker();
                this.status = 'ready';
            } catch (error) {
                Logger.warn('Face detection could not start:', error);
                this.status = 'failed';
            }
            this._loading = null;
            this.onStatus?.();
            // Look at the frame showing now, rather than waiting for the next.
            this._pausedAt = NaN;
            this.player.redraw?.();
            return this.tracker;
        })();
        return this._loading;
    }

    /** @private */
    _moving() { return !!(this.player.isPlaying || this.player.isStreamMode); }

    /**
     * A frame about to go on screen, before any effect (a frame tap).
     * @param {CanvasImageSource} source
     */
    observe(source) {
        const tracker = this.tracker;
        if (!tracker || !this.isActive() || tracker.busy) return;
        const moving = this._moving();
        if (!moving) {
            // Paused, a redraw (a sticker dragged, the answer below coming
            // back) shows the same frame again: nothing new to look at.
            const at = this.player.currentTime;
            if (at === this._pausedAt) return;
            this._pausedAt = at;
        } else {
            this._pausedAt = NaN;
        }
        tracker.detect(source).then((faces) => {
            if (!this.isActive()) return;
            const now = performance.now();
            this.live.update(faces, now);
            // Report tracked (held) faces rather than raw per-frame hits so a
            // single blurred frame never flickers the status between 1 and 0.
            const count = this.live.current(now).length;
            if (count !== this.facesFound) {
                this.facesFound = count;
                this.onStatus?.();
            }
            // Paused, nothing else will draw them.
            if (!this._moving()) this.player.redraw?.();
        }, (error) => Logger.warn('Face detection failed on a frame:', error));
    }

    /**
     * Find the faces in a frame that is about to be composed for a
     * screenshot or an export, and wait for them. Frames of an export come
     * in order and are smoothed on their own timeline; a lone screenshot
     * starts afresh.
     * @param {CanvasImageSource} source
     * @param {number} timeMs
     */
    async prepare(source, timeMs) {
        if (!this.isActive()) return;
        const activeKeys = /** @type {string[]} */ (Object.values(this.props).filter(Boolean));
        const assetsWait = preloadFaceProps(activeKeys);
        const tracker = this.tracker || await this.ensureTracker();
        if (assetsWait) await assetsWait;
        if (!tracker) return;
        const faces = await tracker.detect(source);
        this.still.update(faces, timeMs);
        this._preparedAt = timeMs;
    }

    /** Playback's pass. @param {{width: number, height: number}} canvas @param {CanvasRenderingContext2D} ctx */
    drawLive(canvas, ctx) {
        if (!this.isActive() || !this.tracker) return;
        // Paused, the props hold still with the picture rather than fading
        // for want of new frames.
        const now = this._moving() ? performance.now() : this.live.last;
        this._drawFaces(canvas, ctx, this.live.current(now), this._seconds());
    }

    /**
     * A screenshot's or an export's pass (OverlayCompositor): where
     * prepare() found the faces in this frame, or else where playback last
     * saw them.
     * @param {{width: number, height: number}} frame
     * @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} ctx
     * @param {number} [timeMs]
     */
    drawInto(frame, ctx, timeMs) {
        if (!this.isActive()) return;
        const prepared = timeMs !== undefined && timeMs === this._preparedAt;
        const list = prepared ? this.still.current(timeMs) : this.live.current(this.live.last);
        this._drawFaces(frame, ctx, list, (timeMs ?? this.player.overlayTimeMs?.() ?? 0) / 1000);
    }

    /** @private */
    _seconds() {
        return (this.player.overlayTimeMs?.() ?? performance.now()) / 1000;
    }

    /**
     * @private
     * @param {{width: number, height: number}} frame
     * @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} ctx
     * @param {{id: number, face: any, alpha: number}[]} faces
     * @param {number} t - seconds
     */
    _drawFaces(frame, ctx, faces, t) {
        if (!faces.length) return;
        const props = DRAW_ORDER.map(s => this.props[s]).filter(Boolean)
            .map(k => FACE_PROPS[/** @type {string} */ (k)]);
        if (!props.length) return;
        for (const { id, face, alpha } of faces) {
            const pose = poseFromFace(face, frame.width, frame.height);
            ctx.save();
            ctx.translate(pose.x, pose.y);
            ctx.rotate(pose.roll);
            ctx.scale(pose.scale, pose.scale);
            let currentSlot = /** @type {FaceSlot} */ ('head');
            /** @type {import('./FaceArt.js').PropKit['put']} */
            const put = (key, x, y, w, { rot = 0, alpha: a = 1, flip = false, h, sx = 1, blend } = {}) => {
                const img = sprite(key);
                if (!img) return;
                const sc = currentSlot === 'head' ? this.fitScale : 1;
                const dy = currentSlot === 'head' ? this.fitY : currentSlot === 'eyes' ? this.eyeOffsetY : 0;
                const sw = w * sc;
                const drawH = (h ?? (img.naturalWidth ? w * (img.naturalHeight / img.naturalWidth) : w)) * sc;
                ctx.save();
                ctx.translate(x, y + dy);
                if (rot) ctx.rotate(rot);
                if (flip || sx !== 1) ctx.scale((flip ? -1 : 1) * sx, 1);
                if (blend) ctx.globalCompositeOperation = blend;
                ctx.globalAlpha = alpha * a;
                ctx.imageSmoothingQuality = 'high';
                ctx.drawImage(img, -sw / 2, -drawH / 2, sw, drawH);
                ctx.restore();
            };
            const kit = {
                put, t, seed: id * 1.37,
                nose: pose.nose, mouth: pose.mouth, bridge: pose.bridge,
                forehead: pose.forehead, templeMid: pose.templeMid, templeSpan: pose.templeSpan,
                upperTempleSpan: pose.upperTempleSpan, earSpan: pose.earSpan,
                earY: pose.earY, skullTopY: pose.skullTopY,
                cheekMid: pose.cheekMid, cheekSpan: pose.cheekSpan,
                headHeight: pose.headHeight, yawScale: pose.yawScale,
            };
            for (const prop of props) {
                currentSlot = prop.slot;
                try { prop.draw(kit); } catch (error) { Logger.warn('Face prop failed to draw:', error); }
            }
            ctx.restore();
        }
    }

    destroy() {
        this._unsubArt?.();
        this.player.removeRenderCallback?.(this._draw);
        const taps = this.player.frameTaps || [];
        const at = taps.indexOf(this._tap);
        if (at >= 0) taps.splice(at, 1);
    }
}
