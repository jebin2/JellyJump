/**
 * Encryption round trip, and playing a carrier without leaving the player.
 *
 * Covers the two halves that have no other coverage: PlatformCrypto giving
 * back exactly what it was given (and refusing a wrong password), and the
 * decrypt-on-play path, where pressing play on a carrier asks for the password
 * and then plays the file hidden inside instead of the placeholder.
 *
 * Runs against the vite dev server rather than dist, because it imports
 * PlatformCrypto by path to build a carrier to play -- the same reason
 * scripts/jjc3-sim.sh does. Re-encode survival is that simulator's job; this
 * one is about the app around the format.
 *
 * Usage: node scripts/encrypt-test.mjs
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { startCoverage, saveCoverage } from './lib/coverage.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const PORT = Number(process.env.PORT || 8188);
const PASSWORD = 'open-sesame';
const HINT = 'say friend';

let pass = 0, fail = 0;
const check = (ok, label) => {
    if (ok) { pass++; console.log(`  PASS  ${label}`); }
    else { fail++; console.log(`  FAIL  ${label}`); }
};

function findBrowser() {
    return [
        process.env.CHROMIUM_PATH, process.env.CHROME_PATH,
        '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ].filter(Boolean).find(p => existsSync(p));
}

async function waitForServer(origin) {
    for (let i = 0; i < 90; i++) {
        try { if ((await fetch(`${origin}/player.html`)).ok) return true; } catch { /* starting */ }
        await new Promise(r => setTimeout(r, 1000));
    }
    return false;
}

async function run(page, origin) {
    await page.goto(`${origin}/player.html`);
    await page.waitForFunction(() => !!window.player && !!window.playlist, null, { timeout: 60000 });

    // ── Round trip, straight through the module ──────────────────────────
    const trip = await page.evaluate(async ({ origin, password }) => {
        const { PlatformCrypto } = await import(`${origin}/assets/js/shared/utils/PlatformCrypto.js`);
        const { ensureEncoders } = await import(`${origin}/assets/js/shared/media/MediaBunny.js`);
        await ensureEncoders();

        // Seeded, so a failure is reproducible rather than a one-off.
        const payload = new Uint8Array(32 * 1024);
        let s = 0x1234567;
        for (let i = 0; i < payload.length; i++) {
            s ^= (s << 13) >>> 0; s ^= s >>> 17; s ^= (s << 5) >>> 0; payload[i] = s & 0xFF;
        }

        const carrier = await PlatformCrypto.encrypt(new Blob([payload]), password, { filename: 'payload.bin' });
        const { blob } = await PlatformCrypto.decrypt(carrier, password);
        const back = new Uint8Array(await blob.arrayBuffer());
        let identical = back.length === payload.length;
        if (identical) for (let i = 0; i < payload.length; i++) if (back[i] !== payload[i]) { identical = false; break; }

        let refused = null;
        try { await PlatformCrypto.decrypt(carrier, 'not-the-password'); }
        catch (e) { refused = String(e?.message || e); }

        // The carrier's length used to be set by the audio header, which held a
        // small payload's carrier at ~30s however little it carried. It is set
        // by the payload now, so a small file makes a short carrier.
        const carrierSeconds = PlatformCrypto.estimatedDuration(payload.length);

        const detected = await PlatformCrypto.looksLikeCarrier(carrier);
        const plainVideo = await (await fetch(`${origin}/scripts/fixtures/smoke.webm`)).blob();
        const falsePositive = await PlatformCrypto.looksLikeCarrier(plainVideo);

        return { identical, refused, detected, falsePositive, carrierSeconds, carrierBytes: carrier.size };
    }, { origin, password: PASSWORD });

    console.log('\nit gives back exactly what it was given');
    check(trip.identical, 'a 32 KB payload survives encrypt -> decrypt byte for byte');
    check(/integrity|password/i.test(trip.refused || ''),
        `a wrong password is refused by the HMAC, not by guesswork: ${JSON.stringify(trip.refused)}`);

    console.log('\nthe payload sets the carrier length, not the header');
    check(trip.carrierSeconds < 5,
        `32 KB makes a carrier of ${trip.carrierSeconds.toFixed(1)}s, not the ~30s the audio header used to force`);

    console.log('\nit can tell a carrier from an ordinary video');
    check(trip.detected, 'a carrier is recognised');
    check(!trip.falsePositive, 'an ordinary video is not');

    // ── Version 5 carriers, and changed headers ──────────────────────────
    const compat = await page.evaluate(async ({ origin, password }) => {
        const { PlatformCrypto } = await import(`${origin}/assets/js/shared/utils/PlatformCrypto.js`);
        const attempt = (blob, pw) => PlatformCrypto.decrypt(blob, pw)
            .then(async (r) => ({ text: await r.blob.text(), name: r.metadata.name, type: r.blob.type }), (e) => ({ error: String(e.message) }));

        // Made by the app as it was before version 6.
        const v5 = await (await fetch(`${origin}/scripts/fixtures/carrier-v5.mp4`)).blob();
        const old = await attempt(v5, password);
        const oldWrong = await attempt(v5, 'not-the-password');

        // A version 6 carrier whose header is changed on its way in, as
        // someone who can edit the carrier could: the right password must not
        // open it.
        const carrier = await PlatformCrypto.encrypt(new Blob(['six']), password, { filename: 'six.mp4', hint: 'a hint' });
        const read = PlatformCrypto._readVideoHeader;
        const withHeader = async (change) => {
            PlatformCrypto._readVideoHeader = async (...args) => {
                const bytes = await read.apply(PlatformCrypto, args);
                change(bytes, new DataView(bytes.buffer, bytes.byteOffset));
                return bytes;
            };
            try { return await attempt(carrier, password); } finally { PlatformCrypto._readVideoHeader = read; }
        };
        return {
            old, oldWrong,
            version: await withHeader((b, v) => { window.__v = v.getUint16(4); }).then((r) => ({ v: window.__v, ...r })),
            nonce: await withHeader((b) => { b[30] ^= 1; }),
            hint: await withHeader((b) => { b[b.length - 4] ^= 1; }),
            downgrade: await withHeader((b, v) => v.setUint16(4, 5)),
            rounds: await withHeader((b, v) => v.setUint32(40, 0xFFFFFFFF)),
            newer: await withHeader((b, v) => v.setUint16(4, 7)),
        };
    }, { origin, password: PASSWORD });

    console.log('\ncarriers from before version 6');
    check(compat.old.text?.startsWith('A JellyJump carrier written by format version 5') && compat.old.name === 'v5.txt',
        `still open with their password (${compat.old.error ?? compat.old.name})`);
    check(/integrity/i.test(compat.oldWrong.error || ''), 'and not with another');

    console.log('\na version 6 header cannot be changed');
    check(compat.version.v === 6 && compat.version.text === 'six', `untouched, it opens (version ${compat.version.v})`);
    for (const [what, r] of [['the nonce', compat.nonce], ['the hint', compat.hint], ['the version, to 5', compat.downgrade], ['the key rounds', compat.rounds]]) {
        check(/integrity/i.test(r.error || ''), `changing ${what} is refused: ${JSON.stringify(r.error ?? r)}`);
    }
    check(/newer version/.test(compat.newer.error || ''), `a later version says to update: ${JSON.stringify(compat.newer.error)}`);

    // ── Decrypt on play ──────────────────────────────────────────────────
    const prep = await page.evaluate(async ({ origin, password, hint }) => {
        const { PlatformCrypto } = await import(`${origin}/assets/js/shared/utils/PlatformCrypto.js`);
        const original = await (await fetch(`${origin}/scripts/fixtures/smoke.webm`)).blob();
        const carrier = await PlatformCrypto.encrypt(original, password, {
            filename: 'smoke.webm', mimeType: 'video/webm', hint,
        });
        await window.playlist.handleFiles([new File([carrier], 'secret-carrier.mp4', { type: 'video/mp4' })]);
        return { index: window.playlist.items.findIndex(i => i.title?.includes('secret-carrier')) };
    }, { origin, password: PASSWORD, hint: HINT });

    // Deliberately not awaited: selecting a carrier now waits on the password
    // dialog, so awaiting it here would deadlock against the thing under test.
    await page.evaluate((i) => { window.__playing = window.playlist.selectItem(i, false); }, prep.index);

    const dialogShown = await page.waitForSelector('.unlock-password', { timeout: 60000 })
        .then(() => true).catch(() => false);
    console.log('\nplaying a carrier asks for the password');
    check(dialogShown, 'the unlock dialog opens instead of the placeholder playing');

    const shownHint = await page.waitForFunction(() => {
        const el = document.querySelector('.unlock-hint-display');
        return el && !el.classList.contains('hidden')
            ? document.querySelector('.unlock-hint-value')?.textContent : null;
    }, null, { timeout: 30000 }).then(h => h.jsonValue()).catch(() => null);
    check(shownHint === HINT, `the carrier's own hint is shown (${JSON.stringify(shownHint)})`);

    const dialogCount = await page.evaluate(() => document.querySelectorAll('.unlock-password').length);
    check(dialogCount === 1, `one dialog, not one per attempt to play (${dialogCount})`);

    // Clicked through the DOM: the button's own <svg><use> is the hit target,
    // which an actionable click refuses to go through.
    const press = () => page.evaluate(() => document.querySelector('.unlock-btn')?.click());
    const type = (value) => page.evaluate((v) => {
        const el = document.querySelector('.unlock-password');
        el.value = v;
        el.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);

    await type('not-the-password');
    await press();
    const refused = await page.waitForFunction(() => {
        const e = document.querySelector('.error-message');
        return e && !e.classList.contains('hidden') ? e.textContent : null;
    }, null, { timeout: 120000 }).then(h => h.jsonValue()).catch(() => null);

    console.log('\na wrong password is survivable');
    check(/integrity|password/i.test(refused || ''), `it says so: ${JSON.stringify(refused)}`);
    check(await page.isVisible('.unlock-password'), 'and the dialog stays open to try again');

    await type(PASSWORD);
    await press();
    const played = await page.waitForFunction(() => {
        const p = window.player;
        return p && p.duration > 0 ? { duration: p.duration } : null;
    }, null, { timeout: 180000 }).then(h => h.jsonValue()).catch(() => null);
    // The duration is known before the first frame is drawn, and the canvas
    // is sized by that frame: read straight away it was still the element's
    // default 300x150, which failed this suite now and then on CI.
    if (played) {
        played.canvas = await page.waitForFunction(() => {
            const c = window.player?.canvas;
            return c && !(c.width === 300 && c.height === 150) ? `${c.width}x${c.height}` : null;
        }, null, { timeout: 10000 }).then(h => h.jsonValue())
            .catch(() => page.evaluate(() => `${window.player.canvas.width}x${window.player.canvas.height}`));
    }

    console.log('\nthe right password plays the hidden video');
    // The carrier is ~40s of 1280x720 placeholder; the file inside is 2s of
    // 320x180. Checking both says it is the payload playing, not the carrier.
    check(played !== null && Math.abs(played.duration - 2) < 0.2,
        `the 2s original plays, not the carrier (duration ${played?.duration})`);
    check(played?.canvas === '320x180', `at the original's size, not 1280x720 (${played?.canvas})`);
    check(!(await page.isVisible('.unlock-password').catch(() => false)), 'and the dialog closes');

    // Playing it again must not ask again. The playlist rebuilds blob_url from
    // the file on disk between plays -- which is the carrier -- so an item can
    // arrive back at the player pointing at its own placeholder.
    await page.evaluate(() => {
        window.player.duration = 0;
        window.__replay = window.playlist.selectItem(
            window.playlist.items.findIndex(i => i.title?.includes('secret-carrier')), false);
    });
    const replayed = await page.waitForFunction(() => {
        const p = window.player;
        return p && p.duration > 0 ? { duration: p.duration, asked: !!document.querySelector('.unlock-password') } : null;
    }, null, { timeout: 120000 }).then(h => h.jsonValue()).catch(() => null);

    console.log('\nplaying it again does not ask again');
    check(replayed?.asked === false, 'no second password prompt');
    check(replayed !== null && Math.abs(replayed.duration - 2) < 0.2,
        `and it is still the payload playing, not the carrier (duration ${replayed?.duration})`);

    // ── The Encrypt dialog's password rule ───────────────────────────────
    const rule = await page.evaluate(async ({ origin }) => {
        const { EncryptMenu } = await import(`${origin}/assets/js/ui/menus/features/EncryptMenu.js`);
        const original = await (await fetch(`${origin}/scripts/fixtures/smoke.webm`)).blob();
        await window.playlist.handleFiles([new File([original], 'plain.webm', { type: 'video/webm' })]);
        await EncryptMenu.init(window.playlist.items.find(i => i.title === 'plain.webm'), window.playlist);
        const field = document.querySelector('.encrypt-password');
        const root = field.closest('.mb-modal') ?? document;
        const tryWith = (pw) => {
            field.value = pw;
            root.querySelector('.encrypt-confirm').value = `${pw}-differs`;
            root.querySelector('.encrypt-btn').click();
            return root.querySelector('.error-message').textContent;
        };
        return { short: tryWith('seven77'), long: tryWith('eight888') };
    }, { origin });
    console.log('\nthe Encrypt dialog');
    check(/at least 8/.test(rule.short), `refuses a 7-character password: ${JSON.stringify(rule.short)}`);
    check(/do not match/.test(rule.long), `takes 8, and goes on to the confirmation: ${JSON.stringify(rule.long)}`);
}

// --- harness ----------------------------------------------------------------

const browserPath = findBrowser();
if (!browserPath) {
    console.error('No Chromium or Chrome found. Set CHROMIUM_PATH to a browser binary.');
    process.exit(1);
}

let chromium;
try {
    ({ chromium } = await import('playwright-core'));
} catch {
    console.error('playwright-core is missing. Run `npm install`.');
    process.exit(1);
}

const origin = `http://127.0.0.1:${PORT}`;
// Bound to the address it is reached on: left to "localhost", vite can
// listen on ::1 alone (as on GitHub's runners), where 127.0.0.1 never answers.
// BROWSER=none stops it opening the page, as the config asks it to.
// Its own process group, so stopping it stops vite too and not only npx:
// a vite left behind kept the port, and the next run met it shutting down.
const vite = spawn('npx', ['vite', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, BROWSER: 'none' }, detached: true,
});
const stopVite = () => { try { process.kill(-vite.pid, 'SIGTERM'); } catch { vite.kill(); } };
let viteOutput = '';
vite.stdout.on('data', (d) => { viteOutput += d; });
vite.stderr.on('data', (d) => { viteOutput += d; });
if (!await waitForServer(origin)) {
    console.error(`vite did not come up on :${PORT}\n${viteOutput.trim()}`);
    stopVite();
    process.exit(1);
}

const browser = await chromium.launch({
    executablePath: browserPath,
    args: ['--no-sandbox', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required'],
});
let page = null;
try {
    page = await browser.newPage();
    await startCoverage(page);
    page.on('pageerror', e => { fail++; console.log(`  FAIL  page error: ${String(e.message).slice(0, 160)}`); });
    await run(page, origin);
} catch (error) {
    fail++;
    console.log(`  FAIL  the run itself threw: ${error.message}`);
} finally {
    if (page) await saveCoverage(page, 'encrypt-test');
    await browser.close();
    stopVite();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
