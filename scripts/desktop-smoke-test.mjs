/**
 * The packaged app, actually launched.
 *
 * Everything else here tests the web build; the desktop app is the same code
 * behind a different front door -- loadFile, so file://, with node turned off
 * and a preload bridge. The things that break are the things that differ:
 * a page that never loads, a feature that assumed http(s), a module the
 * bundler kept out of the desktop copy.
 *
 * Run headless so it does not throw a window onto whoever is at the keyboard.
 *
 *   npm run build && cp -r dist desktop/build && node scripts/desktop-smoke-test.mjs
 */
import { _electron as electron } from 'playwright-core';
import { existsSync, readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';

// A profile of its own, thrown away after: the test must not read or write
// the user's real config, and must not collide with a JellyJump already
// running (the app allows one instance per profile).
const PROFILE = mkdtempSync(join(tmpdir(), 'jellyjump-smoke-'));
process.on('exit', () => {
    rmSync(PROFILE, { recursive: true, force: true });
    rmSync(`${PROFILE}-plain`, { recursive: true, force: true });
});

const ROOT = resolve(import.meta.dirname, '..');
/**
 * The Electron binary, as the electron package names it. Asked, not assumed
 * to be in dist/ already: since 45.5 the package fetches the binary the first
 * time it is asked for its path, not on install, so after `npm ci` dist/ is
 * empty and a spawn of the path there fails with ENOENT.
 */
const ELECTRON = createRequire(join(ROOT, 'desktop/package.json'))('electron');
let pass = 0, fail = 0;
const check = (ok, label) => { if (ok) { pass++; console.log(`  PASS  ${label}`); } else { fail++; console.log(`  FAIL  ${label}`); } };

if (!existsSync(resolve(ROOT, 'desktop/build/player.html'))) {
    console.error('desktop/build is missing. Run: npm run build && rm -rf desktop/build && cp -r dist desktop/build');
    process.exit(1);
}

// --ozone-platform=headless segfaults the moment a debugger attaches, so the
// window is real; it is closed again as soon as the checks are done.
// ── what the package says about itself ──
// electron-builder copies these straight into the .deb's Maintainer, Vendor
// and Homepage fields and into the installer metadata on every platform, so a
// placeholder here is not a note to self -- it is published. The repository
// this one named for three releases was a 404.
{
    const pkg = JSON.parse(readFileSync(resolve(ROOT, 'desktop/package.json'), 'utf8'));
    const blob = JSON.stringify(pkg);
    check(!/example\.com|example\.org|your-?name|TODO|FIXME/i.test(blob),
        `the package names a real author, not a placeholder (${pkg.author})`);
    const urls = [pkg.homepage, pkg.repository?.url].filter(Boolean);
    check(urls.length === 2 && urls.every(u => u.includes('github.com/jebin2/JellyJump')),
        `and points at the repository that exists (${urls.join(', ')})`);
}

// Started the way a person starts it -- no flags. Every other check here passes
// --no-sandbox itself, which is how the sandbox switches the app sets in code
// went unnoticed: appended after the zygote had started, they left some
// renderers sandboxed and unable to make shared memory, and a plain launch
// printed hundreds of thousands of "Creating shared memory ... failed" lines a
// second and never painted a window. Counted, not just looked at: a handful
// of lines is noise, a flood is a hung app.
if (process.platform === 'linux') {
    const { spawn } = await import('node:child_process');
    // No sandbox flags; only the throwaway profile, without which a JellyJump
    // already running makes this launch exit at once and prove nothing.
    const child = spawn(ELECTRON, ['.', `--user-data-dir=${PROFILE}-plain`], {
        cwd: resolve(ROOT, 'desktop'), stdio: ['ignore', 'ignore', 'pipe'],
        env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: '1' },
    });
    let flood = 0;
    child.stderr.on('data', d => { flood += (String(d).match(/platform_shared_memory_region/g) || []).length; });
    await new Promise(r => setTimeout(r, 8000));
    child.kill();
    await new Promise(r => setTimeout(r, 1500));
    check(flood < 10, `a plain launch is not stuck failing to make shared memory (${flood} errors in 8s)`);
}

const app = await electron.launch({
    args: ['.', '--no-sandbox', `--user-data-dir=${PROFILE}`],
    cwd: resolve(ROOT, 'desktop'),
    executablePath: ELECTRON,
    env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: '1' },
});

const page = await app.firstWindow({ timeout: 60000 });
const errs = [];
page.on('pageerror', e => errs.push(String(e).slice(0, 200)));
page.on('console', m => { if (m.type() === 'error') errs.push(`console: ${m.text().slice(0, 200)}`); });

await page.waitForLoadState('domcontentloaded');
check(/file:\/\/.*player\.html$/.test(page.url()), `the window opens the player from disk (${page.url().split('/').slice(-1)[0]})`);

await page.waitForFunction(() => !!window.player, null, { timeout: 60000 });
check(true, 'and the player comes up inside it');

// The bridge the renderer reaches the machine through. Without it the desktop
// build is the web build in a frame: no local library, no scanning, no share.
const bridge = await page.evaluate(() => Object.keys(window.desktop || window.electronAPI || {}).length);
check(bridge > 0, `the preload bridge is there (${bridge} entries)`);

// ── Watch Together, which has never been opened from a packaged build ──
// It is the one feature that cannot work the way it does on the web: a link
// "beside this page" resolves to a path on the host's own disk under file://,
// which is not a thing anyone else can open.
const party = await page.evaluate(async () => {
    const p = window.player;
    if (!p?.watchParty) return { missing: true };
    // A canvas to capture: the party refuses without something playing.
    return { supported: typeof RTCPeerConnection === 'function',
             viewerPage: p.watchParty._viewerPageUrl(window.location.href) };
});
check(!party.missing && party.supported, 'a watch party can be started from the desktop app');
check(/^https:\/\//.test(party.viewerPage || ''),
    `and the link it sends points at the web, not at this machine's disk (${party.viewerPage})`);

// O5: a media file nobody picked or scanned is not readable from the window.
const stray = join(PROFILE, 'not-picked.mp4');
writeFileSync(stray, 'x');
const strayRead = await page.evaluate((p) => window.electronAPI.readFile(p), stray);
check(strayRead?.success === false && /not granted/.test(strayRead.error || ''),
    `a media file the user never picked cannot be read from the window (${strayRead?.error})`);

const real = await page.evaluate(() => fetch('assets/icons/sprite.svg').then(r => r.ok).catch(() => false));
check(real, 'assets load over file:// as well, so the icons are not blank');

// BUG-6: an edited copy has no path on disk and nothing stores its blob, so
// once the player moved off it, it could never play again.
const copy = await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const pl = window.playlist, p = window.player;
    await pl.cancelMediaScan?.(); // its finds would shift the items about
    const at = (title) => pl.items.findIndex(i => i.title === title);
    const loaded = async () => {
        for (let i = 0; i < 100 && !(p.duration > 0 && !p.isLoading); i++) await new Promise(r => setTimeout(r, 100));
        return p.duration;
    };
    await pl.handleFiles([new File([bytes], 'smoke-original.webm', { type: 'video/webm' })]);
    pl.insertProcessedItem(pl.items[at('smoke-original.webm')], new Blob([bytes], { type: 'video/webm' }), 'smoke-edited.webm');
    await new Promise(r => setTimeout(r, 1500)); // the playlist saves meanwhile
    await pl.selectItem(at('smoke-edited.webm'), false);
    const first = await loaded();
    await pl.selectItem(at('smoke-original.webm'), false);
    await loaded();
    await pl.selectItem(at('smoke-edited.webm'), false);
    const again = await loaded();
    return { first, again, playing: pl.items[pl.activeIndex]?.title };
}, readFileSync(resolve(ROOT, 'scripts/fixtures/smoke-av.webm')).toString('base64'));
check(copy.first > 11 && copy.again > 11 && copy.playing === 'smoke-edited.webm',
    `an edited copy still plays after switching away and back (${copy.first}s, then ${copy.again}s, ${copy.playing})`);

// G4: a tool's result gets a file of its own in the app's copies folder; a
// file the user dropped in is theirs and is not copied.
const stored = await page.evaluate(async () => {
    const find = (title) => window.playlist.items.find(i => i.title === title);
    for (let i = 0; i < 50 && !find('smoke-edited.webm')?.localPath; i++) await new Promise(r => setTimeout(r, 100));
    return { edited: find('smoke-edited.webm')?.localPath ?? null, original: find('smoke-original.webm')?.localPath ?? null };
});
check(!!stored.edited && stored.edited.startsWith(join(PROFILE, 'copies')) && existsSync(stored.edited),
    `the edited copy is kept on disk, in the app's copies folder (${stored.edited?.split('/').slice(-2).join('/')})`);
check(!stored.original, 'the dropped original is not copied');

check(errs.length === 0, `nothing failed quietly${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`);
await app.close();

// And after a restart, the copy plays: before G4 it was gone with the window.
const again = await electron.launch({
    args: ['.', '--no-sandbox', `--user-data-dir=${PROFILE}`],
    cwd: resolve(ROOT, 'desktop'),
    executablePath: ELECTRON,
    env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: '1' },
});
try {
    const page2 = await again.firstWindow({ timeout: 60000 });
    await page2.waitForFunction(() => !!window.player && !!window.playlist?.items.length, null, { timeout: 60000 });
    const restarted = await page2.evaluate(async () => {
        const pl = window.playlist, p = window.player;
        await pl.cancelMediaScan?.();
        const at = pl.items.findIndex(i => i.title === 'smoke-edited.webm');
        if (at === -1) return { found: false };
        await pl.selectItem(at, false);
        for (let i = 0; i < 100 && !(p.duration > 0 && !p.isLoading); i++) await new Promise(r => setTimeout(r, 100));
        return { found: true, duration: p.duration, playing: pl.items[pl.activeIndex]?.title };
    });
    check(restarted.found && restarted.duration > 11 && restarted.playing === 'smoke-edited.webm',
        `after a restart the edited copy is still there and plays (${JSON.stringify(restarted)})`);

    // What the edit panel's Undo reads (by item id), and what removing the
    // item does: its copy goes (G1, now on desktop too).
    const removed = await page2.evaluate(async () => {
        const pl = window.playlist;
        const item = pl.items.find(i => i.title === 'smoke-edited.webm');
        const read = await pl.storage.loadFile(item.id);
        await pl.selectItem(pl.items.findIndex(i => i !== item && !i.isDiscovered), false).catch(() => {});
        pl.removeItem(pl.items.indexOf(item));
        await new Promise(r => setTimeout(r, 800));
        return { readSize: read?.size ?? 0 };
    });
    check(removed.readSize > 100000, `a copy reads back by its item id (${removed.readSize} bytes)`);
    check(!existsSync(stored.edited), 'removing the item from the playlist deletes its copy');
} finally {
    await again.close();
}

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
