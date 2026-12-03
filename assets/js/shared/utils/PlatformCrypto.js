// @ts-check
/**
 * PlatformCrypto — JJC4 format
 *
 * A transcode-survivable encrypted video format.  The encrypted payload is
 * embedded INSIDE a carrier MP4's actual pixel and audio content so that
 * any platform's re-encoding cannot strip it.
 *
 * The video strip carries everything:
 *
 *   Header frames — the crypto parameters (salt, IV, HMAC, metadata), in
 *     frames marked by a reserved shard index, repeated once per second so
 *     losing a stretch of the carrier costs at most one copy.
 *
 *   Payload frames — the encrypted payload as 16×16-pixel black/white
 *     blocks across the frame. The payload is split into 395-byte shards
 *     protected by Reed–Solomon erasure coding (200 data + 50 parity per
 *     generation → 25% overhead, up to 20% of frames per generation may be
 *     lost). Survives H.264/H.265 transcoding at typical platform bitrates.
 *
 * Carrier MP4 structure:
 *   Video: 1280×720, 30 fps — placeholder card with the data blocks around it
 *   Audio: 48 kHz mono AAC silence, so the carrier looks like an ordinary
 *     video to whatever re-encodes it. It carries no data, and no longer sets
 *     the carrier's length.
 *
 * File size guideline:
 *   ~9.5 KB/sec of usable visual-strip capacity at 30 fps after 25% parity.
 *   Short-form platforms (≈140 s limit) → ≈1.3 MB max payload.
 *   Long-form platforms (≈10 min limit) → ≈5.7 MB max.
 *   Hard cap: the header's 32-bit payload size, 4 GiB. Shard indices are
 *   32-bit too, below the header range, so they never bind first.
 *
 * Crypto: AES-256-CTR + HMAC-SHA256 + PBKDF2, CryptoHelper.
 * Header layout: JJC4Header.js. Design and review: docs/adr/0011.
 * Detection: the "JJC4" magic in the header frames of the video strip.
 */

import { Logger } from './Logger.js';
import { CryptoHelper } from './CryptoHelper.js';
import {
    MAGIC, VERSION, VERSION_5, FIXED_SIZE, MAX_PAYLOAD,
    encodeHeader, setHmac, macInput, validRounds, parseHeader, safeMediaType,
} from './JJC4Header.js';
import {
    decodeFrame, decodeFrameFromLuma,
    planShards, interleavedShardOrder, assembleShardsRS,
    RS_DATA_SHARDS, RS_PARITY_SHARDS,
    DATA_BYTES_PER_FRAME, FPS, VIDEO_W, VIDEO_H,
    stripDurationSec,
} from './VisualStripCodec.js';
import { HEADER_INDEX_BASE, generateCarrierMp4, createCanvas } from './CarrierVideo.js';


// A full set of header frames is written this often. Each copy costs one frame
// -- 1/30 s -- against 13 s for a copy in the audio channel, so the header can
// be repeated dozens of times and still be far cheaper than it used to be.
const HEADER_EVERY = 30;
// Placeholder frames at the end, so a platform trimming the tail cannot eat a
// payload frame.
const TAIL_FRAMES = 15;
// How far into the carrier to look for a header before giving up. A copy sits
// at frame 0 and every HEADER_EVERY frames after it, so this covers several
// copies even if the opening ones were destroyed.
const HEADER_SCAN_FRAMES = 150;
// The frame header's shard index is uint32, so the format itself imposes no
// practical ceiling — up to 2^32-1 shards. Size is bounded by memory instead.
const MAX_TOTAL_SHARDS = 0xFFFFFFFF;

/** @typedef {import('./CarrierVideo.js').CarrierSlot} CarrierSlot */

export class PlatformCrypto {
    static MAGIC = MAGIC;

    /**
     * Payload size above which the carrier is streamed to a disk file instead
     * of assembled in RAM. BufferTarget accumulates the whole carrier as one
     * ArrayBuffer (~2 GB engine limit); at ~20× payload→carrier expansion,
     * ~64 MB of payload is a safe in-RAM ceiling. Larger payloads must supply
     * a writable stream (see options.target / options.fileStream).
     */
    static IN_RAM_PAYLOAD_LIMIT = 64 * 1024 * 1024;

    // ── Public API ────────────────────────────────────────────────────────────

    /**
     * Encrypt a file into a JJC4 carrier MP4.
     * @param {Blob} blob
     * @param {string} password
     * @param {Object} [options]
     * @param {string}   [options.filename]
     * @param {string}   [options.mimeType]
     * @param {string}   [options.hint]
     * @param {Function} [options.onProgress]  (0..1)
     * @param {AbortSignal} [options.signal]
     * @param {any} [options.fileHandle] - a FileSystemFileHandle; required above the in-memory limit
     * @returns {Promise<Blob|null>} the carrier; null when it was streamed to `fileHandle`
     */
    static async encrypt(blob, password, options = {}) {
        const { filename, mimeType, hint, onProgress, signal } = options;
        // `info` carries the rate and the estimate; callers that only want the
        // fraction can keep ignoring it.
        /** @type {(v: number, info?: Object) => void} */
        const progress = (v, info) => onProgress && onProgress(v, info);

        const t0 = performance.now();
        const ms = (/** @type {number} */ a, /** @type {number} */ b) => `${(b - a).toFixed(1)}ms`;

        Logger.log(`[PlatformCrypto] ──── ENCRYPT START — ${(blob.size / 1048576).toFixed(2)} MB ────`);
        const step = (/** @type {number} */ n, /** @type {string} */ msg) => Logger.log(`[PlatformCrypto] [t=${ms(t0, performance.now())}] STEP ${n}/6 — ${msg}`);
        progress(0);

        // ── Step 1: Derive keys + encrypt payload ─────────────────────────
        let t = performance.now();
        const salt = crypto.getRandomValues(new Uint8Array(CryptoHelper.SALT_SIZE));
        const iv   = crypto.getRandomValues(new Uint8Array(CryptoHelper.IV_SIZE));
        const rounds = CryptoHelper.PBKDF2_ITERATIONS;
        const { aesKey, hmacKey } = await CryptoHelper.deriveKeys(password, salt, rounds);
        step(1, `keys derived (PBKDF2) in ${ms(t, performance.now())}`);

        t = performance.now();
        const ciphertext = new Uint8Array(await blob.arrayBuffer());
        step(2, `read ${(ciphertext.length / 1048576).toFixed(2)} MB into memory in ${ms(t, performance.now())}`);

        t = performance.now();
        await CryptoHelper._xorRegion(ciphertext, 0, ciphertext.length, aesKey, iv, 0);
        step(3, `AES-256-CTR encrypt (${(ciphertext.length / 1048576).toFixed(2)} MB) in ${ms(t, performance.now())}`);
        progress(0.25);

        // ── Step 2: Build the header (layout in JJC4Header.js) ─────────────
        /** @type {import('./JJC4Header.js').Metadata} */
        const metadata = { rs: [RS_DATA_SHARDS, RS_PARITY_SHARDS] }; // v4 RS params
        if (filename) metadata.name = filename;
        if (mimeType)  metadata.type = mimeType;
        if (hint)      metadata.hint = hint;
        const payloadSize = ciphertext.length;
        if (payloadSize > MAX_PAYLOAD) {
            throw new Error(`File too large to encrypt: ${(payloadSize / 1073741824).toFixed(1)} GB; the format holds at most 4 GB.`);
        }

        // v4 shard plan — encoder and decoder derive the identical plan from
        // (payloadSize, rs) alone, so nothing else needs to travel in-band.
        const plan = planShards(payloadSize);
        if (plan.totalShards > MAX_TOTAL_SHARDS) {
            throw new Error(`File too large to encrypt: ${(payloadSize / 1048576).toFixed(1)} MB exceeds the format's shard limit.`);
        }
        // Above the in-RAM ceiling the carrier must stream to a disk file
        // (BufferTarget can't hold a >2 GB ArrayBuffer). The caller supplies a
        // FileSystemFileHandle via options.fileHandle for that path.
        const streamToDisk = payloadSize > PlatformCrypto.IN_RAM_PAYLOAD_LIMIT;
        if (streamToDisk && !options.fileHandle) {
            throw new Error(`File too large to encrypt in memory: ${(payloadSize / 1048576).toFixed(1)} MB. A save location is required to stream the carrier to disk.`);
        }

        t = performance.now();
        const headerBytes = encodeHeader({ payloadSize, salt, iv, rounds, metadata });
        setHmac(headerBytes, await CryptoHelper._computeHmac(hmacKey,
            macInput(headerBytes, await CryptoHelper.sha256(ciphertext))));
        step(4, `HMAC-SHA256 over the header and the ciphertext in ${ms(t, performance.now())}`);
        progress(0.35);

        // The header rides in the video strip, split across as many frames as
        // it needs -- one, unless the filename and hint are long.
        // Padded to a full frame's worth: the frame CRC covers all
        // DATA_BYTES_PER_FRAME bytes, and the decoder reads back a full-length
        // zero-padded array, so a short chunk here would fail its own CRC.
        /** @type {Uint8Array[]} */
        const headerChunks = [];
        for (let off = 0; off < headerBytes.length; off += DATA_BYTES_PER_FRAME) {
            const chunk = new Uint8Array(DATA_BYTES_PER_FRAME);
            chunk.set(headerBytes.subarray(off, Math.min(off + DATA_BYTES_PER_FRAME, headerBytes.length)));
            headerChunks.push(chunk);
        }
        Logger.log(`[PlatformCrypto] Header — ${headerBytes.length} B (fixed=${FIXED_SIZE} meta=${headerBytes.length - FIXED_SIZE}) in ${headerChunks.length} frame(s)`);

        // ── Step 3: Lay out the carrier's frames ───────────────────────────
        // Header copies are interleaved through the payload rather than massed
        // at the front, so a burst of damage cannot take every copy with it.
        const shardOrder = interleavedShardOrder(plan);
        /** @type {CarrierSlot[]} */
        const schedule = [];
        let nextShard = 0;
        while (nextShard < shardOrder.length) {
            for (let c = 0; c < headerChunks.length; c++) schedule.push({ header: c });
            for (let i = 0; i < HEADER_EVERY && nextShard < shardOrder.length; i++) {
                schedule.push({ shard: shardOrder[nextShard++] });
            }
        }
        for (let c = 0; c < headerChunks.length; c++) schedule.push({ header: c });
        for (let i = 0; i < TAIL_FRAMES; i++) schedule.push({});

        const totalFrames = schedule.length;
        const videoSec    = totalFrames / FPS;
        const headerCopies = Math.ceil(shardOrder.length / HEADER_EVERY) + 1;

        step(5, `planned carrier: payload=${(payloadSize/1048576).toFixed(2)}MB → ${plan.totalShards} shards (${plan.generations.length} gen), ${videoSec.toFixed(1)}s video, ${totalFrames} frames (${headerCopies} header copies)`);
        // Loud heads-up when the carrier will be very long — the encode time
        // and file size scale linearly with frame count, so this is where a
        // multi-GB payload turns into an hours-long job.
        if (videoSec > 600) {
            const encMin = (totalFrames / 500 / 60).toFixed(0); // ~500 fps observed
            Logger.warn(`[PlatformCrypto] ⚠ large carrier: ${(videoSec/3600).toFixed(1)}h video, ${totalFrames} frames — encode will take roughly ${encMin} min and the output file will be very large.`);
        }
        progress(0.40);

        // ── Step 4: Generate carrier MP4 ─────────────────────────────────
        const mp4Blob = await generateCarrierMp4({
            ciphertext,
            plan,
            headerChunks,
            schedule,
            hint,
            signal,
            t0,
            fileHandle: options.fileHandle,   // present → stream carrier to disk
            onProgress: (/** @type {number} */ v, /** @type {Object|undefined} */ info) => progress(0.40 + v * 0.55, info),
        });

        progress(1);
        const totalMs = performance.now() - t0;
        if (mp4Blob) {
            Logger.log(`[PlatformCrypto] ──── ENCRYPT DONE — ${(mp4Blob.size/1048576).toFixed(2)} MB in ${(totalMs/1000).toFixed(1)}s ────`);
        } else {
            Logger.log(`[PlatformCrypto] ──── ENCRYPT DONE — streamed to disk in ${(totalMs/1000).toFixed(1)}s ────`);
        }
        return mp4Blob; // null when streamed straight to a disk file
    }

    /**
     * Decrypt a JJC4 carrier MP4.
     * @param {Blob} blob
     * @param {string} password
     * @param {Function} [onProgress]
     * @param {AbortSignal} [signal]
     * @returns {Promise<{blob: Blob, metadata: Object}>}
     */
    static async decrypt(blob, password, onProgress, signal) {
        /** @type {(v: number, info?: Object) => void} */
        const progress = (v, info) => onProgress && onProgress(v, info);
        const scanStart = performance.now();
        Logger.log(`[PlatformCrypto] DECRYPT start — ${blob.size} bytes`);
        progress(0);

        const { MediaBunny } = await import('../media/MediaBunny.js');

        const blobSource = new MediaBunny.BlobSource(blob);
        const input = new MediaBunny.Input({
            source: blobSource,
            formats: MediaBunny.ALL_FORMATS,
        });

        // ── Step 1: Read the header ───────────────────────────────────────
        const videoTracks = await input.getVideoTracks();
        if (!videoTracks.length) throw new Error('JJC4: no video track found');
        const videoTrack = videoTracks[0];

        const headerBytes = await PlatformCrypto._readVideoHeader(MediaBunny, videoTrack);
        if (!headerBytes) {
            throw new Error('No JellyJump header found in this video. Either it is not an '
                + 'encrypted carrier, or it was made before the header moved into the '
                + 'video strip and can no longer be read.');
        }
        progress(0.15);

        const { version, payloadSize, salt, iv, rounds, hmac: storedHmac, metadata } = parseHeader(headerBytes);

        // No file name or hint in the log: the ring is what a bug report copies.
        Logger.log(`[PlatformCrypto] Header parsed — version=${version} payloadSize=${payloadSize} B, meta=${Object.keys(metadata).join(',')}`);
        progress(0.20);

        // Reed–Solomon shards — derive the identical plan the encoder used
        // from (payloadSize, rs) alone.
        if (version > VERSION) {
            throw new Error('This video was encrypted by a newer version of JellyJump. Update to open it.');
        }
        if (version !== VERSION && version !== VERSION_5) {
            throw new Error(`Unsupported JJC version ${version} (this build reads ${VERSION_5} and ${VERSION}). `
                + 'Carriers made before the header moved into the video strip cannot be read.');
        }
        if (!validRounds(rounds)) {
            throw new Error('Integrity check failed. The file was changed after it was encrypted.');
        }
        const rs = Array.isArray(metadata.rs) && metadata.rs.length === 2
            ? metadata.rs : [RS_DATA_SHARDS, RS_PARITY_SHARDS];
        const plan = planShards(payloadSize, rs[0], rs[1]);
        const shardSlots = new Array(plan.totalShards).fill(null);
        const genOf = new Uint16Array(plan.totalShards);
        plan.generations.forEach((g, gi) => genOf.fill(gi, g.start, g.start + g.k + g.m));
        const genHave = new Uint32Array(plan.generations.length);
        let gensComplete = 0;
        Logger.log(`[PlatformCrypto] RS plan — ${plan.totalShards} shards, ${plan.generations.length} generation(s), rs=[${rs}]`);

        // ── Step 2: Decode visual strip ───────────────────────────────────
        const duration   = await videoTrack.computeDuration();
        const numFrames  = Math.round(duration * FPS);

        const decodeSample = PlatformCrypto._makeFrameDecoder();

        let frameCount = 0;

        // Iterate the track's ACTUAL frames — never sample at computed
        // timestamps. WebM stores timestamps in integer milliseconds, so
        // sampling at exact i/30 s falls just before every third stored
        // timestamp and silently returns the previous frame, losing ⅓ of all
        // shards. Each frame self-identifies via its header, so decoding
        // needs no timing assumptions at all.
        /** @type {any} vendored MediaBunny, not type-checked */
        const videoSink = new MediaBunny.VideoSampleSink(videoTrack);
        for await (const sample of videoSink.samples()) {
            const decoded = await decodeSample(sample);
            if (decoded && decoded.valid && decoded.shardIndex < HEADER_INDEX_BASE) {
                // CRC-valid frames fill shard slots; failed/absent frames are
                // erasures — Reed–Solomon heals them at assembly. Header
                // frames carry a reserved index and are not shards.
                const idx = decoded.shardIndex;
                if (idx < plan.totalShards && !shardSlots[idx]) {
                    shardSlots[idx] = decoded.data;
                    const gi = genOf[idx];
                    if (++genHave[gi] === plan.generations[gi].k) gensComplete++;
                }
            }
            sample.close();
            frameCount++;

            // Early exit — every generation has ≥ k shards, so RS can finish.
            if (gensComplete === plan.generations.length) {
                Logger.log(`[PlatformCrypto] Early exit — all ${plan.generations.length} generation(s) recoverable at frame ${frameCount}/${numFrames}`);
                break;
            }

            if (frameCount % 30 === 0) {
                signal?.throwIfAborted();
                let have = 0;
                for (let gi = 0; gi < genHave.length; gi++) {
                    have += Math.min(genHave[gi], plan.generations[gi].k);
                }
                const pct = have / plan.totalDataShards;
                const elapsedSec = (performance.now() - scanStart) / 1000;
                progress(0.20 + pct * 0.55, pct > 0.02 ? {
                    etaSec: elapsedSec / pct - elapsedSec,
                    elapsedSec,
                    fps: frameCount / Math.max(elapsedSec, 0.001),
                    framesDone: frameCount,
                    framesTotal: numFrames,
                } : undefined);
                await new Promise(r => setTimeout(r, 0));
            }
        }

        Logger.log(`[PlatformCrypto] Frame scan done — ${frameCount} frames read (${numFrames} total)`);
        progress(0.75);

        const ciphertext = assembleShardsRS(shardSlots, plan, payloadSize);
        Logger.log(`[PlatformCrypto] Ciphertext assembled — ${ciphertext.length} B`);
        progress(0.82);

        // ── Step 3: Verify HMAC + decrypt ────────────────────────────────
        const { aesKey, hmacKey } = await CryptoHelper.deriveKeys(password, salt, rounds);
        Logger.log('[PlatformCrypto] Keys derived');

        // Version 5 signed the ciphertext alone.
        const computedHmac = await CryptoHelper._computeHmac(hmacKey, version === VERSION_5
            ? ciphertext
            : macInput(headerBytes, await CryptoHelper.sha256(ciphertext)));
        if (!CryptoHelper._constantTimeEqual(storedHmac, computedHmac)) {
            throw new Error('Wrong password, or the file is damaged (integrity check failed).');
        }
        Logger.log('[PlatformCrypto] HMAC OK — decrypting…');
        progress(0.90);

        const plaintext = new Uint8Array(ciphertext);
        await CryptoHelper._xorRegion(plaintext, 0, plaintext.length, aesKey, iv, 0);

        const outputType = safeMediaType(metadata.type);
        Logger.log(`[PlatformCrypto] DECRYPT done — ${plaintext.length} B (type=${outputType})`);
        progress(1);
        return { blob: new Blob([plaintext], { type: outputType }), metadata };
    }

    /**
     * Read the JJC header out of the video strip.
     *
     * Header frames are ordinary frames carrying a reserved shard index, so
     * they verify themselves with the same CRC as every other frame and need
     * no separate trust. Only the opening stretch of the carrier is searched:
     * a copy is written every HEADER_EVERY frames, so if none has turned up by
     * then this is a v4 file whose header lives in the audio tones instead.
     * @returns {Promise<Uint8Array|null>}
     */
    static async _readVideoHeader(/** @type {any} */ MediaBunny, /** @type {any} */ videoTrack) {
        const decodeSample = PlatformCrypto._makeFrameDecoder();
        const chunks = new Map();
        let expected = null;
        let scanned = 0;

        for await (const sample of new MediaBunny.VideoSampleSink(videoTrack).samples()) {
            const decoded = await decodeSample(sample);
            sample.close();
            if (decoded && decoded.valid && decoded.shardIndex >= HEADER_INDEX_BASE) {
                const chunkIndex = decoded.shardIndex - HEADER_INDEX_BASE;
                if (!chunks.has(chunkIndex)) chunks.set(chunkIndex, decoded.data);
                // Chunk 0 carries the length fields, so it says how many
                // chunks the whole header occupies.
                if (expected === null && chunks.has(0)) {
                    const first = chunks.get(0);
                    const dv = new DataView(first.buffer, first.byteOffset);
                    const total = 76 + dv.getUint16(10, false);
                    expected = Math.ceil(total / DATA_BYTES_PER_FRAME);
                }
                if (expected !== null && chunks.size >= expected) break;
            }
            if (++scanned >= HEADER_SCAN_FRAMES) break;
        }

        if (expected === null || chunks.size < expected) return null;

        const first = chunks.get(0);
        const total = 76 + new DataView(first.buffer, first.byteOffset).getUint16(10, false);
        const headerBytes = new Uint8Array(total);
        for (let i = 0; i < expected; i++) {
            const chunk = chunks.get(i);
            if (!chunk) return null;
            headerBytes.set(chunk.subarray(0, Math.min(chunk.length, total - i * DATA_BYTES_PER_FRAME)),
                i * DATA_BYTES_PER_FRAME);
        }
        if (new TextDecoder().decode(headerBytes.subarray(0, 4)) !== MAGIC) return null;
        Logger.log(`[PlatformCrypto] Header read from the video strip — ${total} B in ${expected} chunk(s), ${scanned} frames scanned`);
        return headerBytes;
    }

    /**
     * A frame decoder that reads each sample by the cheapest route it allows.
     *
     * A decoded sample is already I420, and its first plane is the very luma
     * the encoder wrote, so copying it out skips the canvas entirely. A
     * carrier a platform re-encoded at a smaller size cannot take that route,
     * because the block grid is in VIDEO_W × VIDEO_H coordinates, so it goes
     * through a canvas, which scales it back on the way. Returned as a factory
     * so the canvas and the buffer are made once per scan rather than per
     * frame.
     * @returns {(sample: any) => Promise<{shardIndex: number, data: Uint8Array, valid: boolean}|null>}
     */
    static _makeFrameDecoder() {
        /** @type {HTMLCanvasElement|OffscreenCanvas|null} */
        let canvas = null;
        /** @type {any} a 2D context of either kind of canvas */
        let ctx = null;
        /** @type {Uint8Array|null} */
        let buf = null;
        return async (/** @type {any} */ sample) => {
            if (sample.displayWidth === VIDEO_W && sample.displayHeight === VIDEO_H) {
                const size = sample.allocationSize();
                if (!buf || buf.length < size) buf = new Uint8Array(size);
                const layout = await sample.copyTo(buf);
                return decodeFrameFromLuma(buf, layout?.[0]?.stride ?? VIDEO_W);
            }
            if (!ctx) {
                canvas = createCanvas(VIDEO_W, VIDEO_H);
                ctx = canvas.getContext('2d', { willReadFrequently: true });
            }
            sample.draw(ctx, 0, 0, VIDEO_W, VIDEO_H);
            return decodeFrame(ctx.getImageData(0, 0, VIDEO_W, VIDEO_H));
        };
    }

    /**
     * Is this blob a JJC4 carrier? Cheap enough to ask before playing anything.
     *
     * Asks the video, not the audio: readMetadata has to decode the whole
     * audio track to read the header tones, which is far too slow to do to
     * every file someone opens. A carrier's very first frames are data frames,
     * and each one carries a sync byte and a CRC over its own contents, so one
     * decoded frame answers the question — and a CRC-32 agreeing by chance is
     * a 1-in-4-billion event, which no ordinary video will produce.
     *
     * Returns false rather than throwing for anything unreadable: this runs on
     * the way to playing a file, where "not a carrier" and "not openable" lead
     * to the same place.
     * @param {Blob} blob
     * @param {number} [maxFrames] frames to try before giving up
     * @returns {Promise<boolean>}
     */
    static async looksLikeCarrier(blob, maxFrames = 4) {
        let input = null;
        try {
            const { MediaBunny } = await import('../media/MediaBunny.js');
            input = new MediaBunny.Input({
                source: new MediaBunny.BlobSource(blob),
                formats: MediaBunny.ALL_FORMATS,
            });
            const videoTracks = await input.getVideoTracks();
            if (!videoTracks.length) return false;

            const decodeSample = PlatformCrypto._makeFrameDecoder();
            let seen = 0;
            /** @type {any} vendored MediaBunny, not type-checked */
            const sink = new MediaBunny.VideoSampleSink(videoTracks[0]);
            for await (const sample of sink.samples()) {
                const decoded = await decodeSample(sample);
                sample.close();
                if (decoded && decoded.valid) return true;
                if (++seen >= maxFrames) return false;
            }
            return false;
        } catch {
            return false;
        } finally {
            input?.dispose?.();
        }
    }

    /**
     * Read metadata from a JJC4 file without decrypting the payload.
     * Returns null if not a JJC4 file.
     *
     * Takes a URL as readily as a Blob, because this only reads a header: made
     * to download first, asking whether a remote episode happens to be an
     * encrypted carrier cost the whole file before the dialog could open.
     * @param {Blob|string} source a Blob, or a URL to read in place
     * @returns {Promise<Object|null>}
     */
    static async readMetadata(source) {
        try {
            const { MediaBunny } = await import('../media/MediaBunny.js');
            const input = new MediaBunny.Input({
                source: typeof source === 'string'
                    ? new MediaBunny.UrlSource(source)
                    : new MediaBunny.BlobSource(source),
                formats: MediaBunny.ALL_FORMATS,
            });

            const videoTracks = await input.getVideoTracks();
            if (!videoTracks.length) return null;
            const headerBytes = await PlatformCrypto._readVideoHeader(MediaBunny, videoTracks[0]);
            if (!headerBytes) return null;

            return parseHeader(headerBytes).metadata;
        } catch (e) {
            Logger.log(`[PlatformCrypto] readMetadata: ${/** @type {Error} */ (e).message}`);
            return null;
        }
    }

    /**
     * Estimated video duration (seconds) for a given plaintext file size.
     * @param {number} fileSize
     * @returns {number}
     */
    static estimatedDuration(fileSize) {
        // Payload frames, plus one header copy per HEADER_EVERY of them, plus
        // the tail. Nothing depends on the audio any more.
        const dataFrames   = stripDurationSec(fileSize) * FPS;
        const headerFrames = Math.ceil(dataFrames / HEADER_EVERY) + 1;
        return (dataFrames + headerFrames + TAIL_FRAMES) / FPS;
    }
}
