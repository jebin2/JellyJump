/**
 * Fixed test vectors for the JJC4 encryption (docs/adr/0011, plan O7).
 *
 * The encrypt-test suite checks that the app gives back what it was given;
 * that would still pass if both directions changed together, and every
 * carrier already shared would stop opening. These pin the format: key
 * derivation, the keystream, the HMAC and the header bytes, against values
 * worked out with Node's own crypto (an implementation the app does not use).
 *
 *   node scripts/crypto-vectors-test.mjs
 */
import { pbkdf2Sync, createCipheriv, createHmac, createHash } from 'node:crypto';
import { CryptoHelper } from '../assets/js/shared/utils/CryptoHelper.js';
import {
    encodeHeader, setHmac, macInput, validRounds, parseHeader, safeMediaType,
    MAGIC, VERSION, FIXED_SIZE, MAX_PAYLOAD, MIN_ROUNDS, MAX_ROUNDS,
} from '../assets/js/shared/utils/JJC4Header.js';

let pass = 0, fail = 0;
const check = (ok, label) => {
    if (ok) { pass++; console.log(`  PASS  ${label}`); }
    else { fail++; console.log(`  FAIL  ${label}`); }
};
const hex = (bytes) => Buffer.from(bytes).toString('hex');
const unhex = (s) => new Uint8Array(Buffer.from(s, 'hex'));

// ── The version 5 vector (carriers already shared; still read) ───────────────────────────────────────────────────────────
const PASSWORD = 'correct horse battery staple';
const SALT = unhex('000102030405060708090a0b0c0d0e0f');
const IV = unhex('f0f1f2f3f4f5f6f7f8f9fafb00000000');
const PLAINTEXT = new TextEncoder().encode('JellyJump JJC4 test vector: 47 bytes of text..!');
const AES_KEY = '49d49c25f597846209f0d92e7770ab64e1c75e94b4ce6c509265ee67175d2a1e';
const MAC_KEY = '774b608062dc707de6ae4a581af6282218af5793bd94e935a75bb21f74f7848c';
const CIPHERTEXT = '1e42189d83ec77521dbe6433313130a8f7ba062b7ee3bd0469a3eb49128633b420c2aaaa626ec2cca7f97765ebc1ee';
const HMAC = '5986b8eb9ed7140d0010388377b01adf238d0b340eba0d5fe5d985a835eb9d08';

console.log('\nthe vector itself, from node:crypto');
{
    check(PLAINTEXT.length === 47, 'plaintext is 47 bytes: not a whole number of AES blocks');
    const bits = pbkdf2Sync(PASSWORD, SALT, 100_000, 64, 'sha256');
    check(hex(bits.subarray(0, 32)) === AES_KEY && hex(bits.subarray(32)) === MAC_KEY,
        'PBKDF2-SHA-256, 100,000 rounds, 512 bits: AES key then HMAC key');
    const cipher = createCipheriv('aes-256-ctr', bits.subarray(0, 32), IV);
    const ct = Buffer.concat([cipher.update(PLAINTEXT), cipher.final()]);
    check(hex(ct) === CIPHERTEXT, 'AES-256-CTR from the IV as the first counter block');
    check(createHmac('sha256', bits.subarray(32)).update(ct).digest('hex') === HMAC, 'HMAC-SHA-256 over the ciphertext');
}

console.log('\nCryptoHelper gives the same');
const { aesKey, hmacKey } = await CryptoHelper.deriveKeys(PASSWORD, SALT, 100_000);
{
    check(CryptoHelper.PBKDF2_ITERATIONS === 600_000 && CryptoHelper.SALT_SIZE === 16 && CryptoHelper.IV_SIZE === 16,
        'parameters as in the ADR');
    const data = PLAINTEXT.slice();
    await CryptoHelper._xorRegion(data, 0, data.length, aesKey, IV, 0);
    check(hex(data) === CIPHERTEXT, 'encrypting the plaintext gives the ciphertext');
    const mac = await CryptoHelper._computeHmac(hmacKey, data);
    check(hex(mac) === HMAC, 'the HMAC matches');
    check(CryptoHelper._constantTimeEqual(mac, unhex(HMAC)) && !CryptoHelper._constantTimeEqual(mac, unhex(HMAC.replace(/.$/, '0'))),
        'the HMAC comparison accepts the right tag and refuses one changed in its last byte');

    // Decrypting a piece from the middle, as a streamed read would.
    const piece = unhex(CIPHERTEXT).slice(20, 41);
    await CryptoHelper._xorRegion(piece, 0, piece.length, aesKey, IV, 20);
    check(new TextDecoder().decode(piece) === new TextDecoder().decode(PLAINTEXT.slice(20, 41)),
        'decrypting from byte 20 (mid-block) gives the same bytes');

    const back = unhex(CIPHERTEXT);
    await CryptoHelper._xorRegion(back, 0, back.length, aesKey, IV, 0);
    check(hex(back) === hex(PLAINTEXT), 'decrypting gives the plaintext back');
}

console.log('\nthe counter block');
{
    const block = CryptoHelper._buildCounter(unhex('f0f1f2f3f4f5f6f7f8f9fafbdeadbeef'), 16 * 0x01020304 + 5);
    check(hex(block) === 'f0f1f2f3f4f5f6f7f8f9fafb01020304',
        'the first 12 IV bytes are the nonce; the last 4 are the block number, big-endian; the IV\'s own last 4 are not used');
    const data = PLAINTEXT.slice();
    await CryptoHelper._xorRegion(data, 0, data.length, aesKey, unhex('f0f1f2f3f4f5f6f7f8f9fafbffffffff'), 0);
    check(hex(data) === CIPHERTEXT, 'so an IV differing only there gives the same ciphertext (96 random bits of nonce)');
}

const META = { rs: [200, 50], name: 'clip.mp4', type: 'video/mp4', hint: 'say friend' };
const META_HEX = hex(new TextEncoder().encode(JSON.stringify(META)));

console.log('\nthe version 5 header, read as before');
{
    const HEADER5 = '4a4a4334' + '0005' + '0000002f' + '0048'
        + '000102030405060708090a0b0c0d0e0f'
        + 'f0f1f2f3f4f5f6f7f8f9fafb00000000'
        + HMAC + META_HEX;
    const h = parseHeader(unhex(HEADER5));
    check(h.version === 5 && h.payloadSize === 47 && hex(h.salt) === hex(SALT) && hex(h.iv) === hex(IV) && hex(h.hmac) === HMAC
        && JSON.stringify(h.metadata) === JSON.stringify(META), 'every field');
    check(h.rounds === 100_000, 'with 100,000 rounds, whatever its unused IV bytes hold');
}

// ── The version 6 vector ─────────────────────────────────────────────────
// Same password, salt, nonce and text; 600,000 rounds, kept in the header
// after the nonce, and an HMAC over the header as well.
const AES_KEY6 = 'ef177144eec9420cbc1093d2a8b344a92bc506d0d4ec9c028dd19f8324d8c1e6';
const MAC_KEY6 = '0dfdc1b0fa4770d8351f72180401ea727d02dfd1d37e753361e8425f304d3293';
const CIPHERTEXT6 = '5d251e1ae280d686e8a3bfcbd4f891a96949a0234a286a136d71e561578d8b5c81c4b0d49a91443db7bd5560cf0fe5';
const HMAC6 = '39fbf20ae9247ee028528e98a0f60f5feed7cb0120b7aabd386e4eba62265022';
const BEFORE_HMAC6 = '4a4a4334' + '0006' + '0000002f' + '0048'
    + '000102030405060708090a0b0c0d0e0f'
    + 'f0f1f2f3f4f5f6f7f8f9fafb' + '000927c0';

console.log('\nthe version 6 vector, from node:crypto');
{
    const bits = pbkdf2Sync(PASSWORD, SALT, 600_000, 64, 'sha256');
    check(hex(bits.subarray(0, 32)) === AES_KEY6 && hex(bits.subarray(32)) === MAC_KEY6, 'the keys, from 600,000 rounds');
    const cipher = createCipheriv('aes-256-ctr', bits.subarray(0, 32), IV);
    const ct = Buffer.concat([cipher.update(PLAINTEXT), cipher.final()]);
    check(hex(ct) === CIPHERTEXT6, 'the ciphertext');
    const signed = Buffer.concat([unhex(BEFORE_HMAC6), unhex(META_HEX), createHash('sha256').update(ct).digest()]);
    check(createHmac('sha256', bits.subarray(32)).update(signed).digest('hex') === HMAC6,
        'the HMAC: the header up to it, the metadata, then the SHA-256 of the ciphertext');
}

console.log('\nthe app writes and reads the same');
{
    check(MAGIC === 'JJC4' && VERSION === 6 && FIXED_SIZE === 76, 'magic JJC4, version 6, 76 fixed bytes');
    const keys = await CryptoHelper.deriveKeys(PASSWORD, SALT, 600_000);
    const ct = PLAINTEXT.slice();
    await CryptoHelper._xorRegion(ct, 0, ct.length, keys.aesKey, IV, 0);
    check(hex(ct) === CIPHERTEXT6, 'the ciphertext');
    const tagOf = async (header, data = ct) => hex(await CryptoHelper._computeHmac(keys.hmacKey, macInput(header, await CryptoHelper.sha256(data))));

    // An IV whose last 4 bytes are random, as the app makes it: not written.
    const iv = unhex('f0f1f2f3f4f5f6f7f8f9fafbdeadbeef');
    const bytes = encodeHeader({ payloadSize: 47, salt: SALT, iv, rounds: 600_000, metadata: META });
    setHmac(bytes, unhex(await tagOf(bytes)));
    check(hex(bytes) === BEFORE_HMAC6 + HMAC6 + META_HEX, 'the header bytes are exactly the vector');

    const padded = new Uint8Array(bytes.length + 300);
    padded.set(bytes);
    const h = parseHeader(padded);
    check(h.version === 6 && h.payloadSize === 47 && h.rounds === 600_000 && hex(h.salt) === hex(SALT)
        && hex(h.iv.subarray(0, 12)) === hex(IV.subarray(0, 12)) && hex(h.hmac) === HMAC6,
        'read back, with the zero padding of a whole frame after it');
    check(JSON.stringify(h.metadata) === JSON.stringify(META), 'the metadata reads back');
    check(await tagOf(padded) === HMAC6, 'and the HMAC is the same with the padding');

    // F1: every byte of the header but the HMAC's own is signed. (Changing
    // the metadata size moves the end, which macInput may refuse outright.)
    let unsigned = 0;
    for (let i = 0; i < bytes.length; i++) {
        if (i >= 44 && i < 76) continue;
        const changed = bytes.slice();
        changed[i] ^= 1;
        const tag = await tagOf(changed).catch(() => 'refused');
        if (tag === HMAC6) unsigned++;
    }
    check(unsigned === 0, 'changing any one byte of the header changes the HMAC');
    const other = ct.slice();
    other[46] ^= 1;
    check(await tagOf(bytes, other) !== HMAC6, 'so does changing the ciphertext');

    const broken = bytes.slice();
    broken[FIXED_SIZE] = 0x7b + 1; // not JSON any more
    check(JSON.stringify(parseHeader(broken).metadata) === '{}', 'metadata that is not JSON reads as none');
    const arrayMeta = encodeHeader({ payloadSize: 1, salt: SALT, iv: IV, rounds: 600_000, metadata: /** @type {any} */ ([1]) });
    check(JSON.stringify(parseHeader(arrayMeta).metadata) === '{}', 'metadata that is not an object reads as none');

    let threw = '';
    try { parseHeader(bytes.slice(0, 75)); } catch (e) { threw = e.message; }
    check(/too short/.test(threw), 'a header shorter than 76 bytes is refused');
}

console.log('\nlimits');
{
    const fields = { salt: SALT, iv: IV, rounds: 600_000, metadata: {} };
    const refuses = (f) => { try { encodeHeader(f); return false; } catch { return true; } };
    check(!refuses({ ...fields, payloadSize: MAX_PAYLOAD }), 'a payload of 2^32-1 bytes fits the size field');
    check(refuses({ ...fields, payloadSize: MAX_PAYLOAD + 1 }), 'one byte more is refused, not written as a wrapped size');
    check(refuses({ ...fields, payloadSize: 1, salt: SALT.slice(0, 8) }), 'a short salt is refused');
    check(refuses({ ...fields, payloadSize: 1, metadata: { hint: 'x'.repeat(70000) } }), 'metadata over 64 KB is refused');
    check(validRounds(MIN_ROUNDS) && validRounds(MAX_ROUNDS) && !validRounds(MIN_ROUNDS - 1) && !validRounds(MAX_ROUNDS + 1)
        && !validRounds(0xFFFFFFFF), 'a header cannot ask for hours of key rounds, nor for next to none');
}

console.log('\nthe decrypted file\'s type');
{
    check(safeMediaType('video/mp4') === 'video/mp4' && safeMediaType('audio/webm') === 'audio/webm'
        && safeMediaType('image/png') === 'image/png', 'video, audio and image types are kept');
    check(['text/html', 'application/xhtml+xml', 'image/svg+xml', 'video/mp4\n', undefined, 42].every((t) => safeMediaType(t) === 'application/octet-stream'),
        'anything else, which could run as the app if opened, becomes application/octet-stream');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
