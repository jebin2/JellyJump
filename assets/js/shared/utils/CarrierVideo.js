// @ts-check
/**
 * The JJC4 carrier video: an MP4 whose frames carry the encrypted payload
 * and its header as 16×16 black/white blocks over a placeholder card, with a
 * silent audio track so it looks like an ordinary video to whatever
 * re-encodes it. PlatformCrypto plans what goes in each frame (the
 * schedule); this writes it. Format and design: PlatformCrypto.js, ADR 0011.
 */

import { Logger } from './Logger.js';
import { config } from '../config/index.js';
import { AUDIO_SAMPLE_RATE } from './AudioDataCodec.js';
import {
    makeFrameWriter, buildShards,
    FPS, VIDEO_W, VIDEO_H,
    I420_Y_SIZE, I420_UV_SIZE, I420_SIZE,
} from './VisualStripCodec.js';

// Shard indices at or above this carry header bytes rather than payload. The
// index travels inside the frame's own CRC, so a header frame verifies itself
// exactly like a data frame, and the reserved range sits far above any real
// shard count (a 20 MB payload is ~53 000 shards).
export const HEADER_INDEX_BASE = 0xFFFF0000;

/**
 * One frame of the carrier: a header copy, a payload shard, or a blank tail frame.
 * @typedef {{header?: number, shard?: number}} CarrierSlot
 */

/**
 * @param {{ciphertext: Uint8Array, plan: import('./VisualStripCodec.js').ShardPlan,
 *   headerChunks: Uint8Array[], schedule: CarrierSlot[], hint?: string, signal?: AbortSignal,
 *   t0: number, fileHandle?: any, onProgress: (v: number, info?: Object) => void}} job
 * @returns {Promise<Blob|null>} null when streamed to `fileHandle`
 */
export async function generateCarrierMp4({
    ciphertext, plan, headerChunks, schedule, hint, signal, t0,
    fileHandle, onProgress,
}) {
    const totalFrames   = schedule.length;
    const totalAudioSec = totalFrames / FPS;
    const ms  = (/** @type {number} */ a, /** @type {number} */ b) => `${(b - a).toFixed(1)}ms`;
    const rel = () => `t=${ms(t0, performance.now())}`;
    let t;

    t = performance.now();
    const { MediaBunny, ensureEncoders } = await import('../media/MediaBunny.js');
    await ensureEncoders();
    Logger.log(`[PlatformCrypto] [${rel()}] MediaBunny import: ${ms(t, performance.now())}`);

    // Target: in-RAM BufferTarget (returns a Blob), or — for payloads too
    // big to hold as one ArrayBuffer — a StreamTarget that writes the
    // carrier straight to the caller's disk file as it's produced.
    /** @type {any} a FileSystemWritableFileStream */
    let fileWritable = null;
    let bytesWritten = 0;   // running total streamed to disk (progress log)
    let target;
    if (fileHandle) {
        fileWritable = await fileHandle.createWritable();
        const sink = new WritableStream({
            // mediabunny emits { data: Uint8Array, position: number }
            async write(chunk) {
                await fileWritable.write({ type: 'write', position: chunk.position, data: chunk.data });
                bytesWritten = Math.max(bytesWritten, chunk.position + chunk.data.byteLength);
            },
        });
        target = new MediaBunny.StreamTarget(sink);
        Logger.log(`[PlatformCrypto] [${rel()}] streaming carrier to disk file`);
    } else {
        target = new MediaBunny.BufferTarget();
    }

    const output = new MediaBunny.Output({
        format: new MediaBunny.Mp4OutputFormat(),
        target,
    });

    // ── Video source — VideoSampleSource feeds raw RGBA frames directly, ──
    // bypassing the canvas GPU capture overhead of CanvasSource.
    // Hardware encoders are typically several times faster for 720p30, and
    // at QUALITY_HIGH bitrate the 16px B/W blocks stay fully readable — but
    // prefer-hardware is a hard requirement in mediabunny, so probe first
    // and fall back to the browser's own choice when unavailable.
    const hwEncode = await MediaBunny.canEncodeVideo('avc', {
        width: VIDEO_W, height: VIDEO_H, hardwareAcceleration: 'prefer-hardware',
    }).catch(() => false);
    Logger.log(`[PlatformCrypto] AVC hardware encoder available: ${hwEncode}`);

    const videoSampleSource = new MediaBunny.VideoSampleSource({
        codec:   'avc',
        quality: MediaBunny.QUALITY_HIGH,
        ...(hwEncode ? { hardwareAcceleration: 'prefer-hardware' } : {}),
    });

    // ── Audio source ───────────────────────────────────────────────────
    const supportedAudioCodecs = await MediaBunny.getEncodableAudioCodecs(['aac', 'flac', 'opus']);
    if (!supportedAudioCodecs.length) throw new Error('JJC4: no encodable audio codec');
    const audioCodec = supportedAudioCodecs[0];

    const audioSource = new MediaBunny.AudioSampleSource({
        codec: audioCodec,
        quality: new MediaBunny.Quality({ bitrate: 128_000 }),
    });

    output.addVideoTrack(videoSampleSource);
    output.addAudioTrack(audioSource);

    // No creation time in the carrier. Mediabunny stamps every file it
    // writes with the wall clock (mvhd/tkhd/mdhd), and for an encrypted
    // file that is metadata anyone holding it can read without the
    // password: exactly when it was made. Null writes 0 instead.
    output.setMetadataTags({ creationTime: null });

    t = performance.now();
    await output.start();
    Logger.log(`[PlatformCrypto] [${rel()}] output.start(): ${ms(t, performance.now())}`);

    // ── Feed audio (concurrently with the video loop below — the Output
    // interleaves both tracks and applies backpressure per source) ──────
    // Silence, now that the header travels in the video strip. The track
    // is kept because a carrier is meant to look like an ordinary video to
    // whatever re-encodes it, and silence costs nothing to synthesise.
    const audioPromise = (async () => {
        const ta = performance.now();
        const silence = new Float32Array(Math.ceil(totalAudioSec * AUDIO_SAMPLE_RATE));
        await feedAudio(audioSource, silence);
        Logger.log(`[PlatformCrypto] [${rel()}] feedAudio (${totalAudioSec.toFixed(1)}s silence): ${ms(ta, performance.now())}`);
    })();

    // ── Feed video frames ──────────────────────────────────────────────
    const frameDuration = 1 / FPS;
    let frameIdx = 0;

    // RS shards: data shards are zero-copy views of the ciphertext; only
    // the 25% parity is newly allocated. One shard per frame, no repeats.
    const t2 = performance.now();
    const shards = buildShards(ciphertext, plan);
    const shardOrder = schedule.filter((/** @type {CarrierSlot} */ slot) => slot.shard !== undefined);
    Logger.log(`[PlatformCrypto] [${rel()}] RS encode (${plan.totalShards} shards, ${plan.generations.length} generations): ${ms(t2, performance.now())}`);

    // Pre-render placeholder once: canvas → RGBA → I420.
    // I420 is H.264's native format — feeding it directly skips the per-frame
    // RGBA→I420 conversion the encoder would otherwise do, and cuts buffer size
    // from 3.7 MB (RGBA) to 1.4 MB (I420).
    t = performance.now();
    const tmpCanvas = createCanvas(VIDEO_W, VIDEO_H);
    const tmpCtx = /** @type {any} a new canvas's 2D context */ (tmpCanvas.getContext('2d'));
    drawPlaceholder(tmpCtx, hint);
    const placeholderRgba = tmpCtx.getImageData(0, 0, VIDEO_W, VIDEO_H).data;
    const placeholderI420 = rgbaToI420(placeholderRgba, VIDEO_W, VIDEO_H);
    const i420Frame       = new Uint8Array(I420_SIZE);
    // Built once per carrier: it inspects the placeholder to find which
    // block rows it can write a whole row at a time.
    const writeFrame      = makeFrameWriter(placeholderI420);
    Logger.log(`[PlatformCrypto] [${rel()}] placeholder pre-render + RGBA→I420: ${ms(t, performance.now())}`);
    Logger.log(`[PlatformCrypto] [${rel()}] STEP 6/6 — encoding carrier video (${totalFrames} frames, ${plan.totalShards} shards)${fileHandle ? ' → streaming to disk' : ''}`);

    const I420_LAYOUT = [
        { offset: 0,                    stride: VIDEO_W       },
        { offset: I420_Y_SIZE,          stride: VIDEO_W >> 1  },
        { offset: I420_Y_SIZE + I420_UV_SIZE, stride: VIDEO_W >> 1 },
    ];

    // Per-frame timing accumulators — reported every REPORT_EVERY frames
    const REPORT_EVERY = 300;
    let tMemcpy = 0, tPixelWrite = 0, tSampleCreate = 0, tVideoSourceAdd = 0;
    const loopStart = performance.now();
    let windowStart = loopStart;
    const fmtDur = (/** @type {number} */ sec) => sec >= 3600
        ? `${(sec / 3600).toFixed(1)}h`
        : sec >= 60 ? `${(sec / 60).toFixed(1)}m` : `${sec.toFixed(0)}s`;

    // The schedule says what every output frame carries: a header chunk, a
    // payload shard, or nothing. Shards are emitted in interleaved
    // round-robin order across generations, so a burst of heavily-quantized
    // frames (platforms encode bit-starved opening GOPs) spreads its damage
    // across generations rather than exhausting one generation's parity.
    const nData = shardOrder.length;
    let shardsWritten = 0;

    for (frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
        const slot = schedule[frameIdx];
        let frameData = placeholderI420;
        if (slot.header !== undefined || slot.shard !== undefined) {
            let ts;

            ts = performance.now();
            i420Frame.set(placeholderI420);
            tMemcpy += performance.now() - ts;

            ts = performance.now();
            if (slot.header !== undefined) {
                writeFrame(i420Frame, HEADER_INDEX_BASE + slot.header, headerChunks[slot.header]);
            } else {
                const shard = /** @type {number} */ (slot.shard);   // not a header, so a shard
                writeFrame(i420Frame, shard, shards[shard]);
                shardsWritten++;
            }
            tPixelWrite += performance.now() - ts;

            frameData = i420Frame;
        }

        let ts = performance.now();
        const sample = new MediaBunny.VideoSample(frameData, {
            format:      'I420',
            codedWidth:  VIDEO_W,
            codedHeight: VIDEO_H,
            timestamp:   frameIdx * frameDuration,
            duration:    frameDuration,
            layout:      I420_LAYOUT,
        });
        tSampleCreate += performance.now() - ts;

        ts = performance.now();
        await videoSampleSource.add(sample);
        tVideoSourceAdd += performance.now() - ts;
        sample.close();

        if ((frameIdx + 1) % REPORT_EVERY === 0) {
            const now = performance.now();
            const windowMs = now - windowStart;
            const done = frameIdx + 1;
            const pct = done / totalFrames;
            const elapsedSec = (now - loopStart) / 1000;
            const etaSec = elapsedSec / pct - elapsedSec; // linear extrapolation
            // ── Step progress: overall %, elapsed, ETA, throughput ──
            Logger.log(
                `[PlatformCrypto] [${rel()}] video ${(pct * 100).toFixed(1)}% ` +
                `— frame ${done}/${totalFrames} (shards ${shardsWritten}/${nData}) ` +
                `| elapsed ${fmtDur(elapsedSec)} ETA ${fmtDur(etaSec)} ` +
                `| ${(REPORT_EVERY / (windowMs / 1000)).toFixed(0)} fps` +
                (bytesWritten ? ` | ${(bytesWritten / 1048576).toFixed(0)}MB on disk` : '') +
                ` | memcpy=${tMemcpy.toFixed(0)}ms pixelWrite=${tPixelWrite.toFixed(0)}ms sampleCreate=${tSampleCreate.toFixed(0)}ms videoSourceAdd=${tVideoSourceAdd.toFixed(0)}ms`
            );
            tMemcpy = 0; tPixelWrite = 0; tSampleCreate = 0; tVideoSourceAdd = 0;
            windowStart = now;

            signal?.throwIfAborted();
            onProgress && onProgress(pct, {
                etaSec,
                elapsedSec,
                fps: REPORT_EVERY / (windowMs / 1000),
                framesDone: done,
                framesTotal: totalFrames,
            });
            await new Promise(r => setTimeout(r, 0));
        }
    }

    await audioPromise; // ensure the concurrent audio feed finished

    t = performance.now();
    videoSampleSource.close();
    audioSource.close();
    await output.finalize();
    Logger.log(`[PlatformCrypto] [${rel()}] output.finalize(): ${ms(t, performance.now())}`);

    // Streamed path: the writable is closed by finalize()'s stream close;
    // there is no in-RAM buffer to wrap, so signal completion with null.
    if (fileWritable) {
        return null;
    }

    const mp4Blob = new Blob([output.target.buffer], { type: 'video/mp4' });

    return mp4Blob;
}

/**
 * Create a 2D-capable canvas that also works inside workers.
 * @param {number} width
 * @param {number} height
 * @returns {HTMLCanvasElement|OffscreenCanvas}
 */
export function createCanvas(width, height) {
    if (typeof OffscreenCanvas !== 'undefined') {
        return new OffscreenCanvas(width, height);
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
}

/**
 * @param {any} audioSource - a MediaBunny AudioSampleSource
 * @param {Float32Array} float32Array
 */
async function feedAudio(audioSource, float32Array) {
    const MB = await _getMediaBunny();
    const CHUNK = AUDIO_SAMPLE_RATE; // 1-second slices
    let timestamp = 0;

    for (let offset = 0; offset < float32Array.length; offset += CHUNK) {
        const slice = float32Array.subarray(offset, Math.min(offset + CHUNK, float32Array.length));
        // Build the AudioSample from raw f32 data directly — no Web Audio
        // objects involved, so this also works inside workers.
        const sample = new MB.AudioSample({
            data: slice,
            format: 'f32-planar',
            numberOfChannels: 1,
            sampleRate: AUDIO_SAMPLE_RATE,
            timestamp,
        });
        await audioSource.add(sample);
        timestamp += sample.duration;
        sample.close();
    }
}

/**
 * @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} ctx
 * @param {string} [hint]
 */
function drawPlaceholder(ctx, hint) {
    // Black frame; data blocks are drawn on top by encodeFrame
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(0, 0, VIDEO_W, VIDEO_H);

    // Card centered on the full frame
    const cx = VIDEO_W / 2;
    const cy = VIDEO_H / 2;
    const hasHint = hint && hint.trim().length > 0;
    const cardW = 340;
    const cardPad = 22;
    // Heights derived from layout: pad(22)+lock(34)+title(28)+brand(22)+url(16)+pad(22)=144
    // + hint section: gap(22)+divider+gap(10)+hint(15)=47 → 191 total
    const cardH = hasHint ? 192 : 148;
    const cardX = Math.round(cx - cardW / 2);
    const cardY = Math.round(cy - cardH / 2);

    // Neobrutalist solid shadow
    ctx.fillStyle = '#00ff88';
    ctx.fillRect(cardX + 6, cardY + 6, cardW, cardH);

    // Card
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(cardX, cardY, cardW, cardH);
    ctx.strokeStyle = '#00ff88';
    ctx.lineWidth = 4;
    ctx.strokeRect(cardX + 2, cardY + 2, cardW - 4, cardH - 4);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    let ty = cardY + cardPad;

    ctx.font = '24px serif';
    ctx.fillStyle = '#00ff88';
    ctx.fillText('\u{1F512}', cx, ty);
    ty += 34;

    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('VIDEO IS ENCRYPTED', cx, ty);
    ty += 28;

    ctx.font = '14px Arial, sans-serif';
    ctx.fillStyle = '#00ff88';
    ctx.fillText('By JellyJump', cx, ty);
    ty += 22;

    ctx.font = '13px "Courier New", monospace';
    ctx.fillStyle = '#666666';
    ctx.fillText(config.domain, cx, ty);

    if (hasHint) {
        ty += 22;
        ctx.strokeStyle = '#333333';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cardX + cardPad, ty);
        ctx.lineTo(cardX + cardW - cardPad, ty);
        ctx.stroke();
        ty += 10;

        ctx.font = '12px "Courier New", monospace';
        ctx.fillStyle = '#b0b0b0';
        ctx.fillText(`Hint: ${hint}`, cx, ty);
    }
}

/**
 * Convert RGBA ImageData pixels to a packed I420 (YUV 4:2:0) Uint8Array.
 * Done once per encrypt call for the placeholder frame.
 * BT.601 full-range coefficients, integer arithmetic.
 * @param {Uint8ClampedArray} rgba
 * @param {number} width
 * @param {number} height
 * @returns {Uint8Array}
 */
function rgbaToI420(rgba, width, height) {
    const ySize  = width * height;
    const uvSize = (width >> 1) * (height >> 1);
    const i420   = new Uint8Array(ySize + uvSize * 2);
    i420.fill(128, ySize); // neutral chroma for U and V

    for (let row = 0; row < height; row++) {
        for (let col = 0; col < width; col++) {
            const pi = (row * width + col) * 4;
            const R = rgba[pi], G = rgba[pi + 1], B = rgba[pi + 2];
            i420[row * width + col] = (77 * R + 150 * G + 29 * B) >> 8;
            if (row & 1 || col & 1) continue; // U/V subsampled 2×2
            const uvOff = ySize + (row >> 1) * (width >> 1) + (col >> 1);
            i420[uvOff]           = ((-43 * R -  85 * G + 128 * B + 32768) >> 8);
            i420[uvOff + uvSize]  = ((128 * R - 107 * G -  21 * B + 32768) >> 8);
        }
    }
    return i420;
}

// Module-level mediabunny cache so feedAudio can use AudioSample.fromAudioBuffer
/** @type {any} */
let _MB;
/** @returns {Promise<any>} */
async function _getMediaBunny() {
    if (!_MB) _MB = (await import('../media/MediaBunny.js')).MediaBunny;
    return _MB;
}
