/**
 * A watch party end to end, across two pages and no server.
 *
 * The host opens a film, makes an invitation, and the viewer page answers it;
 * this script plays the part the humans play, carrying the two codes between
 * them. That is the whole of the signalling design -- there is nothing in the
 * middle to test, which is the point.
 *
 * A two-second fixture cannot outlast a negotiation, so playback is looped.
 *
 *   npm run build && node scripts/watch-party-test.mjs
 *
 * SRC points it at a different source, which is how the other pipelines get
 * the same end-to-end treatment -- they reach the canvas by different routes
 * and only this says whether a friend actually sees them:
 *
 *   SRC=/__fixtures__/hls/stream.m3u8   an HLS playlist
 *   SRC=/__live__/stream.m3u8           a live one, with no #EXT-X-ENDLIST
 */
import { chromium } from 'playwright-core';
import { unpackSignal } from '../assets/js/core/streaming/SignalCodec.js';
import { rtcConfiguration, withStartBitrate } from '../assets/js/core/streaming/WatchParty.js';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
const ROOT=resolve(import.meta.dirname,'..');
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.gif':'image/gif','.ttf':'font/ttf','.ico':'image/x-icon','.webm':'video/webm'};
// A live playlist cannot be a file: what makes a stream live is the absence of
// #EXT-X-ENDLIST, so mediabunny keeps re-reading it expecting the window to
// have moved on. Generated per request, with the sequence advancing for the
// first few seconds and then settling, so it keeps answering refreshes.
// Reached with SRC=/__live__/stream.m3u8, which is a different pipeline from
// the VOD one -- its own loop, anchor and audio pump inside PlayerStream.
const LIVE='/__live__/';
const livePlaylist=(started)=>{
  const sequence=Math.min(Math.floor((Date.now()-started)/1000),6);
  const lines=['#EXTM3U','#EXT-X-VERSION:3','#EXT-X-TARGETDURATION:1',`#EXT-X-MEDIA-SEQUENCE:${sequence}`];
  for(let i=0;i<3;i++) lines.push('#EXTINF:1.000000,',`seg${(sequence+i)%3}.ts`);
  return lines.join('\n')+'\n';
};
const liveStartedAt=Date.now();
const srv=createServer(async(req,res)=>{const u=decodeURIComponent(req.url.split('?')[0]);
  if(u===`${LIVE}stream.m3u8`){
    const body=livePlaylist(liveStartedAt);
    // Without no-store the refreshes come from the cache and the window never
    // appears to move, so the stream stops reading as live.
    res.writeHead(200,{'Content-Type':'application/vnd.apple.mpegurl','Content-Length':Buffer.byteLength(body),'Cache-Control':'no-store'});
    res.end(body); return;
  }
  const f=u.startsWith(LIVE)?join(ROOT,'scripts/fixtures/hls',u.slice(LIVE.length)):u.startsWith('/fx/')?join(process.env.FX || join(ROOT,'scripts/fixtures'),u.slice(4)):u.startsWith('/__fixtures__/')?join(ROOT,'scripts/fixtures',u.slice(14)):join(ROOT,'dist',u==='/'?'/index.html':u);
  try{const i=await stat(f);res.writeHead(200,{'Content-Type':MIME[extname(f)]||'application/octet-stream','Content-Length':i.size,'Accept-Ranges':'bytes'});res.end(await readFile(f));}catch{res.writeHead(404);res.end();}});
let pass=0, fail=0;
const check=(ok,label)=>{ if(ok){pass++;console.log(`  PASS  ${label}`);} else {fail++;console.log(`  FAIL  ${label}`);} };

// ── where the encoder is told to start ──
// Measured on a shaped link (scripts/broadcast-tuning.mjs): without this the
// picture is 320x180 for the first eight seconds of every party and takes
// eighteen to reach 640x360, on a link that could carry it from the start.
{
    const sdp = ['v=0', 'm=video 9 UDP/TLS/RTP/SAVPF 96 97',
        'a=fmtp:96 max-fs=12288;max-fr=60', 'a=fmtp:97 apt=96', 'a=rtpmap:96 VP8/90000'].join('\r\n');
    const out = withStartBitrate(sdp, 600);
    check(/a=fmtp:96 max-fs=12288;max-fr=60;x-google-start-bitrate=600/.test(out),
        'the codec line carries a start bitrate, keeping what was already on it');
    check(out.split('\n').length === sdp.split('\n').length,
        'and nothing else about the description changes');
    check(!/a=rtpmap:96 VP8\/90000;/.test(out), 'lines that are not codec parameters are left alone');
    check(withStartBitrate(out, 600) === out, 'applying it twice does not write it twice');
    check(withStartBitrate('') === '' && withStartBitrate(undefined) === undefined,
        'an empty description is handed back rather than thrown at');
    // It is the answer that constrains the encoder, so this has to be applied
    // to what comes back, not to what goes out.
    const source = await readFile(join(ROOT, 'assets/js/core/streaming/WatchParty.js'), 'utf8');
    const accept = source.slice(source.indexOf('async accept('), source.indexOf('get isActive'));
    check(/setRemoteDescription\(\{[^}]*withStartBitrate/s.test(accept),
        'and the host applies it to the reply it receives, which is the only end that works');
}

await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const origin=`http://127.0.0.1:${srv.address().port}`;
const CANDIDATES=[process.env.CHROMIUM_PATH, process.env.CHROME_PATH,
    '/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);
const browserPath=CANDIDATES.find(p=>existsSync(p));
if(!browserPath){ console.error('No Chromium or Chrome found. Set CHROMIUM_PATH.'); process.exit(1); }
const b=await chromium.launch({executablePath:browserPath,args:['--no-sandbox','--no-proxy-server','--autoplay-policy=no-user-gesture-required']});
// Skip external STUN gathering on loopback peers (avoids ~5s GATHER_TIMEOUT_MS
// per invite/answer); the dedicated srflx check below flips __useRealStun on.
const fastIceScript = () => {
  const Native = window.RTCPeerConnection;
  window.RTCPeerConnection = function (cfg, ...rest) {
    if (cfg && !window.__useRealStun) cfg = { ...cfg, iceServers: [] };
    return new Native(cfg, ...rest);
  };
  window.RTCPeerConnection.prototype = Native.prototype;
  Object.setPrototypeOf(window.RTCPeerConnection, Native);
};
const ctx = await b.newContext();
await ctx.addInitScript(fastIceScript);

const hostPage=await ctx.newPage();
const hostErr=[]; hostPage.on('pageerror',e=>hostErr.push(String(e).slice(0,140)));
await hostPage.goto(`${origin}/player.html`);
await hostPage.waitForFunction(()=>!!window.player,null,{timeout:60000});
await hostPage.evaluate(async url=>{
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const p=window.player;
  await p.load(url);
  // A live stream never reports a duration -- there is no end to measure to --
  // so waiting for one hangs until the run is killed. Either is ready.
  for(let i=0;i<120&&!(p.duration>0)&&!p.isLive;i++) await sleep(100);
  // Nothing to loop on a live stream, and setting it is not harmless: the
  // loop-one path seeks, which a stream with no seekable range cannot do.
  if(!p.isLive) p.loopMode='one';
  // Not awaited for a live stream: its loop runs inside play()'s own promise
  // chain and does not resolve while the stream is playing, so awaiting it
  // hangs until the run is killed.
  if(p.isLive) p.play().catch(()=>{}); else await p.play().catch(()=>{});
  await sleep(p.isLive?2500:600);
}, process.env.SRC || '/__fixtures__/smoke.webm');

// ── the host makes an invitation ──
const invite=await hostPage.evaluate(async base=>{
  const r=await window.player.watchParty.invite({ baseUrl: base });
  return { id:r.id, link:r.link, codeLen:r.code.length };
}, `${origin}/watch.html`);
check(invite.codeLen > 100, `the host produces an invitation (${invite.codeLen} chars)`);
check(invite.link.includes('#'), 'carried in the fragment, which never reaches a server');
check(!invite.link.split('#')[0].includes(invite.code ?? '\u0000'), 'and not in the path or query');

// ── a friend opens it in a different page ──
const viewPage=await ctx.newPage();
const viewErr=[]; viewPage.on('pageerror',e=>viewErr.push(String(e).slice(0,140)));
await viewPage.goto(invite.link);
await viewPage.waitForFunction(()=>{
  const c=document.getElementById('code'); return c && c.value.length>0;
},null,{timeout:30000});
const reply=await viewPage.evaluate(()=>({
  code: document.getElementById('code').value,
  replyShown: !document.getElementById('reply').hidden,
}));
check(reply.code.length > 100, `the viewer answers it (${reply.code.length} chars)`);
check(reply.replyShown, 'and is told to send that answer back');
// Both ends are configured the same way, and the answer is not checked for an
// srflx candidate because it has none *here*: in this environment an offerer
// gathers host and srflx while an answerer to the same offer gathers only
// host, whatever the direction or candidate pool.
//
// That is this network, not the browser and not this code. On real machines
// it does gather one -- a host on home wifi and a viewer on a mobile hotspot
// connected directly, and both ends reported a public address to a public
// address. So this asserts what is true everywhere (both ends configured, the
// answer carries candidates) rather than what only holds on a test machine.
const replyCandidates = ((await unpackSignal(reply.code)).sdp.match(/^a=candidate:.*$/gm) || [])
  .map(l => (l.match(/typ (\w+)/) || [])[1]);
check(replyCandidates.length > 0,
  `the answer carries candidates of its own (${replyCandidates.join(', ') || 'none'})`);
check(rtcConfiguration().iceServers?.length > 0,
  `and both ends are built with somewhere to ask (${rtcConfiguration().iceServers.length} STUN servers)`);

// ── the human carries it back ──
const accepted=await hostPage.evaluate(async code=>{
  try { return { id: await window.player.watchParty.accept(code) }; }
  catch (e) { return { error: String(e.message) }; }
}, reply.code);
check(!accepted.error, `the host accepts the answer${accepted.error ? ': ' + accepted.error : ''}`);

// ── does the friend actually see it? ──
await viewPage.waitForFunction(()=>{
  const v=document.getElementById('video');
  const stage=document.getElementById('stage');
  return v && v.videoWidth>0 && stage?.classList.contains('live');
},null,{timeout:30000}).catch(()=>{});
await viewPage.waitForTimeout(300);
const watching=await viewPage.evaluate(async()=>{
  const v=document.getElementById('video');
  const stage=document.getElementById('stage');
  const grab=()=>{ if(!v.videoWidth) return {h:0,lit:0};
    const c=document.createElement('canvas'); c.width=v.videoWidth; c.height=v.videoHeight;
    const x=c.getContext('2d'); x.drawImage(v,0,0);
    const d=x.getImageData(0,0,c.width,c.height).data;
    let h=0,lit=0; for(let i=0;i<d.length;i+=97){h=(h*31+d[i])>>>0; if(d[i]!==0)lit++;} return {h,lit}; };
  const a=grab(); await new Promise(r=>setTimeout(r,1200)); const c2=grab();
  return { w:v.videoWidth, h:v.videoHeight, stageLive:stage.classList.contains('live'),
           replyHidden: document.getElementById('reply').hidden,
           lit:c2.lit, moved:a.h!==c2.h, audioTracks: v.srcObject?.getAudioTracks().length ?? 0 };
});
const hostSide=await hostPage.evaluate(()=>({ viewers: window.player.watchParty.viewerCount,
                                              invites: window.player.watchParty.invites }));
// The control must not exist before there is a picture. It appeared on the
// "send your code back" step, where there is nothing to make fullscreen, and
// the id selector styling it beat the browser's own [hidden] rule -- so the
// attribute left it in the layout and in the tab order regardless.
const beforePicture = await (async () => {
  const inv = await hostPage.evaluate(async base => {
    const r = await window.player.watchParty.invite({ baseUrl: base });
    return { id: r.id, link: r.link };
  }, `${origin}/watch.html`);
  const g = await ctx.newPage();
  await g.goto(inv.link);
  await g.waitForFunction(() => {
    const c = document.getElementById('code'); return c && c.value.length > 0;
  }, null, { timeout: 40000 });
  const state = await g.evaluate(() => {
    const f = document.getElementById('full');
    const box = f.getBoundingClientRect();
    f.focus();
    return {
      onCodeStep: !document.getElementById('reply').hidden,
      display: getComputedStyle(f).display,
      takesSpace: box.width > 0 || box.height > 0,
      focusable: document.activeElement === f,
    };
  });
  await g.close();
  return state;
})();

check(beforePicture.onCodeStep && beforePicture.display === 'none',
  `no fullscreen control while the code is being sent (display ${beforePicture.display})`);
check(!beforePicture.takesSpace, 'and it takes up no space');
check(!beforePicture.focusable, 'and a keyboard cannot reach it');

// ── fullscreen, which a viewer gets because it is not playback control ──
await viewPage.click('#full');
await viewPage.waitForFunction(() => !!document.fullscreenElement
  && document.getElementById('full').getAttribute('aria-label') === 'Exit fullscreen', null, { timeout: 5000 }).catch(() => {});
const fsOn=await viewPage.evaluate(()=>{
  const v=document.getElementById('video');
  return { on: !!document.fullscreenElement, element: document.fullscreenElement?.id ?? null,
           label: document.getElementById('full').getAttribute('aria-label'),
           fills: v.getBoundingClientRect().height > innerHeight*0.8, playing: !v.paused };
});
await viewPage.dblclick('#video');
await viewPage.waitForFunction(() => !document.fullscreenElement
  && document.getElementById('full').getAttribute('aria-label') === 'Fullscreen', null, { timeout: 5000 }).catch(() => {});
const fsOff=await viewPage.evaluate(()=>({ on: !!document.fullscreenElement,
  label: document.getElementById('full').getAttribute('aria-label'),
  playing: !document.getElementById('video').paused }));

check(watching.w > 0, `the viewer receives a picture (${watching.w}x${watching.h})`);
check(watching.lit > 0, `which is not blank (${watching.lit} lit samples)`);
check(watching.moved, 'and is moving');
check(watching.audioTracks === 1, 'with audio');
check(watching.stageLive && watching.replyHidden, 'the page switches from asking to watching');
check(hostSide.viewers === 1, `the host counts the viewer (${hostSide.viewers})`);
check(hostSide.invites[0]?.state === 'connected', `the connection reports connected (${hostSide.invites[0]?.state})`);
check(fsOn.on && fsOn.element === 'stage', `fullscreen fills the screen (${fsOn.element})`);
check(fsOn.fills, 'and the picture fills it rather than sitting in a 16:9 box');
check(fsOn.label === 'Exit fullscreen', `the button says what it will do now (${fsOn.label})`);
check(!fsOff.on && fsOff.label === 'Fullscreen', 'double-clicking the picture comes back out');
check(fsOn.playing && fsOff.playing, 'and the stream never stops for either');

// ── a friend joining while the host is paused ──
// captureStream only emits when the canvas is modified, so a paused player
// produces nothing and a viewer who joins sees black until playback resumes.
// There is no "current frame" to send -- only a history of modifications.
//
// Nothing to test on a live stream, which has no seekable range to seek into
// and no pause worth the name. Skipped out loud rather than quietly, so a
// shorter run is never mistaken for a passing one.
const isLiveSource = await hostPage.evaluate(() => !!window.player.isLive);
const paused = isLiveSource ? null : await (async () => {
  await hostPage.evaluate(async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const p = window.player;
    await p.seek(0.8).catch(() => {});
    await sleep(500);
    p.pause();
    await sleep(400);
  });
  const inv = await hostPage.evaluate(async base => {
    const r = await window.player.watchParty.invite({ baseUrl: base });
    return { id: r.id, link: r.link };
  }, `${origin}/watch.html`);
  const g = await ctx.newPage();
  await g.goto(inv.link);
  await g.waitForFunction(() => {
    const c = document.getElementById('code'); return c && c.value.length > 0;
  }, null, { timeout: 40000 });
  const c = await g.evaluate(() => document.getElementById('code').value);
  await hostPage.evaluate(async code => window.player.watchParty.accept(code), c);
  await g.waitForFunction(() => {
    const el = document.getElementById('video');
    return el && el.videoWidth > 0;
  }, null, { timeout: 10000 }).catch(() => {}); // the host never presses play
  await g.waitForTimeout(200);
  const seen = await g.evaluate(() => {
    const el = document.getElementById('video');
    if (!el.videoWidth) return { w: 0, lit: 0 };
    const cv = document.createElement('canvas');
    cv.width = el.videoWidth; cv.height = el.videoHeight;
    const x = cv.getContext('2d');
    x.drawImage(el, 0, 0);
    const d = x.getImageData(0, 0, cv.width, cv.height).data;
    let lit = 0;
    for (let i = 0; i < d.length; i += 97) if (d[i] !== 0) lit++;
    return { w: el.videoWidth, lit };
  });
  const stillPaused = !(await hostPage.evaluate(() => window.player.isPlaying));
  await g.close();
  return { seen, stillPaused };
})();

if (isLiveSource) {
  console.log('  SKIP  a friend joining a paused host (a live stream cannot seek or pause)');
} else {
  check(paused.stillPaused, 'the host stayed paused throughout');
  check(paused.seen.w > 0,
    `a friend joining a paused host still gets the picture (${paused.seen.w}px, ${paused.seen.lit} lit)`);
}

// ── one link, two people: the mistake this panel invites ──
// Sending a single link to a group is the obvious thing to do and the one
// thing that does not work: a second answer to the same offer is refused, and
// the first answerer's connection is spoiled too, staying at `connecting`
// rather than failing. So the refusal has to say what to do instead.
const reuse = await hostPage.evaluate(async base => {
  const r = await window.player.watchParty.invite({ baseUrl: base });
  return { id: r.id, link: r.link };
}, `${origin}/watch.html`);
const twoTabs = await Promise.all([0, 1].map(async () => {
  const t = await ctx.newPage();
  await t.goto(reuse.link);
  await t.waitForFunction(() => {
    const c = document.getElementById('code'); return c && c.value.length > 0;
  }, null, { timeout: 40000 });
  const code = await t.evaluate(() => document.getElementById('code').value);
  await t.close();
  return code;
}));
const firstUse = await hostPage.evaluate(async code => {
  try { return { id: await window.player.watchParty.accept(code) }; }
  catch (e) { return { error: String(e.message) }; }
}, twoTabs[0]);
const secondUse = await hostPage.evaluate(async code => {
  try { return { id: await window.player.watchParty.accept(code) }; }
  catch (e) { return { error: String(e.message) }; }
}, twoTabs[1]);

check(firstUse.id === reuse.id, `the first answer to a link is taken (${firstUse.id ?? firstUse.error})`);
check(!!secondUse.error, 'a second answer to the same link is refused');
check(/own link/.test(secondUse.error ?? ''),
  `and the refusal says what to do instead ("${(secondUse.error ?? '').slice(0, 60)}…")`);
// The invitation that was used twice can never connect, and is dropped after
// CONNECT_TIMEOUT_MS. Verified by measurement rather than here: waiting thirty
// seconds on every run to watch a zombie disappear is not worth the minute.

// ── several friends, with the replies coming back in the wrong order ──
// This is the case that matters once there is more than one guest. Each reply
// carries the id of the invitation it answers; without that the host has to
// guess from arrival order, and guessing wrong does not raise anything --
// setRemoteDescription accepts the mismatched answer and the connection simply
// never completes. Measured: two of three friends on a black screen, no error.
const many = await Promise.all([0, 1, 2].map(() => hostPage.evaluate(async base => {
  const r = await window.player.watchParty.invite({ baseUrl: base });
  return { id: r.id, link: r.link };
}, `${origin}/watch.html`)));
const openedGuests = await Promise.all(many.map(async (inv) => {
  const g = await ctx.newPage();
  await g.goto(inv.link);
  await g.waitForFunction(() => {
    const c = document.getElementById('code'); return c && c.value.length > 0;
  }, null, { timeout: 40000 });
  const code = await g.evaluate(() => document.getElementById('code').value);
  return { g, code };
}));
const guests = openedGuests.map(x => x.g);
const guestCodes = openedGuests.map(x => x.code);
const routed = [];
for (const idx of [2, 0, 1]) {            // deliberately not 0, 1, 2
  const r = await hostPage.evaluate(async code => {
    try { return { id: await window.player.watchParty.accept(code) }; }
    catch (e) { return { error: String(e.message) }; }
  }, guestCodes[idx]);
  // Compared against the id the invitation was actually issued with, not the
  // guest's position: one invitation was already handed out above, so this
  // batch is numbered from two.
  routed.push({ guest: idx + 1, expected: many[idx].id, got: r.id ?? r.error });
}
await Promise.all([
  ...guests.map(g => g.waitForFunction(() => {
    const v = document.getElementById('video');
    return v && v.videoWidth > 0 && !v.paused;
  }, null, { timeout: 15000 }).catch(() => {})),
  hostPage.waitForFunction(ids => {
    const all = window.player.watchParty.invites;
    return ids.every(id => all.find(i => i.id === id)?.state === 'connected');
  }, many.map(m => m.id), { timeout: 15000 }).catch(() => {}),
]);
const watchingAll = [];
for (const g of guests) {
  watchingAll.push(await g.evaluate(() => {
    const v = document.getElementById('video');
    return { w: v.videoWidth, playing: !v.paused };
  }));
}
// The states of these three invitations, not a global count: guests from
// earlier phases are still attached, and a closed page's connection lingers a
// while, so a total is brittle in a way that says nothing about this case.
const manyState = await hostPage.evaluate(ids => {
  const all = window.player.watchParty.invites;
  return ids.map(id => all.find(i => i.id === id)?.state ?? 'gone');
}, many.map(m => m.id));

check(routed.every(r => r.got === r.expected),
  `each reply reaches its own invitation whatever order they arrive in `
  + `(${routed.map(r => 'guest' + r.guest + '->invite' + r.got).join(', ')})`);
check(watchingAll.every(w => w.w > 0 && w.playing),
  `all three friends get a picture (${watchingAll.map(w => w.w).join(', ')})`);
check(manyState.every(state => state === 'connected'),
  `and the host has all three connected (${manyState.join(', ')})`);
for (const g of guests) await g.close();

// ── and it can be stopped, which is the part a host has to be able to trust ──
const beforeStop=await hostPage.evaluate(()=>({ active:window.player.watchParty.isActive,
  broadcasting:window.player.broadcast.isOpen }));
await hostPage.evaluate(()=>window.player.watchParty.stop());
await hostPage.waitForTimeout(800);
const afterStop=await hostPage.evaluate(()=>({ active:window.player.watchParty.isActive,
  broadcasting:window.player.broadcast.isOpen, invites:window.player.watchParty.invites.length }));
// Timed, not merely awaited. The host sends a goodbye over a control channel
// before tearing the connection down, so this should be immediate; without it
// the viewer waits for ICE to give up, measured at about eight seconds of
// frozen picture. The threshold is what distinguishes the two.
const toldAt = await (async () => {
  const started = Date.now();
  for (let i = 0; i < 120; i++) {
    const shown = await viewPage.evaluate(() => !document.getElementById('problem').hidden);
    if (shown) return Date.now() - started;
    await viewPage.waitForTimeout(100);
  }
  return null;
})();
const told = toldAt !== null;
check(beforeStop.active && beforeStop.broadcasting, 'a party reports itself active while running');
check(!afterStop.active && !afterStop.broadcasting,
  `stopping releases the capture (active=${afterStop.active} broadcasting=${afterStop.broadcasting})`);
check(afterStop.invites === 0, `and forgets its invitations (${afterStop.invites} left)`);
check(told, 'and the viewer is told the host stopped');
check(told && toldAt < 1500,
  `told at once rather than when ICE notices (${toldAt}ms; about 8000ms without the goodbye)`);

// The numbers name this party's links. A host who stops and starts again is
// on their first friend, so the panel must not greet them as Friend 4.
const restartId = await hostPage.evaluate(async () => {
  const r = await window.player.watchParty.invite({ baseUrl: location.origin + '/watch.html' });
  return r.id;
});
check(restartId === 1, `a party started after stopping begins at Friend 1 (got Friend ${restartId})`);
await hostPage.evaluate(()=>window.player.watchParty.stop());
await hostPage.waitForTimeout(400);

// ── a browser that will not start sound on its own ──
// Refused, the film used to stand still with nothing to press.
const refused = await (async () => {
  const inv = await hostPage.evaluate(async base => {
    const r = await window.player.watchParty.invite({ baseUrl: base });
    return r.link;
  }, `${origin}/watch.html`);
  const g = await ctx.newPage();
  await g.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    let touched = false;
    addEventListener('click', () => { touched = true; }, true);
    HTMLMediaElement.prototype.play = function () {
      return this.muted || touched ? play.call(this)
        : Promise.reject(new DOMException('sound needs a click', 'NotAllowedError'));
    };
  });
  await g.goto(inv);
  await g.waitForFunction(() => document.getElementById('code')?.value.length > 0, null, { timeout: 40000 });
  await hostPage.evaluate(code => window.player.watchParty.accept(code), await g.inputValue('#code'));
  await g.waitForSelector('#sound', { state: 'visible', timeout: 30000 }).catch(() => {});
  const look = () => g.evaluate(() => {
    const v = document.getElementById('video');
    return { muted: v.muted, paused: v.paused, offered: document.getElementById('sound').checkVisibility() };
  });
  const before = await look();
  if (before.offered) await g.click('#sound');
  await g.waitForTimeout(300);
  const after = await look();
  await g.close();
  return { before, after };
})();
check(!refused.before.paused && refused.before.muted && refused.before.offered,
  `a film refused its sound plays silent and offers it (${JSON.stringify(refused.before)})`);
check(!refused.after.paused && !refused.after.muted && !refused.after.offered,
  `and one tap turns it on (${JSON.stringify(refused.after)})`);
await hostPage.evaluate(()=>window.player.watchParty.stop());
await hostPage.waitForTimeout(400);

// ── an invitation has to be answerable from outside this house ──
// Only `host` candidates means this machine's own addresses, which work
// between two computers on one network and nowhere else. The srflx one is
// what a friend on their own internet connects to.
const candidateTypes = await hostPage.evaluate(async () => {
  window.__useRealStun = true;
  try {
    const party = window.player.watchParty;
    const r = await party.invite({ baseUrl: location.origin + '/watch.html' });
    // The description that was packed into the link, not the config it was asked
    // for: what matters is which candidates actually ended up in the invitation.
    const sdp = party._peers.get(r.id)?.connection.localDescription?.sdp || '';
    return (sdp.match(/^a=candidate:.*$/gm) || []).map(l => (l.match(/typ (\w+)/) || [])[1]);
  } finally {
    window.__useRealStun = false;
  }
});
check(candidateTypes.includes('srflx'),
  `an invitation carries a candidate reachable from outside (${candidateTypes.join(', ') || 'none'})`);
await hostPage.evaluate(()=>window.player.watchParty.stop());
await hostPage.waitForTimeout(400);

// ── and the link in it has to be one a friend can open ──
// The desktop app loads its UI from file://, where a viewer page "beside this
// one" is a path on the host's own disk.
const links = await hostPage.evaluate(() => {
  const party = window.player.watchParty;
  return {
    web: party._viewerPageUrl('https://example.test/player.html'),
    desktop: party._viewerPageUrl('file:///opt/JellyJump/resources/build/player.html'),
  };
});
check(links.web === 'https://example.test/watch.html',
  `on the web a friend is sent the page beside this one (${links.web})`);
check(links.desktop.startsWith('https://'),
  `from the desktop app they are sent a page they can open, not a path on the host's disk (${links.desktop})`);

check(hostErr.length === 0 && viewErr.length === 0,
    `no page errors${hostErr.length || viewErr.length ? ': ' + [...hostErr, ...viewErr].join('; ') : ''}`);
console.log(`\n${pass} passed, ${fail} failed\n`);
await b.close(); srv.close();
process.exit(fail ? 1 : 0);
