/**
 * The lock screen's media card (core/playback/NowPlaying.js).
 *
 * MediaBunny plays sound through Web Audio, not a media element, so iOS knew
 * nothing but the site's domain: no title, no artwork, `--:--`. NowPlaying
 * tells the Media Session API instead; this drives it with a fake player and
 * a fake session.
 *
 *   node scripts/now-playing-test.mjs
 */
import { NowPlaying } from '../assets/js/core/playback/NowPlaying.js';

let pass = 0, fail = 0;
const check = (ok, label) => {
    if (ok) { pass++; console.log(`  PASS  ${label}`); }
    else { fail++; console.log(`  FAIL  ${label}`); }
};

function fakeSession() {
    return {
        metadata: undefined,
        playbackState: 'none',
        handlers: {},
        positions: [],
        setActionHandler(action, fn) {
            if (action === 'stop') throw new TypeError('unknown action'); // an older browser
            this.handlers[action] = fn;
        },
        setPositionState(state) {
            if (state && state.position > state.duration) throw new TypeError('out of range');
            this.positions.push(state ?? null);
        },
    };
}
class FakeMetadata { constructor(init) { Object.assign(this, init); } }

function fakePlayer() {
    const listeners = {};
    const calls = [];
    return {
        calls, isPlaying: false, currentTime: 0, duration: 0, playbackRate: 1, isLive: false,
        on(e, fn) { (listeners[e] ??= []).push(fn); },
        trigger(e, d = {}) { for (const fn of listeners[e] ?? []) fn(d); },
        play() { calls.push(['play']); },
        pause() { calls.push(['pause']); },
        seek(t) { calls.push(['seek', t]); },
        requestSeek(t) { calls.push(['requestSeek', t]); },
        onPrevious() { calls.push(['previous']); },
        onNext() { calls.push(['next']); },
    };
}

function setup() {
    const session = fakeSession();
    const player = fakePlayer();
    let clock = 100;
    const np = new NowPlaying(player, { mediaSession: session, MediaMetadata: FakeMetadata, now: () => clock });
    return { session, player, np, tick: (s) => { clock += s; } };
}

console.log('\nthe card shows the item');
{
    const { session, np } = setup();
    const revoked = [];
    const origRevoke = URL.revokeObjectURL;
    URL.revokeObjectURL = (u) => { revoked.push(u); origRevoke.call(URL, u); };
    try {
        np.setMetadata({ title: 'Holiday.mp4', artist: 'JellyJump', artwork: 'data:image/jpeg;base64,AAAA', fallbackArtwork: 'https://x/icon-512.png' });
        const thumbArt = session.metadata?.artwork?.[0];
        check(session.metadata?.title === 'Holiday.mp4', 'its title, not the domain');
        check(typeof thumbArt?.src === 'string' && thumbArt.src.startsWith('blob:'), 'a data: thumbnail becomes a blob: URL');
        check(thumbArt?.type === 'image/jpeg', 'typed from the data: URL');
        check(!('sizes' in (thumbArt ?? {})), 'video thumbnail does not hardcode 512x512 sizes');
        const firstBlob = thumbArt?.src;
        np.setMetadata({ title: 'song.mp3', fallbackArtwork: 'https://x/icon-512.png' });
        check(revoked.includes(firstBlob), 'previous thumbnail blob URL is revoked on replace');
        check(session.metadata?.artwork?.[0]?.src === 'https://x/icon-512.png', 'the app icon when it has no thumbnail');
        check(session.metadata?.artwork?.[0]?.sizes === '512x512', 'fallback icon keeps 512x512 sizes');
        check(session.metadata?.artwork?.[0]?.type === 'image/png', 'typed from the extension');
    } finally {
        URL.revokeObjectURL = origRevoke;
    }
}

console.log('\nthe bar shows where it is');
{
    const { session, player, np, tick } = setup();
    player.duration = 120; player.currentTime = 5; player.isPlaying = true; player.playbackRate = 1.5;
    player.trigger('play');
    check(session.playbackState === 'playing', 'playing, on play');
    const last = session.positions.at(-1);
    check(last?.duration === 120 && last?.position === 5 && last?.playbackRate === 1.5, 'duration, position and rate reported');

    const before = session.positions.length;
    tick(1); player.currentTime = 6.5; player.trigger('timeupdate');
    check(session.positions.length === before, 'not re-reported while it moves as expected');
    player.currentTime = 60; player.trigger('timeupdate');
    check(session.positions.length === before + 1 && session.positions.at(-1).position === 60, 're-reported after a jump (a seek)');

    player.isPlaying = false; player.trigger('pause');
    check(session.playbackState === 'paused', 'paused, on pause');
    const paused = session.positions.length;
    tick(5); player.trigger('timeupdate');
    check(session.positions.length === paused, 'a paused position is not expected to move');
    player.currentTime = 60.5; player.trigger('timeupdate');
    check(session.positions.length === paused + 1 && session.positions.at(-1).position === 60.5, 'a small seek while paused still updates the bar');

    const beforeSync = session.positions.length;
    np.sync();
    check(session.positions.length === beforeSync + 1 && session.positions.at(-1).position === 60.5, 'explicit sync() re-reports the current position');

    player.currentTime = 500; player.trigger('durationchange');
    check(session.positions.at(-1).position === 120, 'a position past the end is clamped, not refused');
}

console.log('\na live stream has no bar');
{
    const { session, player } = setup();
    player.isLive = true; player.duration = Infinity; player.isPlaying = true;
    player.trigger('play');
    check(session.positions.at(-1) === null, 'the position is cleared');
    const n = session.positions.length;
    player.trigger('timeupdate'); player.trigger('timeupdate');
    check(session.positions.length === n, 'and not re-cleared on every tick');
}

console.log('\nthe buttons drive the player');
{
    const { session, player } = setup();
    player.duration = 100; player.currentTime = 50;
    session.handlers.play(); session.handlers.pause();
    session.handlers.seekforward({}); session.handlers.seekbackward({ seekOffset: 15 });
    session.handlers.seekto({ seekTime: 30 }); session.handlers.seekto({ seekTime: 31, fastSeek: true });
    player.currentTime = 95; session.handlers.seekforward({});
    const c = JSON.stringify(player.calls);
    check(c === JSON.stringify([['play'], ['pause'], ['requestSeek', 60], ['requestSeek', 35], ['seek', 30], ['requestSeek', 31], ['requestSeek', 100]]),
        'play, pause, ±skips, seekto (a drag coalesced), clamped to the end');
    check(!('stop' in session.handlers), 'an action the browser refuses does not stop the others');
}

console.log('\nprevious and next only when there is one');
{
    const { session, player, np } = setup();
    check(!session.handlers.nexttrack && typeof session.handlers.seekforward === 'function', 'single item: ±skips active, no track handlers');
    np.setNavigation(false, true);
    check(session.handlers.previoustrack === null && typeof session.handlers.nexttrack === 'function', 'next only, on the first item');
    check(session.handlers.seekbackward === null && session.handlers.seekforward === null, '±skips cleared when track navigation exists (avoids iOS conflict)');
    session.handlers.nexttrack();
    check(player.calls.at(-1)[0] === 'next', 'next goes to the playlist');
    np.setNavigation(false, false);
    check(session.handlers.previoustrack === null && session.handlers.nexttrack === null, 'track handlers cleared for single item');
    check(typeof session.handlers.seekbackward === 'function' && typeof session.handlers.seekforward === 'function', '±skips restored when no prev/next item');
}

console.log('\nreset and no API');
{
    const { session, np } = setup();
    np.setMetadata({ title: 'x' });
    np.clear();
    check(session.metadata === null && session.playbackState === 'none', 'clear takes the card away');
    np.destroy();
    check(session.handlers.play === null && session.handlers.seekto === null, 'destroy unregisters the handlers');

    const bare = new NowPlaying(fakePlayer(), { mediaSession: null });
    let threw = false;
    try { bare.setMetadata({ title: 'x' }); bare.setNavigation(true, true); bare.clear(); bare.destroy(); } catch { threw = true; }
    check(!threw, 'without Media Session every call is a no-op');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
