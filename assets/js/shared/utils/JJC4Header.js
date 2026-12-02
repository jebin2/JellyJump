// @ts-check
/**
 * The JJC4 carrier's header bytes (docs/adr/0011-encryption-format.md).
 *
 * Kept apart from PlatformCrypto, which needs a browser to make or read a
 * carrier, so the layout can be tested with fixed vectors in Node.
 *
 *   offset  size  field
 *        0     4  magic "JJC4" (ASCII)
 *        4     2  version, big-endian (6; 5 is still read)
 *        6     4  payload size in bytes, big-endian
 *       10     2  metadata size in bytes, big-endian
 *       12    16  PBKDF2 salt
 *       28    12  AES-CTR nonce
 *       40     4  PBKDF2 rounds, big-endian (version 5: unused random bytes,
 *                 and always 100,000 rounds)
 *       44    32  HMAC-SHA-256, over `macInput` (version 5: the ciphertext only)
 *       76     n  metadata, UTF-8 JSON: {rs: [data, parity], name?, type?, hint?}
 */

export const MAGIC = 'JJC4';
export const VERSION = 6;
/** The version before, whose carriers are still read. */
export const VERSION_5 = 5;
const VERSION_5_ROUNDS = 100_000;
/**
 * The rounds a version 6 header may ask for. They are read before anything
 * can be checked, so a made-up header must not be able to ask for hours of
 * work, nor for next to none.
 */
export const MIN_ROUNDS = 100_000;
export const MAX_ROUNDS = 10_000_000;
export const FIXED_SIZE = 76;
/** The payload size field is 32 bits. */
export const MAX_PAYLOAD = 0xFFFFFFFF;
/** The metadata size field is 16 bits. */
export const MAX_METADATA = 0xFFFF;

/**
 * @typedef {{rs?: number[], name?: string, type?: string, hint?: string}} Metadata
 * @typedef {{version: number, payloadSize: number, salt: Uint8Array, iv: Uint8Array,
 *            rounds: number, hmac: Uint8Array, metadata: Metadata}} Header
 */

/**
 * A version 6 header with its HMAC still zero: the HMAC covers the rest of
 * the header, so it is worked out from these bytes (`macInput`) and then put
 * in with `setHmac`.
 * @param {{payloadSize: number, salt: Uint8Array, iv: Uint8Array, rounds: number, metadata: Metadata}} fields
 *   of the IV, the first 12 bytes (the nonce) are kept
 * @returns {Uint8Array}
 */
export function encodeHeader({ payloadSize, salt, iv, rounds, metadata }) {
    if (!Number.isInteger(payloadSize) || payloadSize < 0 || payloadSize > MAX_PAYLOAD) {
        throw new Error(`File too large to encrypt: the format holds at most ${MAX_PAYLOAD} bytes.`);
    }
    if (salt.length !== 16 || iv.length !== 16) {
        throw new Error('JJC4 header: salt and IV must be 16 bytes');
    }
    if (!validRounds(rounds)) throw new Error(`JJC4 header: ${rounds} key rounds is out of range`);
    const meta = new TextEncoder().encode(JSON.stringify(metadata));
    if (meta.length > MAX_METADATA) throw new Error('JJC4 header: the file name and hint are too long');

    const bytes = new Uint8Array(FIXED_SIZE + meta.length);
    const view = new DataView(bytes.buffer);
    bytes.set(new TextEncoder().encode(MAGIC), 0);
    view.setUint16(4, VERSION, false);
    view.setUint32(6, payloadSize, false);
    view.setUint16(10, meta.length, false);
    bytes.set(salt, 12);
    bytes.set(iv.subarray(0, 12), 28);
    view.setUint32(40, rounds, false);
    bytes.set(meta, FIXED_SIZE);
    return bytes;
}

/** @param {number} rounds */
export function validRounds(rounds) {
    return Number.isInteger(rounds) && rounds >= MIN_ROUNDS && rounds <= MAX_ROUNDS;
}

/**
 * @param {Uint8Array} header changed in place
 * @param {Uint8Array} hmac
 */
export function setHmac(header, hmac) {
    if (hmac.length !== 32) throw new Error('JJC4 header: the HMAC must be 32 bytes');
    header.set(hmac, 44);
}

/**
 * What a version 6 HMAC is over: every header byte but the HMAC's own, then
 * the SHA-256 of the ciphertext. The hash stands in for the ciphertext
 * because Web Crypto signs one buffer, and joining the two would hold a
 * large file in memory twice.
 * @param {Uint8Array} header may run on past its end (zero padding)
 * @param {Uint8Array} ciphertextHash
 * @returns {Uint8Array}
 */
export function macInput(header, ciphertextHash) {
    const end = FIXED_SIZE + new DataView(header.buffer, header.byteOffset, header.byteLength).getUint16(10, false);
    if (header.length < end) throw new Error('JJC4 header: too short');
    const out = new Uint8Array(44 + (end - FIXED_SIZE) + ciphertextHash.length);
    out.set(header.subarray(0, 44), 0);
    out.set(header.subarray(FIXED_SIZE, end), 44);
    out.set(ciphertextHash, 44 + (end - FIXED_SIZE));
    return out;
}

/**
 * Read a header. The bytes may run on past it (zero padding to a whole
 * frame). Metadata that is not readable JSON reads as `{}`; the version is
 * returned for the caller to check.
 * @param {Uint8Array} bytes
 * @returns {Header}
 */
export function parseHeader(bytes) {
    if (bytes.length < FIXED_SIZE) throw new Error('JJC4 header: too short');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const metadataSize = view.getUint16(10, false);
    /** @type {Metadata} */
    let metadata = {};
    if (metadataSize > 0 && bytes.length >= FIXED_SIZE + metadataSize) {
        try {
            const parsed = JSON.parse(new TextDecoder().decode(bytes.subarray(FIXED_SIZE, FIXED_SIZE + metadataSize)));
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) metadata = parsed;
        } catch { /* not readable: no metadata */ }
    }
    const version = view.getUint16(4, false);
    return {
        version,
        payloadSize: view.getUint32(6, false),
        salt: bytes.slice(12, 28),
        iv: bytes.slice(28, 44),
        rounds: version === VERSION_5 ? VERSION_5_ROUNDS : view.getUint32(40, false),
        hmac: bytes.slice(44, 76),
        metadata,
    };
}

/**
 * The type to give the decrypted file. Whoever made the carrier can write
 * any type there (and, in version 5, whoever edited it: docs/adr/0011,
 * finding F1); only a media type is believed. A blob of type `text/html`
 * opened from the app would run as the app.
 * @param {unknown} type
 * @returns {string}
 */
export function safeMediaType(type) {
    if (typeof type === 'string' && /^(video|audio|image)\/[a-z0-9.+-]+$/i.test(type) && !/svg/i.test(type)) {
        return type;
    }
    return 'application/octet-stream';
}
