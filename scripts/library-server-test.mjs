/**
 * Tests the library server's contract, with emphasis on the parts that would be
 * a security hole if wrong: auth, what is addressable, and Range handling.
 *
 * Plain Node, no Electron — the server and index are ordinary modules, and
 * keeping this out of the Electron harness makes it fast enough to run often.
 *
 *   node scripts/library-server-test.mjs
 */
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const server = require('../desktop/library-server.js');
const index = require('../desktop/library-index.js');

let pass = 0, fail = 0;
const check = (ok, label) => {
    if (ok) { pass++; console.log(`  PASS  ${label}`); }
    else { fail++; console.log(`  FAIL  ${label}`); }
};

// A scan root with a file inside, plus a secret outside it that a symlink
// points at — the classic way a media server leaks arbitrary files.
const tmp = mkdtempSync(path.join(tmpdir(), 'jj-srv-'));
const root = path.join(tmp, 'media');
const outside = path.join(tmp, 'outside');
mkdirSync(root); mkdirSync(outside);

const clipPath = path.join(root, 'clip.mp4');
const body = Buffer.from('0123456789abcdefghijklmnopqrstuvwxyz');
writeFileSync(clipPath, body);

const subtitlePath = path.join(root, 'clip.srt');
const subtitleBody = Buffer.from('1\n00:00:00,000 --> 00:00:01,000\nhello\n');
writeFileSync(subtitlePath, subtitleBody);

const secretPath = path.join(outside, 'secret.mp4');
writeFileSync(secretPath, 'TOP SECRET');
const escapePath = path.join(root, 'escape.mp4');
symlinkSync(secretPath, escapePath);

index.setRoots([root]);
index.addBatch([
    {
        path: clipPath,
        name: 'clip.mp4',
        size: body.length,
        mtime: Date.now(),
        ext: '.mp4',
        subtitles: [{
            path: subtitlePath,
            name: 'clip.srt',
            size: subtitleBody.length,
            mtime: Date.now(),
            ext: '.srt',
        }],
    },
    { path: escapePath, name: 'escape.mp4', size: 10, mtime: Date.now(), ext: '.mp4' },
]);

const listPath = path.join(root, 'songs.jjlist');
index.addLinkList({
    path: listPath,
    name: 'songs.jjlist',
    mtime: Date.now(),
    text: 'A Song : https://www.youtube.com/watch?v=8scL5oJX6CM\nhttps://youtu.be/1PukR-byRZg\n',
});

const TOKEN = 'a'.repeat(64);
const { port } = await server.start({ token: TOKEN, origins: ['https://jellyjump.voidall.com'] });
const base = `http://127.0.0.1:${port}`;
const auth = { Authorization: `Bearer ${TOKEN}` };

console.log('health (no token)');
{
    const res = await fetch(`${base}/health`);
    const body = await res.json();
    const { version } = require('../desktop/package.json');
    check(res.status === 200 && body.status === 'ok' && body.version === version, `up, with the desktop app's version (${JSON.stringify(body)})`);
    check(Object.keys(body).sort().join() === 'status,version', 'and nothing about the library: no name, no count');
    check((await fetch(`${base}/health`, { method: 'POST' })).status === 405, 'GET only');
}

console.log('\nauth');
check((await fetch(`${base}/api/library`)).status === 401, 'no token is rejected');
check((await fetch(`${base}/api/library`, { headers: { Authorization: 'Bearer wrong' } })).status === 401,
    'a wrong token is rejected');
check((await fetch(`${base}/api/library?token=${TOKEN}`)).status === 200,
    'the token is accepted in the query string (UrlSource cannot set headers)');
check((await fetch(`${base}/api/library`, { headers: auth })).status === 200,
    'the token is accepted as a bearer header');

console.log('\nthe share link itself');
// The generated link points at "/", so this is the path a user hits first.
// It 404'd before, which read as the whole feature being broken.
const landing = await fetch(`${base}/?token=${TOKEN}`);
check(landing.status === 200, `opening the link works (${landing.status})`);
check((landing.headers.get('content-type') || '').includes('text/html'),
    'the link renders a page rather than JSON');
const landingBody = await landing.text();
check(landingBody.includes('Add from URL'), 'the page says what to do with the link');
check((await fetch(`${base}/`)).status === 401, 'the link still requires the token');

console.log('\nlisting');
const listing = await (await fetch(`${base}/api/library`, { headers: auth })).json();
check(Array.isArray(listing.items) && listing.items.length === 2, `lists the indexed files (${listing.items.length})`);
check(listing.items.every(i => !JSON.stringify(i).includes(tmp)),
    'no absolute paths are leaked to the client');
check(listing.items.every(i => /^[a-f0-9]{16}$/.test(i.id)), 'every item has an opaque id');
check(!listing.items.some(i => i.name.endsWith('.srt')),
    'a sidecar subtitle is not listed as a video');
check(listing.items.find(i => i.name === 'clip.mp4')?.subtitles?.length === 1,
    'its sidecar travels with the video');
check(!JSON.stringify(listing.items.find(i => i.name === 'clip.mp4')?.subtitles).includes(tmp),
    'without leaking the subtitle path');

console.log('\nwhat is addressable');
const clip = listing.items.find(i => i.name === 'clip.mp4');
const escape = listing.items.find(i => i.name === 'escape.mp4');
check((await fetch(`${base}/api/stream/${clip.id}`, { headers: auth })).status === 200,
    'an indexed file streams');
const subtitleId = clip?.subtitles?.[0]?.id;
const subtitleResponse = await fetch(`${base}/api/stream/${subtitleId}`, { headers: auth });
check(subtitleResponse.status === 200, 'its sidecar streams');
check(await subtitleResponse.text() === subtitleBody.toString(), 'with the subtitle bytes');
check((subtitleResponse.headers.get('content-type') || '').includes('application/x-subrip'),
    'and a subtitle content type');
check((await fetch(`${base}/api/stream/${escape.id}`, { headers: auth })).status === 404,
    'a symlink escaping the scan root is refused');
check((await fetch(`${base}/api/stream/${'0'.repeat(16)}`, { headers: auth })).status === 404,
    'an unknown id is refused');
check((await fetch(`${base}/api/stream/../../etc/passwd`, { headers: auth })).status === 404,
    'a path instead of an id is refused');

console.log('\na file\'s own key (stream URLs carry it instead of the token)');
check(/^[a-f0-9]{32}$/.test(clip.sig) && /^[a-f0-9]{32}$/.test(clip.subtitles?.[0]?.sig ?? ''),
    'the listing gives each file, and each subtitle, a key');
check(!JSON.stringify(listing).includes(TOKEN), 'and never the token');
check((await fetch(`${base}/api/stream/${clip.id}?sig=${clip.sig}`)).status === 200, 'a file streams with its key and no token');
check((await fetch(`${base}/api/stream/${subtitleId}?sig=${clip.subtitles[0].sig}`)).status === 200, 'so does its subtitle');
check((await fetch(`${base}/api/stream/${escape.id}?sig=${clip.sig}`)).status === 401, 'one file\'s key does not open another');
check((await fetch(`${base}/api/library?sig=${clip.sig}`)).status === 401, 'nor the listing');
check((await fetch(`${base}/api/stream/${clip.id}?sig=${'0'.repeat(32)}`)).status === 401, 'a made-up key is refused');
check((await fetch(`${base}/api/stream/${clip.id}?token=${TOKEN}`)).status === 200, 'the token in the URL still works, for older clients');

console.log('\nrange requests (seeking depends on these)');
const whole = await fetch(`${base}/api/stream/${clip.id}`, { headers: auth });
check(whole.headers.get('accept-ranges') === 'bytes', 'advertises byte ranges');
check(Number(whole.headers.get('content-length')) === body.length, 'full request sends the whole file');

const partial = await fetch(`${base}/api/stream/${clip.id}`, { headers: { ...auth, Range: 'bytes=4-9' } });
check(partial.status === 206, 'a range request returns 206');
check(partial.headers.get('content-range') === `bytes 4-9/${body.length}`, 'reports the right Content-Range');
check(await partial.text() === '456789', 'returns exactly the requested bytes');

const saved = await fetch(`${base}/api/stream/${clip.id}?download=1`, { headers: auth });
check(saved.headers.get('content-disposition') === `attachment; filename*=UTF-8''${encodeURIComponent(clip.name)}`
    && partial.headers.get('content-disposition') === null, `?download=1 is sent to be saved (${saved.headers.get('content-disposition')}), playback is not`);
await saved.arrayBuffer();
const openEnded = await fetch(`${base}/api/stream/${clip.id}`, { headers: { ...auth, Range: 'bytes=30-' } });
check(await openEnded.text() === 'uvwxyz', 'an open-ended range runs to the end');

const suffix = await fetch(`${base}/api/stream/${clip.id}`, { headers: { ...auth, Range: 'bytes=-6' } });
check(await suffix.text() === 'uvwxyz', 'a suffix range returns the last bytes');

const etag = partial.headers.get('etag');
check(/^"[0-9a-f]+-[0-9a-f]+"$/.test(etag || ''), `names the file's version (ETag ${etag})`);
check(whole.headers.get('etag') === etag, 'the same for every request of the unchanged file');
utimesSync(clipPath, new Date(), new Date(Date.now() + 60000));   // replaced: same size, newer
const changed = await fetch(`${base}/api/stream/${clip.id}`, { headers: { ...auth, Range: 'bytes=0-0' } });
check(changed.headers.get('etag') !== etag, 'a different one once the file changed, even at the same size');

const bad = await fetch(`${base}/api/stream/${clip.id}`, { headers: { ...auth, Range: 'bytes=999-1200' } });
check(bad.status === 416, 'an unsatisfiable range returns 416');

console.log('\nCORS (the hosted page is a different origin)');
const cors = await fetch(`${base}/api/library`, {
    headers: { ...auth, Origin: 'https://jellyjump.voidall.com' },
});
check(cors.headers.get('access-control-allow-origin') === 'https://jellyjump.voidall.com',
    'allows the hosted origin');
check((cors.headers.get('access-control-expose-headers') || '').includes('Content-Range'),
    'exposes Content-Range, without which seeking cannot work');
check((cors.headers.get('access-control-expose-headers') || '').includes('ETag'),
    'exposes ETag, which the player\'s buffer checks');
const foreign = await fetch(`${base}/api/library`, { headers: { ...auth, Origin: 'https://evil.example' } });
check(!foreign.headers.get('access-control-allow-origin'), 'does not allow an unknown origin');

console.log('link lists travel with the listing');
const withLists = await (await fetch(`${base}/api/library`, { headers: auth })).json();
check(Array.isArray(withLists.linkLists) && withLists.linkLists.length === 1,
    'a .jjlist appears in the listing');
check(withLists.linkLists[0].name === 'songs.jjlist' && withLists.linkLists[0].text.includes('8scL5oJX6CM'),
    'as its name and its text, for the client to parse');
check(!withLists.linkLists[0].path, 'without its path, which is not the client\'s business');
check(!withLists.items.some(i => i.name.endsWith('.jjlist')),
    'and never as a file in the listing');

const streamed = await (await fetch(`${base}/api/library/stream`, { headers: auth })).text();
const lines = streamed.trim().split('\n').map(JSON.parse);
check(lines.filter(l => l.kind === 'linklist').length === 1, 'and on its own line when streamed');
check(lines[1]?.kind === 'linklist', 'ahead of the files, so it lands with the first batch');

// The point of keeping link lists out of the file index: a playlist file is not
// something to serve, and the index is what /api/stream answers from.
console.log('a link list is not fetchable');
check((await fetch(`${base}/api/stream/${index.idFor(listPath)}`, { headers: auth })).status === 404,
    'its id resolves to nothing, so it cannot be downloaded');

// A zero-byte video (what a failed download leaves behind) used to throw out of
// the request handler -- an uncaught exception in the app's main process,
// triggered by whoever asked for it.
console.log('an empty file');
const emptyPath = path.join(root, 'empty.mp4');
writeFileSync(emptyPath, '');
index.addBatch([{ path: emptyPath, name: 'empty.mp4', size: 0, mtime: Date.now(), ext: '.mp4' }]);
let crashed = null;
const onCrash = (e) => { crashed = e; };
process.on('uncaughtException', onCrash);
const emptyRes = await fetch(`${base}/api/stream/${index.idFor(emptyPath)}`, { headers: auth });
const emptyBody = await emptyRes.arrayBuffer();
await new Promise((r) => setTimeout(r, 100));
process.off('uncaughtException', onCrash);
check(!crashed, `is served without throwing (${crashed?.code || 'no exception'})`);
check(emptyRes.status === 200 && emptyBody.byteLength === 0, 'as an empty 200');
check(emptyRes.headers.get('content-length') === '0', 'saying so');
check((await fetch(`${base}/api/stream/${index.idFor(emptyPath)}`,
    { headers: { ...auth, Range: 'bytes=0-9' } })).status === 416, 'and a range into it is refused');

// ── reaching a private address from a public page ────────────────────────────
// A library on a tailnet is a private address, and browsers refuse to let a
// page served from the public internet reach one unless the device opts in on
// the preflight. Reported from a real console as "Permission was denied for
// this request to access the `local` address space", with the app able to say
// only that it could not reach the server.
const preflight = (origin, askPna) => fetch(`${base}/api/info`, {
    method: 'OPTIONS',
    headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'GET',
        ...(askPna ? { 'Access-Control-Request-Private-Network': 'true' } : {}),
    },
});

console.log('\nprivate network access');
const pnaAllowed = await preflight('https://jellyjump.voidall.com', true);
check(pnaAllowed.headers.get('access-control-allow-private-network') === 'true',
    'a trusted origin asking to reach this private address is allowed to');

const pnaUnasked = await preflight('https://jellyjump.voidall.com', false);
check(pnaUnasked.headers.get('access-control-allow-private-network') === null,
    'and the header is not volunteered when nothing asked for it');

const pnaForeign = await preflight('https://evil.example', true);
check(pnaForeign.headers.get('access-control-allow-private-network') === null,
    'an origin that is not trusted is refused, so this opens nothing else up');

await server.stop();
rmSync(tmp, { recursive: true, force: true });

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
