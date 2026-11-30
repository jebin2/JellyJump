import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
/**
 * A shared library that cannot be reached when the page loads (its machine is
 * off, or behind a VPN not connected yet) stays in the playlist as an offline
 * folder with a reload button, rather than vanishing until its link is pasted
 * again (ui/player/PlaylistRemoteLibraries.js, PlaylistRenderer.js).
 *
 *   npm run build && node scripts/remote-library-offline-test.mjs
 */
const DIST = join(import.meta.dirname, '../dist');
const T = { '.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.ttf':'font/ttf','.wasm':'application/wasm','.png':'image/png' };
const site = createServer(async (req, res) => { try { const p = decodeURIComponent(req.url.split('?')[0]); const f = join(DIST, p === '/' ? 'index.html' : p); await stat(f);
  res.writeHead(200, { 'Content-Type': T[extname(f)] || 'application/octet-stream', 'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp' }); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
await new Promise(r => site.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${site.address().port}`;
// The library's port, nothing listening yet.
const probe = createServer(); await new Promise(r => probe.listen(0, '127.0.0.1', r)); const libPort = probe.address().port; probe.close();
const link = `http://127.0.0.1:${libPort}/?token=abc`;
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization', 'Cross-Origin-Resource-Policy': 'cross-origin' };
const lib = createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors).end(); return; }
  if (req.url.startsWith('/api/library/stream')) { res.writeHead(404, cors).end(); return; }
  if (req.url.startsWith('/api/library')) { res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ name: 'Home laptop', items: [ { id: 'a', name: 'one.mp4', size: 10, folder: 'Films' }, { id: 'b', name: 'two.mp4', size: 10 } ] })); return; }
  res.writeHead(404, cors).end();
});
const executablePath = [process.env.CHROMIUM_PATH, process.env.CHROME_PATH, '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome']
    .filter(Boolean).find((p) => existsSync(p));
const browser = await chromium.launch({ executablePath });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await ctx.addInitScript(([l]) => { if (!localStorage.getItem('jj:remoteLibraries')) { localStorage.setItem('jj:remoteLibraries', JSON.stringify([l])); localStorage.setItem('jj:remoteLibraryNames', JSON.stringify({ [l]: 'Home laptop' })); } }, [link]);
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message));
let ok = 0, bad = 0; const check = (n, c, d='') => { c ? ok++ : bad++; console.log(`  ${c ? 'PASS' : 'FAIL'}  ${n}${d ? ` (${d})` : ''}`); };
await page.goto(`${origin}/player.html`);
await page.waitForSelector('.playlist-folder.offline', { timeout: 20000 }).catch(() => {});
const row = await page.evaluate(() => { const r = document.querySelector('.playlist-folder.offline'); return r && { text: r.textContent.replace(/\s+/g, ' ').trim(), title: r.querySelector('.playlist-folder-header').title }; });
check('unreachable after a refresh: still listed, offline', !!row && /Home laptop/.test(row.text) && /offline/.test(row.text), JSON.stringify(row));
check('the link is kept', await page.evaluate(() => JSON.parse(localStorage.getItem('jj:remoteLibraries') || '[]').length === 1));
await page.click('.playlist-folder.offline .folder-info-btn');
await page.waitForTimeout(400);
const dialog = await page.evaluate(() => document.querySelector('.share-menu')?.closest('.mb-modal')?.textContent.replace(/\s+/g, ' ') || '');
check('its details name it and say it cannot be reached', /Home laptop/.test(dialog) && /cannot be reached/.test(dialog), dialog.slice(0, 160));
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
// Still unreachable: retry keeps it.
await page.click('.playlist-folder.offline .folder-refresh-btn');
const t0 = Date.now();
check('reload shows it connecting', await page.evaluate(() => /connecting/.test(document.querySelector('.playlist-folder.offline')?.textContent || '')));
await page.waitForFunction(() => !window.playlist.state.loadingRemoteSources.size, null, { timeout: 30000 });
check('retry while still unreachable keeps it offline', await page.evaluate(() => /offline/.test(document.querySelector('.playlist-folder.offline')?.textContent || '')), `${Date.now() - t0} ms to give up`);
// "VPN connected": the machine answers now.
await new Promise(r => lib.listen(libPort, '127.0.0.1', r));
await page.click('.playlist-folder.offline .folder-refresh-btn');
await page.waitForFunction(() => window.playlist.items.filter(i => i.remoteSource).length === 2, null, { timeout: 15000 }).catch(() => {});
const after = await page.evaluate(() => ({ offline: !!document.querySelector('.playlist-folder.offline'), items: window.playlist.items.filter(i => i.remoteSource).map(i => i.path), folder: !!document.querySelector('.playlist-folder[data-remote-source]') }));
check('reload after it is reachable loads it in place', !after.offline && after.items.length === 2 && after.folder, JSON.stringify(after));
// Reload the page while reachable: comes back normally.
await page.reload();
await page.waitForFunction(() => window.playlist?.items?.filter(i => i.remoteSource).length === 2, null, { timeout: 15000 }).catch(() => {});
check('a refresh while reachable restores it', await page.evaluate(() => window.playlist.items.filter(i => i.remoteSource).length === 2 && !document.querySelector('.playlist-folder.offline')));
// Machine gone again, refresh, then remove the offline row: the link is forgotten.
lib.close(); lib.closeAllConnections?.();
await page.reload();
await page.waitForSelector('.playlist-folder.offline', { timeout: 20000 }).catch(() => {});
check('down again after a refresh: offline row again', await page.evaluate(() => !!document.querySelector('.playlist-folder.offline')));
await page.click('.playlist-folder.offline .folder-remove-btn');
await page.waitForTimeout(300);
check('remove forgets it', await page.evaluate(() => !document.querySelector('.playlist-folder.offline') && JSON.parse(localStorage.getItem('jj:remoteLibraries') || '[]').length === 0));
check('no uncaught errors', errs.length === 0, errs.join(' | '));
console.log(`${ok} passed, ${bad} failed`);
await browser.close(); site.close();
process.exit(bad ? 1 : 0);
