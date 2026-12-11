import { AnimatedImage } from '../../shared/utils/AnimatedImage.js';
import { decodeVideoSticker } from '../../shared/utils/VideoFrames.js';
import { Logger } from '../../shared/utils/Logger.js';
import { resolveArt } from './DecorationArt.js';
import { effectImage, loadEffectImage } from '../../shared/utils/EffectImages.js';
import { emojiImage, splitEmoji } from '../../shared/utils/EmojiImages.js';

/**
 * StickerLayer - flowers, emoji and animated GIFs drawn over the camera.
 *
 * Drawn into the canvas from an afterFrameRender callback, the same way the
 * watermark preview does, which means the recorder gets them for free: it
 * reads canvas pixels, and this writes canvas pixels.
 *
 * Positions are stored as fractions of the frame, never as screen pixels. A
 * sticker therefore lands in the same place in the recording as on screen at
 * any window size, and survives the camera changing resolution mid-session.
 *
 * The selection outline and drag handle are DOM, deliberately: anything drawn
 * on the canvas to help you place a sticker would be recorded along with it.
 */

/** The built-in set. Glyphs, not files: nothing to ship, decode or leak. */
export const STICKER_EMOJI = [
    '🌸', '🌺', '🌻', '🌹', '🌷', '💐', '🍀', '🌿',
    '❤️', '💖', '✨', '⭐', '🔥', '🌈', '👑', '🦋',
    '😎', '🥳', '🤍', '💫', '🎈', '🎀', '🍓', '🧁',
];

/**
 * Motions a placed sticker can be given. Each is a function of time, for the
 * same reason the falling decorations are: a sticker that bobs must bob to
 * the same place every time the video reaches that moment.
 *
 * Returned as a transform rather than applied, so the draw stays in one place.
 * @type {Object<string, {label: string, at: (t: number) => {dx: number, dy: number, scale: number, rotate: number}}>}
 */
export const STICKER_MOTIONS = {
    bob: {
        label: '↕ Bob',
        at: t => ({ dx: 0, dy: Math.sin(t * 2.4) * 0.12, scale: 1, rotate: 0 }),
    },
    pulse: {
        label: '💓 Pulse',
        // Sharper on the beat than a sine, so a thumbs-up reads as a thump.
        at: t => ({ dx: 0, dy: 0, scale: 1 + Math.pow(Math.max(0, Math.sin(t * 3)), 3) * 0.22, rotate: 0 }),
    },
    spin: {
        label: '🔄 Spin',
        at: t => ({ dx: 0, dy: 0, scale: 1, rotate: t * 1.8 }),
    },
    wobble: {
        label: '🙃 Wobble',
        at: t => ({ dx: 0, dy: 0, scale: 1, rotate: Math.sin(t * 3.2) * 0.28 }),
    },
    drift: {
        label: '🎈 Float',
        at: t => ({ dx: Math.sin(t * 0.9) * 0.06, dy: Math.cos(t * 1.3) * 0.05, scale: 1, rotate: Math.sin(t) * 0.1 }),
    },
    heartbeat: {
        label: '💗 Heartbeat',
        // Lub-dub: a strong beat then a softer one, then a rest. A Gaussian
        // per beat, on a 1.1s cycle -- about a resting heart.
        at: t => {
            const c = t % 1.1;
            const beat = Math.exp(-(((c - 0.1) * 14) ** 2)) + 0.6 * Math.exp(-(((c - 0.36) * 14) ** 2));
            return { dx: 0, dy: 0, scale: 1 + beat * 0.2, rotate: 0 };
        },
    },
    swing: {
        label: '🪅 Swing',
        at: t => ({ dx: Math.sin(t * 2.2) * 0.02, dy: Math.abs(Math.sin(t * 2.2)) * -0.01, scale: 1, rotate: Math.sin(t * 2.2) * 0.35 }),
    },
    orbit: {
        label: '🪐 Orbit',
        at: t => ({ dx: Math.cos(t * 1.6) * 0.05, dy: Math.sin(t * 1.6) * 0.05, scale: 1, rotate: 0 }),
    },
    zoom: {
        label: '🔍 Breathe',
        at: t => ({ dx: 0, dy: 0, scale: 1 + (Math.sin(t * 1.4) + 1) * 0.08, rotate: Math.sin(t * 0.7) * 0.05 }),
    },
};

/** A new sticker's width, as a fraction of the frame. */
const DEFAULT_WIDTH = 0.22;
/** Nothing smaller than this can still be grabbed on a phone. */
const MIN_WIDTH = 0.05;

let nextId = 1;

/** How many device pixels one unit of the context's current transform is. @param {CanvasRenderingContext2D} ctx */
function transformScale(ctx) {
    const m = ctx.getTransform?.();
    return (m && Math.hypot(m.a, m.b)) || 1;
}

/**
 * Whether a sticker is visible at video time `timeSec`.
 * Untimed stickers (camera mode, unit tests) have no startTime/endTime and
 * are always active.
 * @param {any} sticker
 * @param {number} timeSec
 * @param {number} [duration]
 */
function isStickerActiveAt(sticker, timeSec, duration = 0) {
    if (sticker.startTime == null && sticker.endTime == null) return true;
    const start = sticker.startTime ?? 0;
    if (timeSec + 0.0005 < start) return false;
    if (sticker.endTime == null) return true;
    if (timeSec < sticker.endTime - 0.0005) return true;
    return duration > 0 && sticker.endTime >= duration - 0.05 && timeSec >= duration - 0.05;
}

/**
 * Draw a list of stickers onto `ctx` at timestamp `now` (ms).
 * Shared by live playback and detached export snapshots so both stay identical.
 */
function drawStickers(stickers, canvas, ctx, now, duration = 0) {
    const tSec = now / 1000;
    for (const s of stickers) {
        if (!isStickerActiveAt(s, tSec, duration)) continue;
        const w = s.w * canvas.width;
        const h = w / (s.aspect || 1);
        const motion = STICKER_MOTIONS[s.motion]?.at(tSec);
        const x = (s.x + (motion?.dx || 0)) * canvas.width;
        const y = (s.y + (motion?.dy || 0)) * canvas.height;

        ctx.save();
        ctx.globalAlpha = s.opacity;

        // Scale and spin happen about the sticker's middle; the outline
        // stays put, marking where the sticker lives rather than where
        // this instant of its motion has put it.
        if (motion && (motion.scale !== 1 || motion.rotate !== 0)) {
            ctx.translate(x + w / 2, y + h / 2);
            ctx.rotate(motion.rotate);
            ctx.scale(motion.scale, motion.scale);
            ctx.translate(-w / 2, -h / 2);
        } else {
            ctx.translate(x, y);
        }

        const picture = s.kind === 'emoji' ? emojiImage(s.value, h * transformScale(ctx)) : null;
        if (picture) {
            const side = Math.min(w, h) * 0.94;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(picture, (w - side) / 2, (h - side) / 2, side, side);
        } else if (s.kind === 'emoji') {
            ctx.font = `${h * 0.86}px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(splitEmoji(s.value).char, w / 2, h * 0.54);
        } else if (s.media) {
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(s.media.frameAt(now), 0, 0, w, h);
        }
        ctx.restore();
    }
}

export class StickerLayer {
    /** @param {Object} player - CorePlayer; needs .canvas, .container, render hooks */
    constructor(player) {
        this.player = player;
        this.stickers = [];
        this.editing = false;
        this.suppressed = false;
        this.selectedId = null;

        this._overlay = null;
        this._boxes = new Map();
        /**
         * Called whenever the stickers or the selection change, so a panel
         * showing the selected sticker can follow a tap on the video.
         * @type {(() => void)|null}
         */
        this.onChange = null;
        /**
         * Optional hook called before `remove(id)`: return true if handled
         * (e.g. ending a timed sticker at the current playhead instead of
         * deleting it).
         * @type {((sticker: any) => boolean)|null}
         */
        this.onBeforeRemove = null;

        this._draw = this._draw.bind(this);
        this.player.addRenderCallback?.(this._draw);
        this._ensureOverlay();
    }

    // --- contents --------------------------------------------------------

    /**
     * @param {string} char
     * @returns {Object} the new sticker
     */
    addEmoji(char) {
        return this._add({ kind: 'emoji', value: char, aspect: 1 });
    }

    /**
     * A studio WebP piece from DecorationArt (designer stickers or sprinkle art).
     * Loaded from EffectImages so it stays sharp up to 1080p/4K with zero canvas taint.
     * @param {string} key - a key of STICKER_ART or ART
     */
    addArt(key) {
        const piece = resolveArt(key);
        if (!piece) return null;
        const wrap = img => ({
            width: img.naturalWidth || 512,
            height: img.naturalHeight || 512,
            frameAt: () => img,
            destroy() {},
        });
        const ready = effectImage(piece.url);
        const sticker = this._add({
            kind: 'art', value: key, aspect: 1,
            media: ready ? wrap(ready) : null,
        });
        if (!ready) {
            loadEffectImage(piece.url).then(img => {
                if (!img || !this.stickers.includes(sticker)) return;
                sticker.media = wrap(img);
                this.player.redraw?.();
            });
        }
        return sticker;
    }

    /** Ensure every art sticker has finished decoding before an export or screenshot. */
    ensureReady() {
        const pending = this.stickers.filter(s => s.kind === 'art' && !s.media);
        if (!pending.length) return null;
        return Promise.all(pending.map(async (s) => {
            const img = await loadEffectImage(resolveArt(s.value)?.url);
            if (img) {
                s.media = {
                    width: img.naturalWidth || 512,
                    height: img.naturalHeight || 512,
                    frameAt: () => img,
                    destroy() {},
                };
            }
        }));
    }

    /**
     * @param {File|Blob} file - a PNG, JPEG, WebP or animated GIF
     * @returns {Promise<Object|null>} the new sticker, or null if it would not decode
     */
    async addFile(file) {
        const sticker = this._add({ kind: 'image', value: file.name || 'image', aspect: 1, media: null });
        try {
            // Decoded against the frame's width, not the sticker's: the
            // sticker's is a thing the user drags, and a decode per drag is
            // the work this design exists to avoid.
            const frameWidth = this.player.canvas?.width || 1280;
            // A video goes through the demuxer; ImageDecoder handles images
            // only, and would fail all the way down to a blank sticker. This
            // is the path a transparent WebM from Remove Background takes.
            sticker.media = file.type?.startsWith('video/')
                ? await decodeVideoSticker(file, frameWidth)
                : await AnimatedImage.load(file, frameWidth);
            sticker.aspect = sticker.media.width / sticker.media.height || 1;
            this._syncBoxes();
            this.player.redraw?.();
            return sticker;
        } catch (error) {
            Logger.warn('[Stickers] Could not decode that file:', error);
            this.remove(sticker.id);
            // A video says why -- too long, no video track, nothing decodable
            // -- and those are worth putting in front of the reader rather
            // than leaving a sticker that silently never appeared.
            if (file.type?.startsWith('video/')) throw error;
            return null;
        }
    }

    /**
     * Add a sticker from a link.
     *
     * Fetched rather than pointed at with an <img>: what comes back is a blob,
     * which is same-origin, so the canvas is never tainted. A cross-origin
     * image drawn directly would taint it and take the recording and the
     * screenshots down with it -- silently, since a tainted canvas throws only
     * when something tries to read it back.
     *
     * @param {string} rawUrl
     * @returns {Promise<Object|null>} the new sticker
     * @throws {Error} with a message meant for the user
     */
    async addFromUrl(rawUrl) {
        let url;
        try { url = new URL(String(rawUrl).trim()); } catch { throw new Error('That does not look like a link.'); }
        if (url.protocol !== 'http:' && url.protocol !== 'https:') {
            throw new Error('Only http and https links can be loaded.');
        }

        let response;
        try {
            // Credentials omitted deliberately: this is a public image, and the
            // page should not hand cookies to whatever host is typed in here.
            response = await fetch(url.href, { mode: 'cors', credentials: 'omit' });
        } catch {
            // A CORS refusal and a network failure are indistinguishable from
            // in here, by design, so the message covers both.
            throw new Error(`Couldn't load from ${url.host} — it may not allow other sites to fetch its images.`);
        }
        if (!response.ok) throw new Error(`${url.host} answered ${response.status}.`);

        const blob = await response.blob();
        if (!blob.type.startsWith('image/') && !blob.type.startsWith('video/')) {
            throw new Error(`That link is ${blob.type || 'not an image'}, not a picture or a clip.`);
        }
        return this.addFile(blob);
    }

    remove(id) {
        const sticker = this.stickers.find(s => s.id === id);
        if (!sticker) return;
        if (this.onBeforeRemove?.(sticker) === true) return;
        this.removeForce(id);
    }

    /** Remove a sticker unconditionally (bypasses timed end-at-playhead handling). */
    removeForce(id) {
        const i = this.stickers.findIndex(s => s.id === id);
        if (i === -1) return;
        // An AnimatedImage holds decoded frames; dropping the reference is not
        // enough to give them back.
        this.stickers[i].media?.destroy();
        this.stickers.splice(i, 1);
        if (this.selectedId === id) this.selectedId = null;
        this._syncBoxes();
        this.player.redraw?.({ overlaysChanged: true });
    }

    /** Temporarily hide all stickers (used while EditPanel overrides effects). */
    setSuppressed(on) {
        this.suppressed = !!on;
        this._syncBoxes();
    }

    /** Update DOM placement box visibility for timed stickers at `timeSec`. */
    syncVisibility(timeSec = this.player?.currentTime || 0) {
        const dur = this.player?.duration || 0;
        let selectionHidden = false;
        let anyVisible = false;
        for (const s of this.stickers) {
            const visible = !this.suppressed && isStickerActiveAt(s, timeSec, dur);
            if (visible) anyVisible = true;
            const box = this._boxes.get(s.id);
            if (box) box.style.display = visible ? '' : 'none';
            if (!visible && this.selectedId === s.id) selectionHidden = true;
        }
        if (this._overlay) {
            this._overlay.classList.toggle('editing', this.editing && !this.suppressed && anyVisible);
        }
        if (selectionHidden) {
            this.selectedId = null;
            this._syncBoxes();
        }
    }

    /**
     * Build a detached sticker drawer for background export so later edits or
     * clears on the player do not affect an export in flight.
     * @param {(sticker: any) => boolean} [predicate]
     */
    createExportDrawer(predicate) {
        const list = (predicate ? this.stickers.filter(predicate) : this.stickers)
            .map(s => ({ ...s }));
        const dur = this.player?.duration || 0;
        return {
            stickers: list,
            ensureReady() {
                const pending = list.filter(s => s.kind === 'art' && !s.media);
                if (!pending.length) return null;
                return Promise.all(pending.map(async (s) => {
                    const img = await loadEffectImage(resolveArt(s.value)?.url);
                    if (img) {
                        s.media = {
                            width: img.naturalWidth || 512,
                            height: img.naturalHeight || 512,
                            frameAt: () => img,
                            destroy() {},
                        };
                    }
                }));
            },
            drawInto(canvas, ctx, timeMs) {
                if (!list.length) return;
                drawStickers(list, canvas, ctx, timeMs ?? 0, dur);
            },
        };
    }

    clear() {
        for (const s of this.stickers) s.media?.destroy();
        this.stickers = [];
        this.selectedId = null;
        this._syncBoxes();
        this.player.redraw?.({ overlaysChanged: true });
    }

    /** Show the outlines and let them be dragged. */
    setEditing(on) {
        this.editing = !!on;
        if (!this.editing) this.selectedId = null;
        this._syncBoxes();
    }

    destroy() {
        this.player.removeRenderCallback?.(this._draw);
        this._resizeObserver?.disconnect();
        this._resizeObserver = null;
        this.clear();
        this._overlay?.remove();
        this._overlay = null;
        this._boxes.clear();
    }

    /** @private */
    _add(props) {
        const sticker = {
            id: nextId++, x: 0.5 - DEFAULT_WIDTH / 2, y: 0.5 - DEFAULT_WIDTH / 2,
            w: DEFAULT_WIDTH, opacity: 1, ...props,
        };
        this.stickers.push(sticker);
        this.selectedId = sticker.id;
        this._syncBoxes();
        // Something now sits above the colour, so it has to go into the pixels
        // rather than onto the element -- or the filter would grey this out
        // along with the picture. Before the repaint, so the frame that is
        // redrawn is drawn the new way.
        this.player.redraw?.({ overlaysChanged: true });
        return sticker;
    }

    // --- drawing ---------------------------------------------------------

    /**
     * Draw the stickers onto any canvas, at whatever size it is. Used for a
     * screenshot, which composites a freshly decoded frame at the file's own
     * resolution rather than the player canvas's -- the positions are
     * fractions of the frame, so they land in the same place either way.
     *
     * @param {HTMLCanvasElement} canvas
     * @param {CanvasRenderingContext2D} ctx
     */
    drawInto(canvas, ctx, timeMs) { this._draw(canvas, ctx, timeMs); }

    /** @private */
    _draw(canvas, ctx, timeMs) {
        if (this.suppressed || !this.stickers.length) return;
        // The video's own clock, not the wall clock, so a GIF sticker seeks
        // with the picture and a screenshot catches the frame you were
        // actually looking at. An export passes the time in instead: it is
        // rendering a frame that belongs to a moment, not to now.
        const now = timeMs ?? this.player.overlayTimeMs?.() ?? performance.now();
        drawStickers(this.stickers, canvas, ctx, now, this.player?.duration || 0);
    }

    /** The selected sticker, or null. */
    selected() {
        return this.stickers.find(s => s.id === this.selectedId) || null;
    }

    /** @param {number|null} id */
    select(id) {
        this.selectedId = this.stickers.some(s => s.id === id) ? id : null;
        this._syncBoxes();
    }

    /**
     * Give the selected sticker a motion, or clear it ("none", or the motion
     * it already has).
     * @param {string|null} name - a key of STICKER_MOTIONS
     */
    setMotion(name) {
        const sticker = this.selected();
        if (!sticker) return;
        sticker.motion = (sticker.motion === name || !STICKER_MOTIONS[name]) ? null : name;
        this.player.redraw?.();
        this.onChange?.();
    }

    /**
     * Change the selected sticker's size or opacity.
     * @param {{w?: number, opacity?: number}} props - w as a fraction of the frame
     */
    updateSelected({ w, opacity }) {
        const sticker = this.selected();
        if (!sticker) return;
        if (w !== undefined) {
            // Grown or shrunk about its middle, the way a person expects.
            const next = Math.max(MIN_WIDTH, Math.min(1, w));
            const h0 = sticker.w / (sticker.aspect || 1), h1 = next / (sticker.aspect || 1);
            const frame = this.player.canvas;
            const ratio = frame?.width && frame?.height ? frame.width / frame.height : 16 / 9;
            sticker.x -= (next - sticker.w) / 2;
            sticker.y -= ((h1 - h0) * ratio) / 2;
            sticker.w = next;
        }
        if (opacity !== undefined) sticker.opacity = Math.max(0.1, Math.min(1, opacity));
        this._positionBoxes();
        this.player.redraw?.();
    }

    /** A copy of the selected sticker, a little to the side, and selected. */
    duplicateSelected() {
        const sticker = this.selected();
        if (!sticker) return null;
        const { id, media, ...rest } = sticker;
        // An image's decoded frames belong to one sticker; the copy shares
        // them, so it must not be the one to destroy them.
        const copy = this._add({ ...rest, media: media ? { ...media, destroy() {} } : media,
            x: Math.min(0.95 - sticker.w, sticker.x + 0.04), y: Math.min(0.9, sticker.y + 0.04) });
        return copy;
    }

    removeSelected() {
        if (this.selectedId !== null) this.remove(this.selectedId);
    }

    // --- placement -------------------------------------------------------

    /**
     * The frame's rectangle on screen. The canvas is `object-fit: contain`, so
     * its element box is not where the picture is -- letterboxing has to come
     * out or every sticker lands offset from where it was dropped.
     * @private
     */
    _contentRect() {
        const canvas = this.player.canvas;
        const wrapper = this._overlay?.parentElement;
        if (!canvas?.width || !wrapper) return null;

        const box = canvas.getBoundingClientRect();
        const origin = wrapper.getBoundingClientRect();
        const aspect = canvas.width / canvas.height;

        let width = box.width, height = box.width / aspect;
        if (height > box.height) { height = box.height; width = box.height * aspect; }

        return {
            left: (box.left - origin.left) + (box.width - width) / 2,
            top: (box.top - origin.top) + (box.height - height) / 2,
            width, height,
            clientLeft: box.left + (box.width - width) / 2,
            clientTop: box.top + (box.height - height) / 2,
        };
    }

    /** @private */
    _ensureOverlay() {
        const wrapper = this.player?.container?.querySelector('.jellyjump-video-wrapper');
        if (!wrapper) return;

        this._overlay = document.createElement('div');
        this._overlay.className = 'jellyjump-sticker-layer';
        wrapper.appendChild(this._overlay);

        // Pointer events rather than mouse events: one path covers a mouse, a
        // finger and a stylus, and the camera is mostly used on a phone.
        this._overlay.addEventListener('pointerdown', e => this._onPointerDown(e));

        // The outlines are placed in screen pixels over a canvas that is
        // `object-fit: contain`, so they move whenever the box around them
        // does — rotating a phone, entering fullscreen, opening the playlist.
        if (typeof ResizeObserver !== 'undefined') {
            this._resizeObserver = new ResizeObserver(() => this._positionBoxes());
            this._resizeObserver.observe(wrapper);
        }
    }

    /** @private */
    _syncBoxes() {
        if (!this._overlay) return;
        // Only takes the pointer while there is a sticker to grab: with none,
        // a click on the video still plays and pauses it.
        this._overlay.classList.toggle('editing', this.editing && this.stickers.length > 0);

        for (const [id, box] of this._boxes) {
            if (!this.stickers.some(s => s.id === id)) { box.remove(); this._boxes.delete(id); }
        }
        const nowSec = this.player?.currentTime || 0;
        const dur = this.player?.duration || 0;
        let anyVisible = false;
        for (const s of this.stickers) {
            let box = this._boxes.get(s.id);
            if (!box) {
                box = document.createElement('div');
                box.className = 'jellyjump-sticker-box';
                box.dataset.stickerId = String(s.id);
                box.innerHTML = '<span class="jellyjump-sticker-handle" data-handle="resize"></span>'
                    + '<button class="jellyjump-sticker-remove" data-handle="remove" '
                    + 'aria-label="Remove sticker">&times;</button>';
                this._overlay.appendChild(box);
                this._boxes.set(s.id, box);
            }
            const visible = !this.suppressed && isStickerActiveAt(s, nowSec, dur);
            if (visible) anyVisible = true;
            box.style.display = visible ? '' : 'none';
            box.classList.toggle('selected', this.selectedId === s.id);
        }
        this._overlay.classList.toggle('editing', this.editing && !this.suppressed && anyVisible);
        this._positionBoxes();
        this.onChange?.();
    }

    /** @private */
    _positionBoxes() {
        const rect = this._contentRect();
        if (!rect) return;
        for (const s of this.stickers) {
            const box = this._boxes.get(s.id);
            if (!box) continue;
            const w = s.w * rect.width;
            const h = w / (s.aspect || 1);
            box.style.left = `${rect.left + s.x * rect.width}px`;
            box.style.top = `${rect.top + s.y * rect.height}px`;
            box.style.width = `${w}px`;
            box.style.height = `${h}px`;
        }
    }

    /** @private */
    _onPointerDown(event) {
        if (!this.editing) return;
        const box = event.target.closest('.jellyjump-sticker-box');
        if (!box) return;

        const id = Number(box.dataset.stickerId);
        const sticker = this.stickers.find(s => s.id === id);
        if (!sticker) return;

        const handle = event.target.dataset?.handle;
        if (handle === 'remove') { this.remove(id); return; }

        this.selectedId = id;
        this._syncBoxes();

        const rect = this._contentRect();
        if (!rect) return;

        const startX = event.clientX, startY = event.clientY;
        const from = { x: sticker.x, y: sticker.y, w: sticker.w };
        const resizing = handle === 'resize';

        event.preventDefault();
        // Captured on the box: the layer itself takes no pointer (only the
        // boxes do), and captured events still bubble up to it.
        box.setPointerCapture?.(event.pointerId);

        const move = (e) => {
            const dx = (e.clientX - startX) / rect.width;
            const dy = (e.clientY - startY) / rect.height;
            if (resizing) {
                sticker.w = Math.max(MIN_WIDTH, Math.min(1, from.w + dx));
            } else {
                // Kept far enough inside that a sticker can always be grabbed
                // again; dragged fully off-frame it would be unreachable.
                sticker.x = Math.max(-from.w / 2, Math.min(1 - from.w / 2, from.x + dx));
                sticker.y = Math.max(-0.25, Math.min(0.95, from.y + dy));
            }
            this._positionBoxes();
            this.player.redraw?.();
        };
        const up = () => {
            this._overlay.removeEventListener('pointermove', move);
            this._overlay.removeEventListener('pointerup', up);
            this._overlay.removeEventListener('pointercancel', up);
        };
        this._overlay.addEventListener('pointermove', move);
        this._overlay.addEventListener('pointerup', up);
        this._overlay.addEventListener('pointercancel', up);
    }
}
