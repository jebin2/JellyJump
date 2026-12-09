/**
 * Remote playback through the buffer (ARCHITECTURE_PLAN.md U2, ADR 0013), in
 * the built player against a server the test controls: what it fetches, when
 * it stops fetching, and what it plays without the network.
 *
 * - a remote file plays through the buffer, and keeps downloading while paused;
 * - a seek aborts the fetch it left behind (the server sees the connection close);
 * - a seek back into downloaded bytes asks the server for nothing;
 * - after a reload, what was kept plays with the server gone;
 * - a server that ignores ranges, and a browser without file storage, still play.
 *
 *   npm run build && node scripts/stream-buffer-test.mjs
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const DIST = join(ROOT, 'dist');
const FIXTURE = join(ROOT, 'scripts/fixtures/stall-av.mp4');   // 12 s, 15 fps, H.264 + AAC, ~24 KB/s, faststart

const TYPES = {
    '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp',
    '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.wasm': 'application/wasm', '.webm': 'video/webm',
};

let passed = 0;
let failed = 0;
function check(name, ok, detail = '') {
    if (ok) { passed++; console.log(`  PASS  ${name}${detail ? ` (${detail})` : ''}`); }
    else { failed++; console.log(`  FAIL  ${name}${detail ? ` -- ${detail}` : ''}`); }
}

if (!existsSync(join(DIST, 'player.html'))) {
    console.error('No build found. Run `npm run build` first.');
    process.exit(1);
}

const video = await readFile(FIXTURE);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Per-path remote state so independent scenarios run concurrently in separate
 * browser contexts without interfering with each other's rate, mode or log.
 */
const remotes = new Map();
function remoteFor(path) {
    let state = remotes.get(path);
    if (!state) remotes.set(path, state = { rate: 0, mode: 'ranges', requests: [] });
    return state;
}

async function serveRemote(req, res, path) {
    const remote = remoteFor(path);
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
    if (remote.mode === 'down') { req.socket.destroy(); return; }
    const useRange = range && remote.mode === 'ranges';
    const start = useRange ? Number(range[1]) : 0;
    const end = useRange && range[2] ? Math.min(Number(range[2]), video.length - 1) : video.length - 1;
    const record = { range: useRange ? [start, end] : null, sent: 0, closedEarly: false, at: Date.now() };
    remote.requests.push(record);
    res.writeHead(useRange ? 206 : 200, {
        'Content-Type': 'video/mp4',
        'Content-Length': end - start + 1,
        'Accept-Ranges': useRange ? 'bytes' : 'none',
        ETag: '"stall-av-1"',
        'Cache-Control': 'no-store',
        ...(useRange ? { 'Content-Range': `bytes ${start}-${end}/${video.length}` } : {}),
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Range, Content-Length, ETag',
        'Cross-Origin-Resource-Policy': 'cross-origin',
    });
    res.on('close', () => { if (record.sent < end - start + 1) record.closedEarly = true; });
    const CHUNK = 2048;
    for (let at = start; at <= end; at += CHUNK) {
        if (res.destroyed) return;
        const piece = video.subarray(at, Math.min(at + CHUNK, end + 1));
        if (remote.rate) await sleep((piece.length / remote.rate) * 1000);
        if (res.destroyed) return;
        res.write(piece);
        record.sent += piece.length;
    }
    res.end();
}

const server = createServer(async (req, res) => {
    try {
        const path = decodeURIComponent(req.url.split('?')[0]);
        if (path.startsWith('/__remote__/')) return serveRemote(req, res, path);
        const file = join(DIST, path === '/' ? 'index.html' : path);
        if (!file.startsWith(DIST)) { res.writeHead(403).end(); return; }
        const info = await stat(file);
        if (!info.isFile()) { res.writeHead(404).end(); return; }
        res.writeHead(200, {
            'Content-Type': TYPES[extname(file)] || 'application/octet-stream',
            'Content-Length': info.size,
            'Cross-Origin-Opener-Policy': 'same-origin',
            'Cross-Origin-Embedder-Policy': 'require-corp',
        });
        res.end(await readFile(file));
    } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

const browserPath = [process.env.CHROMIUM_PATH, process.env.CHROME_PATH,
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean).find((p) => existsSync(p));
if (!browserPath) {
    console.error('No Chromium or Chrome found. Set CHROMIUM_PATH to a browser binary.');
    process.exit(1);
}
const { chromium } = await import('playwright-core');
const browser = await chromium.launch({
    executablePath: browserPath,
    args: ['--no-sandbox', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
        '--autoplay-policy=no-user-gesture-required'],
});

/** A player page; `noDisk` takes the origin private file system away. */
async function openPlayer(context, { noDisk = false } = {}) {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    if (process.env.STREAM_DEBUG) {
        page.on('console', (m) => { if (/Buffer|Net:|MediaLifecycle|FrameSync|late|Video way/.test(m.text())) console.log(`    [page] ${m.text().slice(0, 200)}`); });
    }
    if (noDisk) {
        await page.addInitScript(() => {
            navigator.storage.getDirectory = () => Promise.reject(new DOMException('No disk here', 'SecurityError'));
        });
    }
    await page.goto(`${origin}/player.html${process.env.STREAM_DEBUG ? '?debug=1' : ''}`);
    await page.waitForFunction(() => !!window.player, null, { timeout: 60000 });
    return { page, errors };
}

/** Load a URL and wait until it is open. */
const load = (page, url) => page.evaluate(async (url) => {
    const p = window.player;
    await p.load(url);
    for (let i = 0; i < 400 && p.timing.pending; i++) await new Promise((r) => setTimeout(r, 25));
    const remote = p.media.remote;
    return { buffered: !!remote, kind: remote?.file.store.backend.kind ?? null, duration: p.duration };
}, url);

/** What the buffer keeps of the file playing, as [start, end) byte ranges. */
const kept = (page) => page.evaluate(() => window.player.media.remote?.file.downloadedRanges() ?? []);
const keptBytes = (ranges) => ranges.reduce((sum, [a, b]) => sum + b - a, 0);

/** Play until `seconds` of video have been shown, or the end. */
/** The seek bar's shading: how many parts, their share of the bar, and the share of the file kept. */
const shadedOnSeekBar = (page) => page.evaluate(() => {
    const parts = [...document.querySelectorAll('.jellyjump-progress-downloaded-range')];
    const share = parts.reduce((sum, el) => sum + parseFloat(el.style.width) / 100, 0);
    const file = window.player.media.remote?.file;
    const kept = file ? file.downloadedRanges().reduce((n, [a, b]) => n + b - a, 0) / file.size : 0;
    return { parts: parts.length, share, kept };
});
const playUntil = (page, seconds, limitMs = 60000) => page.evaluate(async ({ seconds, limitMs }) => {
    const p = window.player;
    if (!p.isPlaying) await p.play();
    const t0 = performance.now();
    while (p.currentTime < seconds && performance.now() - t0 < limitMs) {
        if (!p.isPlaying && p.currentTime >= p.duration - 0.2) break;
        await new Promise((r) => setTimeout(r, 50));
    }
    return p.currentTime;
}, { seconds, limitMs });

/** Count frames shown while playing to the end. */
const playToEnd = (page, limitMs = 60000) => page.evaluate(async (limitMs) => {
    const p = window.player;
    let shown = 0;
    const present = p.presentFrame.bind(p);
    p.presentFrame = (...args) => { shown++; return present(...args); };
    // From the start: a file played before resumes where it was left.
    await p.seek(0);
    if (!p.isPlaying) await p.play();
    const t0 = performance.now();
    while (performance.now() - t0 < limitMs) {
        await new Promise((r) => setTimeout(r, 50));
        if (!p.isPlaying && p.currentTime >= p.duration - 0.3) break;
    }
    p.presentFrame = present;
    return { shown, at: p.currentTime, duration: p.duration };
}, limitMs);

try {
    const runScenario = async (fn, options = {}) => {
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const { page, errors } = await openPlayer(context, options);
        const log = [];
        const record = (name, ok, detail = '') => log.push({ type: 'check', name, ok, detail });
        const heading = (text) => log.push({ type: 'heading', text });
        try {
            await fn(page, { check: record, heading });
            return { log, errors };
        } finally {
            await context.close();
        }
    };

    const scenarios = await Promise.all([
        // 1. Main lifecycle: download while paused -> seek back into kept bytes -> reload offline.
        runScenario(async (page, { check: rec, heading }) => {
            const path = '/__remote__/film.mp4';
            const remote = remoteFor(path);
            const url = `${origin}${path}`;

            heading('playing through the buffer, and downloading while paused');
            remote.rate = 20 * 1024;   // a little under the video's bitrate
            const opened = await load(page, url);
            rec('a remote file opens through the buffer', opened.buffered && opened.kind === 'opfs', JSON.stringify(opened));
            const atLoad = keptBytes(await kept(page));
            const pausedAt = Date.now();
            let paused = atLoad;
            while (paused < atLoad + 64 * 1024 && Date.now() - pausedAt < 15000) {
                await sleep(250);
                paused = keptBytes(await kept(page));
            }
            rec('paused, it keeps downloading ahead', paused >= atLoad + 64 * 1024,
                `${atLoad} → ${paused} bytes in ${((Date.now() - pausedAt) / 1000).toFixed(1)} s`);
            await sleep(700);   // the seek bar is redrawn at most every half second
            const shaded = await shadedOnSeekBar(page);
            rec('the seek bar shades what is downloaded', shaded.parts > 0 && shaded.share > 0, JSON.stringify(shaded));
            rec('never more than the store keeps', shaded.share <= shaded.kept + 0.01, JSON.stringify(shaded));

            heading('a seek back into what was downloaded');
            remote.rate = 0;
            const end = await playUntil(page, 11.5);
            await page.evaluate(() => window.player.pause());
            const have = await kept(page);
            const startRange = have.find(([a]) => a === 0);
            const count = remote.requests.length;
            await page.evaluate(() => window.player.seek(1));
            const after = await playUntil(page, 2.5, 10000);
            await page.evaluate(() => window.player.pause());
            const asked = remote.requests.slice(count).filter((r) => r.range && startRange && r.range[0] < startRange[1]);
            rec('plays it again', after >= 2.4, `played to ${after.toFixed(2)} s (had reached ${end.toFixed(2)} s)`);
            rec('without asking the server for any of it', !!startRange && asked.length === 0,
                `kept ${JSON.stringify(have)}; asked ${asked.map((r) => r.range.join('-')).join(', ')}`);

            heading('after a reload, with the server gone');
            for (let i = 0; i < 40 && keptBytes(await kept(page)) < video.length; i++) await sleep(250);
            const whole = keptBytes(await kept(page));
            rec('the whole file ends up kept (it fits the budget)', whole === video.length, `${whole} of ${video.length}`);
            await page.reload();
            await page.waitForFunction(() => !!window.player, null, { timeout: 60000 });
            remote.mode = 'down';
            remote.requests.length = 0;
            const reopened = await load(page, url);
            rec('it opens with the server unreachable', reopened.buffered && reopened.duration > 11, JSON.stringify(reopened));
            const offline = await playToEnd(page, 30000);
            rec('and plays through from what was kept', offline.shown >= 150 && offline.at >= offline.duration - 0.3,
                `${offline.shown} frames, to ${offline.at.toFixed(2)} s`);
            const thumbs = await page.evaluate(async () => {
                const t = window.player.thumbnails;
                for (let i = 0; i < 100 && !(t.generator?.thumbnails?.length > 0 && !t.generator.isGenerating); i++) {
                    await new Promise((r) => setTimeout(r, 100));
                }
                return t.generator?.thumbnails?.length ?? 0;
            });
            rec('a file kept whole gets its seek-bar thumbnails, made from the pieces', thumbs > 0, `${thumbs} thumbnails`);
            rec('no request reached the server', remote.requests.length === 0, `${remote.requests.length}`);
        }),

        // 2. A seek aborts the fetch it left behind.
        runScenario(async (page, { check: rec, heading }) => {
            const path = '/__remote__/seek.mp4';
            const remote = remoteFor(path);
            heading('a seek aborts the fetch it left behind');
            await page.evaluate(() => localStorage.setItem('jj:buffer', JSON.stringify({ ahead: 2, behind: 1 })));
            remote.rate = 6 * 1024;
            await load(page, `${origin}${path}`);
            await page.evaluate(() => window.player.play());
            const inFlight = () => remote.requests.some((r) => r.range?.[0] > 0 && r.sent < r.range[1] - r.range[0] + 1 && !r.closedEarly);
            for (let i = 0; i < 80 && !inFlight(); i++) await sleep(100);
            const beforeSeek = remote.requests.length;
            await page.evaluate(() => window.player.seek(10));
            await sleep(1500);
            const before = remote.requests.slice(0, beforeSeek);
            rec('the fetch in flight before the seek was closed', before.some((r) => r.closedEarly),
                before.map((r) => `${r.range?.join('-')}${r.closedEarly ? ' closed' : ''}`).join(', '));
            const newOnes = remote.requests.slice(beforeSeek);
            rec('and new requests start further on, where the seek landed',
                newOnes.length > 0 && newOnes.every((r) => r.range && r.range[0] >= video.length * 0.4),
                newOnes.map((r) => r.range?.join('-')).join(', '));
            await page.evaluate(() => { window.player.pause(); localStorage.removeItem('jj:buffer'); });
        }),

        // 3. A wait sized to a slow link.
        runScenario(async (page, { check: rec, heading }) => {
            const path = '/__remote__/slow.mp4';
            const remote = remoteFor(path);
            heading('a wait sized to a slow link');
            remote.rate = 4 * 1024;   // a sixth of the bitrate
            await load(page, `${origin}${path}`);
            await page.evaluate(() => window.player.play());
            const shown = await page.waitForFunction(() => {
                const box = document.querySelector('.jellyjump-buffer-wait');
                return box && !box.hidden && /Buffering… \d+:\d\d/.test(box.textContent) ? box.textContent.trim() : null;
            }, null, { timeout: 60000 }).then((h) => h.jsonValue()).catch(() => null);
            rec('it shows how long it waits, with Play now', !!shown && /Play now/.test(shown), String(shown));
            await page.click('.jellyjump-buffer-wait-btn');
            const skipped = await page.evaluate(async () => {
                await new Promise((r) => setTimeout(r, 700));
                const box = document.querySelector('.jellyjump-buffer-wait');
                return { hidden: box.hidden, playing: window.player.isPlaying, loading: window.player.isLoading };
            });
            rec('Play now goes on at once, and the line goes', skipped.hidden && skipped.playing, JSON.stringify(skipped));
            await page.evaluate(() => window.player.pause());
        }),

        // 4. A server that ignores ranges.
        runScenario(async (page, { check: rec, heading }) => {
            const path = '/__remote__/plain.mp4';
            const remote = remoteFor(path);
            heading('a server that ignores ranges');
            remote.mode = 'whole';
            const plain = await load(page, `${origin}${path}`);
            rec('is not buffered', !plain.buffered);
            rec('and its seek bar shades nothing', (await shadedOnSeekBar(page)).parts === 0);
            const plainRun = await playToEnd(page, 30000);
            rec('but still plays, as before', plainRun.shown >= 150, `${plainRun.shown} frames`);
        }),

        // 5. A browser without file storage.
        runScenario(async (page, { check: rec, heading }) => {
            const path = '/__remote__/memory.mp4';
            heading('a browser without file storage');
            const inMemory = await load(page, `${origin}${path}`);
            rec('the buffer keeps its pieces in memory', inMemory.buffered && inMemory.kind === 'memory', JSON.stringify(inMemory));
            const memoryRun = await playToEnd(page, 30000);
            rec('and plays', memoryRun.shown >= 150, `${memoryRun.shown} frames`);
        }, { noDisk: true }),
    ]);

    const allErrors = [];
    for (const s of scenarios) {
        for (const entry of s.log) {
            if (entry.type === 'heading') console.log(`\n${entry.text}\n`);
            else check(entry.name, entry.ok, entry.detail);
        }
        allErrors.push(...s.errors);
    }
    check('no uncaught errors', allErrors.length === 0, allErrors.join(' | '));
} catch (error) {
    failed++;
    console.log(`  FAIL  the run itself threw: ${error.stack || error.message}`);
} finally {
    await browser.close();
    server.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
