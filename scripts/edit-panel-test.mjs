/**
 * Drives the edit panel in the built app: editing a video in the sidebar,
 * with the main player as the preview, and edits stacking on each other.
 *
 * What it guards is the flow, which no unit test sees: Apply locks the panel
 * until the job is done, then the result opens in the same player and the
 * same tool to go on from; the playlist keeps the original and one edited
 * copy, named after the original; Undo and Reset walk back, after a reload
 * too; a tool that draws on the video leaves nothing behind; every tool but
 * Info opens in the panel; and the player's own settings (filters, speed,
 * loop, the buttons for them) are put away while editing and come back after.
 *
 * Independent sections run concurrently across isolated browser contexts so
 * the software video/GIF encodes overlap instead of stacking sequentially.
 *
 * It needs a Chromium or Chrome binary. Point CHROMIUM_PATH at one if it is
 * somewhere unusual.
 *
 *   npm run build && node scripts/edit-panel-test.mjs
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { startCoverage, saveCoverage } from './lib/coverage.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const DIST = join(ROOT, 'dist');
const FIXTURES = join(ROOT, 'scripts/fixtures');
const FIXTURE_URL = '/__fixtures__/smoke-av.webm';

let pass = 0, fail = 0;
const check = (ok, label) => {
    if (ok) { pass++; console.log(`  PASS  ${label}`); }
    else { fail++; console.log(`  FAIL  ${label}`); }
};

const TYPES = {
    '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
    '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.gif': 'image/gif', '.jpg': 'image/jpeg',
    '.webm': 'video/webm', '.mp4': 'video/mp4', '.wasm': 'application/wasm',
    '.txt': 'text/plain', '.map': 'application/json', '.ico': 'image/x-icon',
};

async function serveDist() {
    const server = createServer(async (req, res) => {
        try {
            const path = decodeURIComponent(req.url.split('?')[0]);
            const file = path.startsWith('/__fixtures__/')
                ? join(FIXTURES, path.slice('/__fixtures__/'.length))
                : join(DIST, path === '/' ? 'index.html' : path);
            if (!file.startsWith(DIST) && !file.startsWith(FIXTURES)) { res.writeHead(403).end(); return; }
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
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

function findBrowser() {
    const candidates = [
        process.env.CHROMIUM_PATH, process.env.CHROME_PATH,
        '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ].filter(Boolean);
    return candidates.find(p => existsSync(p));
}

// --- per-context helpers ----------------------------------------------------

async function prepareSession(browser, origin, coverageName) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await startCoverage(page);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    // Nothing may leave this machine (the analytics embed would record a visit).
    await page.route('**/*', route => {
        const url = route.request().url();
        if (url.startsWith(origin) || url.startsWith('blob:') || url.startsWith('data:')) return route.continue();
        return route.abort();
    });

    await page.goto(`${origin}/player.html`);
    await page.waitForFunction(() => !!window.player && !!window.playlist, null, { timeout: 60000 });
    await page.evaluate(async (url) => {
        const blob = await (await fetch(url)).blob();
        await window.playlist.handleFiles([new File([blob], 'holiday-clip.webm', { type: 'video/webm' })]);
        await window.playlist.selectItem(0, false);
        const p = window.playlist.player;
        for (let i = 0; i < 100 && !(p.duration > 0); i++) await new Promise(r => setTimeout(r, 100));
    }, FIXTURE_URL);

    // The viewer's own settings, which editing must put away and give back.
    await page.evaluate(async () => {
        const p = window.playlist.player;
        p.videoFilters.setBrightness(150);
        await p.setPlaybackRate(1.5);
        // Controls laid over the picture: the user's setting, put back after.
        p.controlBarMode = 'overlay';
        p.controlBar.applyMode();
    });

    const state = () => page.evaluate(() => {
        const p = window.playlist.player, pl = window.playlist;
        const shown = (id) => { const el = document.getElementById(id); return !!el && getComputedStyle(el).display !== 'none'; };
        return {
            title: document.querySelector('.edit-panel-title')?.textContent,
            playing: pl.items[pl.activeIndex]?.title,
            duration: Math.round(p.duration * 10) / 10,
            playlist: pl.items.map(i => i.title),
            steps: document.querySelector('.edit-panel-history:not(.hidden) .edit-panel-steps:not(.hidden)')?.textContent ?? null,
            busy: !document.querySelector('.edit-panel-busy').classList.contains('hidden'),
            toolInert: document.querySelector('.edit-panel-tool')?.inert ?? null,
            note: document.querySelector('.edit-panel-note:not(.hidden)')?.textContent ?? '',
            layers: document.querySelectorAll('.jellyjump-video-wrapper > .jj-edit-layer').length,
            players: document.querySelectorAll('canvas.jellyjump-video').length,
            loop: [p.loopMode, p.loopStart, p.loopEnd],
            filters: p.videoFilters?.isActive() ?? false,
            rate: p.playbackRate,
            mode: p.controlBarMode,
            barHeight: Math.round(p.ui.controls.getBoundingClientRect().height),
            savedRate: localStorage.getItem('jj:speed'),
            buttons: Object.fromEntries(['mb-play-btn', 'mb-prev-btn', 'mb-loop-btn', 'mb-filters-btn',
                'mb-speed-btn', 'mb-cc-btn', 'mb-audio-settings-btn', 'mb-fullscreen-btn', 'mb-effects'].map(id => [id, shown(id)])),
        };
    });
    const seek = (t) => page.evaluate(async (t) => {
        window.playlist.player.pause();
        await window.playlist.player.seek(t);
        await new Promise(r => setTimeout(r, 150));
    }, t);
    const settled = () => page.waitForFunction(
        () => document.querySelector('.edit-panel-busy').classList.contains('hidden'), null, { timeout: 300000 });
    const loaded = () => page.waitForFunction(() => {
        const p = window.playlist.player;
        return !p.isLoading && p.duration > 0;
    }, null, { timeout: 30000 }).then(() => page.waitForTimeout(300));
    const picture = () => page.evaluate(() => {
        const c = window.playlist.player.canvas, r = c.getBoundingClientRect();
        const s = Math.min(r.width / c.width, r.height / c.height);
        const w = c.width * s, h = c.height * s;
        return { x: r.left + (r.width - w) / 2, y: r.top + (r.height - h) / 2, w, h };
    });
    const openPanel = async (title) => {
        await page.evaluate((title) => {
            const pl = window.playlist;
            pl.ui.editPanel.open(pl.items.findIndex(i => i.title === title));
        }, title);
        await page.waitForSelector('.edit-panel:not(.hidden)');
        await page.waitForTimeout(200);
    };
    const openTool = async (action) => {
        await page.click(`.edit-panel .tools-tile[data-action=${action}]`);
        await page.waitForSelector('.edit-panel .edit-panel-tool');
        await page.waitForTimeout(250);
        return page.evaluate(() => !document.querySelector('.mb-modal-overlay'));
    };

    const log = [];
    const rec = (ok, label) => log.push({ type: 'check', ok, label });
    const heading = (text) => log.push({ type: 'heading', text });

    const before = await state();
    const close = async () => {
        await saveCoverage(page, coverageName);
        await context.close();
    };
    return { page, errors, before, state, seek, settled, loaded, picture, openPanel, openTool, log, rec, heading, close };
}

// --- the three parallel check groups ----------------------------------------

async function runCoreEditFlow(browser, origin) {
    const s0 = await prepareSession(browser, origin, 'edit-panel-test-a');
    const { page, before, state, seek, settled, loaded, picture, rec, heading } = s0;
    try {
        heading('editing leaves the player only what editing needs');
        await page.click('.playlist-settings-btn');
        await page.waitForSelector('.edit-panel:not(.hidden)');
        await page.waitForTimeout(200);
        let s = await state();
        rec(s.title === 'Edit', `the panel opens on the tool list (${s.title})`);
        rec(s.buttons['mb-play-btn'] && s.buttons['mb-fullscreen-btn'] && s.buttons['mb-audio-settings-btn'],
            'play, fullscreen and volume stay');
        rec(!s.buttons['mb-prev-btn'] && !s.buttons['mb-loop-btn'] && !s.buttons['mb-filters-btn']
            && !s.buttons['mb-speed-btn'] && !s.buttons['mb-cc-btn'],
            'next/previous, loop, filters, speed and subtitles are put away');
        rec(!s.filters, 'filters are off while editing');
        rec(before.mode === 'overlay' && s.mode === 'fixed', `the controls are pinned below the picture (${before.mode} -> ${s.mode})`);
        rec(s.barHeight === before.barHeight, `the control bar keeps its height (${before.barHeight} -> ${s.barHeight})`);
        rec(s.rate === 1, `it plays at normal speed (${s.rate})`);
        rec(s.savedRate === '1.5', `the saved speed is still the user's (${s.savedRate})`);

        heading('keys for what is put away do nothing');
        await page.evaluate(() => document.activeElement?.blur());
        await seek(3);
        await page.keyboard.press('i');
        await page.keyboard.press('.');
        await page.waitForTimeout(300);
        s = await state();
        rec(s.loop[0] === before.loop[0] && s.loop[1] === before.loop[1], `I does not set a loop start (${JSON.stringify(s.loop)})`);
        const stepped = await page.evaluate(() => window.playlist.player.currentTime);
        // One frame at the fixture's 15 fps.
        rec(Math.abs(stepped - 3 - 1 / 15) < 0.02, `. steps one frame (${stepped.toFixed(3)})`);

        heading('in a short window, a phone held sideways');
        await page.setViewportSize({ width: 844, height: 390 });
        await page.click('.edit-panel .tools-tile[data-action=encrypt]');
        await page.waitForSelector('.edit-panel-tool-footer .process-action-btn:not(.hidden)');
        await page.waitForTimeout(250);
        const short = await page.evaluate(() => ({
            apply: document.querySelector('.edit-panel-tool-footer .process-action-btn:not(.hidden)').getBoundingClientRect().bottom,
            layout: document.querySelector('.player-layout').scrollHeight,
            scrolls: ((el) => el.scrollHeight > el.clientHeight)(document.querySelector('.edit-panel-tool-body')),
        }));
        rec(short.apply <= 390 && short.layout <= 390, `the tool's button stays on the screen (${JSON.stringify(short)})`);
        rec(short.scrolls, 'and its settings scroll above it');
        await page.click('.edit-panel-back');
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.waitForTimeout(200);

        heading('applying a cut opens the result to go on from');
        await page.click('.edit-panel .tools-tile[data-action=trim]');
        await page.waitForSelector('.edit-panel #trim-set-start-btn');
        await seek(2);
        await page.click('.edit-panel #trim-set-start-btn');
        await seek(6);
        await page.click('.edit-panel #trim-set-end-btn');
        s = await state();
        rec(s.loop[0] === 'one' && s.loop[1] === 2 && s.loop[2] === 6, `the range loops on the main player (${JSON.stringify(s.loop)})`);
        await page.click('.edit-panel .trim-btn');
        await page.waitForTimeout(100);
        s = await state();
        rec(s.busy && s.toolInert === true, 'the panel waits for the job, the tool locked');
        await settled();
        await loaded();
        s = await state();
        rec(s.playing === 'holiday-clip-edited.mp4', `the player is on the result, named after the original (${s.playing})`);
        rec(Math.abs(s.duration - 4) < 0.3, `which is 4s long (${s.duration})`);
        rec(s.title === 'Cut', `the same tool is open on it (${s.title})`);
        rec(s.steps === 'Cut', `the edits so far: ${s.steps}`);
        rec(s.playlist.length === 2, `the playlist has the original and the copy (${s.playlist.join(', ')})`);

        heading('a crop on top replaces the copy');
        await page.click('.edit-panel-back');
        await page.click('.edit-panel .tools-tile[data-action=crop]');
        await page.waitForSelector('.jellyjump-video-wrapper > .jj-edit-layer .crop-handle-se');
        await page.waitForTimeout(250);
        const pic = await picture();
        const se = await page.locator('.jellyjump-video-wrapper .crop-handle-se').boundingBox();
        await page.mouse.move(se.x + se.width / 2, se.y + se.height / 2);
        await page.mouse.down();
        await page.mouse.move(pic.x + pic.w * 0.6, pic.y + pic.h * 0.7, { steps: 6 });
        await page.mouse.up();
        const size = await page.evaluate(() => [document.querySelector('#crop-width').value, document.querySelector('#crop-height').value]);
        rec(Math.abs(size[0] - 192) <= 4 && Math.abs(size[1] - 126) <= 4, `dragging the corner on the player sizes the crop (${size})`);
        await page.click('.edit-panel .crop-btn');
        await settled();
        await loaded();
        s = await state();
        rec(s.steps === 'Cut → Crop', `the edits so far: ${s.steps}`);
        rec(s.playlist.length === 2 && s.playlist[1] === 'holiday-clip-edited.mp4', `still one copy, its name the same (${s.playlist.join(', ')})`);
        rec(s.layers === 1 && s.players === 1, `one crop layer, one player (${s.layers}, ${s.players})`);

        heading('undo goes one step back');
        await page.click('.edit-panel-undo');
        await loaded();
        s = await state();
        rec(s.playing === 'holiday-clip-edited.mp4' && Math.abs(s.duration - 4) < 0.3, `the cut copy is back (${s.playing}, ${s.duration})`);
        rec(s.steps === 'Cut' && s.playlist.length === 2, `edits: ${s.steps}; playlist: ${s.playlist.join(', ')}`);
        await page.locator('.job-tray .job-row', { hasText: 'Crop' }).locator('[data-job-action=download]').click();
        await page.waitForTimeout(200);
        const toast = await page.evaluate(() => [...document.querySelectorAll('.mb-toast')].map(t => t.textContent).join(' | '));
        rec(/no longer be downloaded/.test(toast), 'the undone copy\'s Download says it is gone');
        // The cut copy was replaced, then put back by Undo: its first link was revoked.
        const [download] = await Promise.all([
            page.waitForEvent('download', { timeout: 15000 }),
            page.locator('.job-tray .job-row', { hasText: 'Cut' }).locator('[data-job-action=download]').click(),
        ]);
        const bytes = statSync(await download.path()).size;
        rec(download.suggestedFilename() === 'holiday-clip-edited.mp4' && bytes > 1000,
            `the copy Undo put back still downloads (${download.suggestedFilename()}, ${bytes} bytes)`);

        heading('reset asks, then goes back to the original');
        await page.click('.edit-panel-reset');
        s = await state();
        rec(await page.isVisible('.edit-panel-confirm'), 'Reset asks first');
        await page.click('.edit-panel-confirm-no');
        s = await state();
        rec(s.steps === 'Cut' && s.playlist.length === 2, 'Keep keeps the edits');
        await page.click('.edit-panel-reset');
        await page.click('.edit-panel-confirm-yes');
        await loaded();
        s = await state();
        rec(s.playing === 'holiday-clip.webm' && s.duration > 11, `the original is back (${s.playing}, ${s.duration})`);
        rec(s.steps === null && s.playlist.length === 1, `no edits, no copy (${s.playlist.join(', ')})`);

        heading('a GIF is a result of its own, not a step');
        await page.click('.edit-panel-back');
        await page.click('.edit-panel .tools-tile[data-action=create-gif]');
        await page.waitForSelector('.edit-panel #gif-set-end-btn');
        // A 2s stretch exercises the exact same GIF pipeline in a fifth of the time of the 10s default.
        await seek(2);
        await page.click('.edit-panel #gif-set-end-btn');
        await page.click('.edit-panel .create-gif-btn');
        await page.waitForTimeout(150);
        s = await state();
        rec(!s.busy && /added to Jobs/.test(s.note), `it goes to the jobs (${s.note})`);
        await page.waitForFunction(() => !document.querySelector('.job-tray [data-job-action=cancel]'), null, { timeout: 300000 });
        await page.waitForTimeout(200);
        s = await state();
        rec(s.playing === 'holiday-clip.webm' && s.playlist.length === 2, `the player stays on the video (${s.playing})`);
        const gifShown = await page.evaluate(() => {
            const section = document.querySelector('.edit-panel .gif-preview-section');
            const img = section?.querySelector('.gif-preview-image');
            return !!section && !section.classList.contains('hidden') && section.offsetParent !== null
                && !!img?.getAttribute('src');
        });
        rec(gifShown, 'the GIF made shows in the panel');
        await page.evaluate(() => document.activeElement?.blur());
        await page.keyboard.press('Shift+N');
        await page.evaluate(() => window.playlist.player.onEnded());
        await page.waitForTimeout(300);
        s = await state();
        rec(s.playing === 'holiday-clip.webm', `neither Shift+N nor the video's end moves on to the next one (${s.playing})`);

        heading('leaving gives the player back');
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(200);
        s = await state();
        rec(await page.isHidden('.edit-panel'), 'the panel is closed');
        rec(s.layers === 0, 'nothing is left over the picture');
        rec(JSON.stringify(s.loop) === JSON.stringify(before.loop), `the loop is as it was (${JSON.stringify(s.loop)})`);
        rec(s.filters && s.rate === 1.5, `filters and speed are back (${s.filters}, ${s.rate})`);
        rec(s.mode === 'overlay', `the controls are laid over the picture again (${s.mode})`);
        // With a playlist the effects open from its header (EffectsPanel);
        // the control-bar Filters button is only for Export FX.
        rec(s.buttons['mb-loop-btn'] && s.buttons['mb-effects'] && s.buttons['mb-speed-btn'], 'every button is back');
        return { log: s0.log, errors: s0.errors };
    } finally {
        await s0.close();
    }
}

async function runToolsAndSpeed(browser, origin) {
    const s0 = await prepareSession(browser, origin, 'edit-panel-test-b');
    const { page, before, state, settled, loaded, openPanel, openTool, rec, heading } = s0;
    try {
        heading('every tool but Info opens in the panel');
        await openPanel('holiday-clip.webm');

        rec(!(await page.locator('.edit-panel .tools-tile[data-action=export-fx]').count()),
            'Export FX is no longer a separate tool in the Edit panel');

        // Export FX now lives inside the Effects panel itself (fixed bottom bar: Reset / Show / Generate).
        await page.click('.edit-panel-back');
        await page.waitForTimeout(150);
        await page.click('#mb-effects');
        await page.waitForSelector('.effects-panel:not(.hidden) #mb-fx-bottom-bar', { timeout: 5000 });
        rec(await page.isVisible('#mb-reset-filters-btn')
            && await page.isVisible('#mb-fx-show-btn')
            && await page.isVisible('#mb-fx-generate-btn'),
            'Effects panel has a fixed bottom bar with Reset, Show, and Generate');

        // Add a timed look at 0.5s, advance to 1.5s and turn it off -> becomes 0:00.500 -> 0:01.500.
        await page.evaluate(async () => {
            window.playlist.player.pause();
            await window.playlist.player.seek(0.5);
        });
        await page.click('.fx-tab[data-tab=looks]');
        await page.click('[data-grade=portra]');
        await page.evaluate(async () => { await window.playlist.player.seek(1.5); });
        await page.click('[data-grade=portra]');
        // Add a second timed effect (rain) from 1.5s -> end.
        await page.click('.fx-tab[data-tab=rain]');
        await page.click('[data-rain-vibe=comicpops]');
        await page.waitForTimeout(150);

        await page.click('#mb-fx-show-btn');
        await page.waitForSelector('#mb-fx-timeline-view:not([hidden])', { timeout: 5000 });
        const fxCards = await page.evaluate(() => [...document.querySelectorAll('.fx-timeline-card')].map(c => ({
            name: c.querySelector('.fx-timeline-card__name')?.textContent?.trim(),
            start: c.querySelector('[data-fx-start]')?.value,
            end: c.querySelector('[data-fx-end]')?.value,
        })));
        rec(fxCards.length === 2 && fxCards[0].start === '0:00.500' && fxCards[0].end === '0:01.500'
            && fxCards[1].start === '0:01.500' && fxCards[1].end === '',
            `Show lists multiple timed effects with start/end (${JSON.stringify(fxCards)})`);

        // Edit the first card's end time, play from its start, then remove it.
        const firstEnd = page.locator('.fx-timeline-card').first().locator('[data-fx-end]');
        await firstEnd.fill('0:02.000');
        await firstEnd.press('Enter');
        await page.waitForTimeout(100);
        const updatedEnd = await page.locator('.fx-timeline-card').first().locator('[data-fx-end]').inputValue();
        rec(updatedEnd === '0:02.000', `Show lets the user edit an effect's timing (${updatedEnd})`);

        await page.locator('.fx-timeline-card').first().locator('[data-fx-play]').click();
        await page.waitForTimeout(150);
        const jumped = await page.evaluate(() => {
            const p = window.playlist.player;
            const t = p.currentTime;
            p.pause();
            return t;
        });
        rec(jumped >= 0.4 && jumped <= 2.0, `Play in Show jumps to the effect's start time (${jumped.toFixed(2)}s)`);

        await page.locator('.fx-timeline-card').first().locator('[data-fx-remove]').click();
        await page.waitForTimeout(100);
        const remainingCount = await page.locator('.fx-timeline-card').count();
        rec(remainingCount === 1, `Remove in Show deletes an individual effect (${remainingCount} left)`);

        // Click Generate to immediately start exporting with effects into the job tray.
        await page.click('#mb-fx-generate-btn');
        await page.waitForSelector('.job-tray .job-row:has-text("Export FX")', { timeout: 10000 });
        rec(true, 'Generate immediately queues an Export FX job');
        await page.waitForFunction(() => !document.querySelector('.job-tray [data-job-action=cancel]'), null, { timeout: 300000 });
        await page.waitForTimeout(200);
        const fxExported = await page.evaluate(() => {
            const titles = window.playlist.items.map(i => i.title);
            const at = titles.findIndex(t => / - effects\.mp4$/.test(t));
            if (at >= 0) window.playlist.removeItem(at);
            return at >= 0;
        });
        rec(fxExported, 'Generated effects video lands in the playlist');

        // Reset clears everything, then return to Edit panel for the remaining tool checks.
        await page.click('#mb-reset-filters-btn');
        await page.waitForTimeout(100);
        const afterReset = await page.evaluate(() => window.playlist.player.effectsTimeline?.entries.length ?? -1);
        rec(afterReset === 0, 'Reset clears all timed effects');
        await page.click('.effects-panel .edit-panel-back');
        await page.waitForTimeout(150);
        await openPanel('holiday-clip.webm');

        rec(await openTool('download-manage'), 'Tracks opens in the panel');
        await page.waitForSelector('.edit-panel .track-card', { timeout: 30000 });
        rec(await page.locator('.edit-panel .track-card').count() >= 1, 'it lists the tracks');
        const columns = await page.evaluate(() => [...document.querySelectorAll('.edit-panel .track-card')]
            .map(c => [c.querySelector('.meta-codec')?.textContent, c.querySelector('.meta-details')?.textContent]));
        rec(columns.length && columns.every(([codec, details]) => !/^\d+x\d+$|ch,/.test(codec) && details && details !== '—'),
            `each track's codec and details are in their own columns (${JSON.stringify(columns)})`);
        await page.click('.edit-panel-back');

        rec(await openTool('detect-cuts'), 'Scenes opens in the panel');
        await page.click('.edit-panel .detect-btn');
        await page.waitForSelector('.edit-panel .segment-item', { timeout: 120000 });
        await page.click('.edit-panel .segment-item .font-mono');
        await page.waitForTimeout(200);
        let s = await state();
        rec(s.loop[0] === 'one' && s.loop[2] > s.loop[1], `a scene clicked plays on a loop in the main player (${JSON.stringify(s.loop)})`);
        // BUG-3: Add clip is a job like any other tool's.
        await page.click('.edit-panel .add-segment-btn');
        await page.waitForSelector('.job-tray .job-row:has-text("Scene 1")', { timeout: 10000 });
        rec(true, 'Add clip shows in the job tray');
        await page.waitForFunction(() => !document.querySelector('.job-tray [data-job-action=cancel]'), null, { timeout: 300000 });
        await page.waitForTimeout(200);
        const clip = await page.evaluate(() => {
            const titles = window.playlist.items.map(i => i.title);
            const at = titles.findIndex(t => / - Scene 1\.mp4$/.test(t));
            return { titles, at, after: titles[at - 1], added: document.querySelector('.edit-panel .add-segment-btn')?.title };
        });
        rec(clip.at > 0 && clip.after === 'holiday-clip.webm', `its clip goes in right after the video (${clip.titles.join(', ')})`);
        rec(clip.added === 'Added', `and the row says so (${clip.added})`);
        await page.evaluate(() => {
            const pl = window.playlist;
            pl.removeItem(pl.items.findIndex(i => / - Scene 1\.mp4$/.test(i.title)));
        });
        await page.click('.edit-panel-back');
        await page.waitForTimeout(150);
        s = await state();
        rec(JSON.stringify(s.loop) === JSON.stringify(before.loop), `the loop is as it was after it (${JSON.stringify(s.loop)})`);

        rec(await openTool('detect-motion'), 'Motion opens in the panel');
        await page.click('.edit-panel-back');

        heading('speed stacks, though it reads its result back before it is done');
        await page.click('.edit-panel .tools-tile[data-action=reverse]');
        await page.waitForSelector('.edit-panel .reverse-btn');
        rec(await page.evaluate(() => document.querySelector('.edit-panel .reverse-btn').disabled),
            'at 1x forward with audio there is nothing to apply');
        await page.evaluate(() => {
            const slider = document.querySelector('.edit-panel .quality-slider');
            slider.value = '2';
            slider.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await page.click('.edit-panel .reverse-btn');
        await page.waitForTimeout(100);
        // Back to the playlist while it runs, and in again.
        await page.click('.edit-panel-back');
        await page.click('.edit-panel-back');
        rec(await page.isHidden('.edit-panel'), 'the playlist can be gone back to while it runs');
        // Read as it opens: a 2x speed-up of a short clip does not take long.
        const waitingAgain = await page.evaluate(() => {
            const pl = window.playlist;
            pl.ui.editPanel.open(pl.items.findIndex(i => i.title === 'holiday-clip.webm'));
            return [
                !document.querySelector('.edit-panel-busy').classList.contains('hidden'),
                document.querySelector('.edit-panel-tools').inert,
            ];
        });
        rec(waitingAgain[0] && waitingAgain[1], `opened again, the panel still waits for it, the tools locked (${waitingAgain})`);
        await settled();
        await loaded();
        s = await state();
        rec(s.steps === 'Speed' && Math.abs(s.duration - 6) < 0.5, `it is a step, half as long (${s.steps}, ${s.duration}s)`);
        rec(s.title === 'Edit', `it opens on the tool list, where it was left (${s.title})`);
        await page.click('.edit-panel-reset');
        await page.click('.edit-panel-confirm-yes');
        await loaded();
        return { log: s0.log, errors: s0.errors };
    } finally {
        await s0.close();
    }
}

async function runPersistenceAndSafety(browser, origin) {
    const s0 = await prepareSession(browser, origin, 'edit-panel-test-c');
    const { page, state, seek, settled, loaded, openPanel, rec, heading } = s0;
    try {
        heading('the edits are remembered with the copy');
        await openPanel('holiday-clip.webm');
        await page.evaluate(() => window.playlist.player.pause());
        const cut = async (from, to) => {
            await page.click('.edit-panel .tools-tile[data-action=trim]');
            await page.waitForSelector('.edit-panel #trim-set-start-btn');
            await seek(from);
            await page.click('.edit-panel #trim-set-start-btn');
            await seek(to);
            await page.click('.edit-panel #trim-set-end-btn');
            await page.click('.edit-panel .trim-btn');
            await page.waitForTimeout(100);
            await settled();
            await loaded();
            await page.click('.edit-panel-back');
        };
        await cut(2, 6);
        await cut(1, 3);
        let s = await state();
        rec(s.steps === 'Cut → Cut' && Math.abs(s.duration - 2) < 0.3, `two cuts made (${s.steps}, ${s.duration}s)`);
        rec(s.playlist.filter(t => t === 'holiday-clip-edited.mp4').length === 1, `one copy, by the same name (${s.playlist.join(', ')})`);
        await page.click('.edit-panel-back');
        await openPanel('holiday-clip-edited.mp4');
        s = await state();
        rec(s.steps === 'Cut → Cut', `opened again on the copy, the edits are there (${s.steps})`);
        await page.click('.edit-panel-back');

        await page.reload();
        await page.waitForFunction(() => window.playlist?.items?.length >= 2, null, { timeout: 60000 });
        await page.waitForTimeout(400);
        await openPanel('holiday-clip-edited.mp4');
        await loaded();
        s = await state();
        rec(s.steps === 'Cut → Cut', `after a reload as well (${s.steps})`);
        await page.click('.edit-panel-undo');
        await page.waitForFunction(() => document.querySelector('.edit-panel-steps')?.textContent === 'Cut', null, { timeout: 30000 });
        await loaded();
        s = await state();
        rec(s.playing === 'holiday-clip-edited.mp4' && Math.abs(s.duration - 4) < 0.3,
            `Undo brings back the first cut, from storage (${s.playing}, ${s.duration}s)`);
        await page.click('.edit-panel-reset');
        await page.click('.edit-panel-confirm-yes');
        await loaded();
        s = await state();
        const remembered = await page.evaluate(() => localStorage.getItem('jj:editHistory'));
        rec(s.playing === 'holiday-clip.webm' && !s.playlist.includes('holiday-clip-edited.mp4'), `Reset goes back to the original (${s.playlist.join(', ')})`);
        rec(remembered === null, 'and nothing is remembered any more');

        heading('names from files are text, not markup');
        const injected = await page.evaluate(async () => {
            const vtt = 'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nhi\n';
            const url = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
            await window.playlist.player.loadSubtitle(url, '<img id="pwn" src="x"><b>bold</b>');
            const labels = [...document.querySelectorAll('.subtitle-radio-option .radio-label')].map(l => l.textContent);
            return { markup: !!document.getElementById('pwn'), labels };
        });
        rec(!injected.markup && injected.labels.some(l => l.includes('<img id="pwn"')),
            `a subtitle track named with markup shows as text (${JSON.stringify(injected.labels)})`);

        heading('an error nothing caught is reported once');
        await page.evaluate(() => {
            for (let i = 0; i < 3; i++) setTimeout(() => { throw new Error('reporter-probe'); }, 0);
        });
        await page.waitForSelector('.mb-toast .mb-toast-action', { timeout: 5000 }).catch(() => null);
        const reported = await page.evaluate(() => [...document.querySelectorAll('.mb-toast')]
            .filter(t => t.querySelector('.mb-toast-action')).map(t => t.querySelector('.mb-toast-action').textContent));
        rec(reported.length === 1 && reported[0] === 'Copy details', `one toast with Copy details for three errors (${JSON.stringify(reported)})`);

        return { log: s0.log, errors: s0.errors };
    } finally {
        await s0.close();
    }
}

// --- the harness --------------------------------------------------------------

if (!existsSync(join(DIST, 'player.html'))) {
    console.error('dist/ is missing. Run `npm run build` first.');
    process.exit(1);
}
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

const { server, origin } = await serveDist();
const browser = await chromium.launch({ executablePath: browserPath, args: ['--no-sandbox', '--no-proxy-server'] });
try {
    const groups = await Promise.all([
        runCoreEditFlow(browser, origin),
        runToolsAndSpeed(browser, origin),
        runPersistenceAndSafety(browser, origin),
    ]);
    const allErrors = [];
    for (const g of groups) {
        for (const entry of g.log) {
            if (entry.type === 'heading') console.log(`\n${entry.text}`);
            else check(entry.ok, entry.label);
        }
        allErrors.push(...g.errors);
    }
    console.log('\nno errors');
    // The probe above is thrown on purpose.
    const unexpected = allErrors.filter(e => !e.includes('reporter-probe'));
    check(unexpected.length === 0, `no page errors${unexpected.length ? `: ${unexpected.join(' | ')}` : ''}`);
} catch (error) {
    fail++;
    console.log(`  FAIL  the run itself threw: ${error.message}`);
} finally {
    await browser.close();
    server.close();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
