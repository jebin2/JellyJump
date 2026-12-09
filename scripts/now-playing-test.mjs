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
import { SilentAudioAnchor, isIOSDevice, createSilentWavUrl } from '../assets/js/core/playback/SilentAudioAnchor.js';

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
    check(c === JSON.stringify([['play'], ['pause'], ['requestSeek', 60], ['requestSeek', 35], ['requestSeek', 30], ['requestSeek', 31], ['requestSeek', 100]]),
        'play, pause, ±skips, seekto (coalesced), clamped to the end');
    check(session.positions.some(p => p?.position === 30) && session.positions.some(p => p?.position === 31),
        'seekto immediately reports the target position so iOS does not snap back');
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
    try { bare.setMetadata({ title: 'x' }); bare.setNavigation(true, true); bare.prime(); bare.stopAnchor(); bare.clear(); bare.destroy(); } catch { threw = true; }
    check(!threw, 'without Media Session every call is a no-op');
}

console.log('\niOS silent audio anchor');
{
    check(isIOSDevice({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' }), 'detects iPhone');
    check(isIOSDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', platform: 'MacIntel', maxTouchPoints: 5 }), 'detects iPad desktop mode');
    check(!isIOSDevice({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', platform: 'Linux', maxTouchPoints: 0 }), 'does not activate on desktop');

    const wavUrl = createSilentWavUrl(1);
    check(typeof wavUrl === 'string' && wavUrl.startsWith('blob:'), 'mints a silent WAV blob URL');
    if (wavUrl) URL.revokeObjectURL(wavUrl);

    const listeners = {};
    const audio = {
        src: '', loop: false, preload: '', paused: true, attrs: {},
        playCalls: 0, pauseCalls: 0,
        setAttribute(k, v) { this.attrs[k] = v; },
        addEventListener(e, fn) { (listeners[e] ??= []).push(fn); },
        removeEventListener(e, fn) { listeners[e] = (listeners[e] ?? []).filter(f => f !== fn); },
        emit(e) { for (const fn of listeners[e] ?? []) fn(); },
        play() { this.playCalls++; this.paused = false; return Promise.resolve(); },
        pause() { this.pauseCalls++; this.paused = true; this.emit('pause'); },
    };
    let revokedUrl = null;
    const session = fakeSession();
    const player = fakePlayer();
    player.duration = 90;
    player.currentTime = 12;
    const anchor = new SilentAudioAnchor({
        onActive: () => np._reapplySession(),
        onExternalPause: () => { if (player.isPlaying) player.pause(); },
        createAudio: () => audio,
        createUrl: () => 'blob:silent-test',
        revokeUrl: (u) => { revokedUrl = u; },
    });
    const np = new NowPlaying(player, { mediaSession: session, MediaMetadata: FakeMetadata, anchor });

    np.setMetadata({ title: 'Track 1', artist: 'JellyJump' });
    np.setNavigation(true, true);
    np.prime();
    check(audio.playCalls === 1 && audio.loop === true && audio.attrs.playsinline === '', 'prime starts looping inline silent audio');

    player.isPlaying = true;
    player.trigger('play');
    await Promise.resolve(); // flush audio.play().then()
    check(session.metadata?.title === 'Track 1' && typeof session.handlers.nexttrack === 'function', 're-applies metadata and track handlers when anchor activates');
    check(session.positions.at(-1)?.duration === 90 && session.positions.at(-1)?.position === 12, 're-applies real duration and position (not the 30s silent loop)');

    // External OS pause (phone call / another app) pauses the player cleanly.
    audio.paused = true;
    audio.emit('pause');
    check(player.calls.at(-1)?.[0] === 'pause', 'OS pause on anchor pauses the player');

    // Stopping anchor explicitly does NOT trigger external pause callback.
    const callsBeforeStop = player.calls.length;
    np.prime();
    np.stopAnchor();
    check(audio.pauseCalls === 1 && player.calls.length === callsBeforeStop, 'stopAnchor pauses silent audio without recursing into player.pause()');

    // claimAnchor re-promotes an already-playing anchor without triggering external pause,
    // even when HTMLMediaElement dispatches its 'pause' event asynchronously (as Safari does).
    const callsBeforeClaim = player.calls.length;
    const playsBeforeClaim = audio.playCalls;
    audio.pause = function () { this.pauseCalls++; this.paused = true; queueMicrotask(() => this.emit('pause')); };
    np.prime();
    np.claimAnchor();
    await Promise.resolve();
    check(audio.playCalls > playsBeforeClaim && player.calls.length === callsBeforeClaim, 'claimAnchor ignores its own async pause event (no self-pause)');

    // An async pause event from stopAnchor() is also ignored.
    np.stopAnchor();
    await Promise.resolve();
    check(player.calls.length === callsBeforeClaim, 'stopAnchor ignores its own async pause event');

    // A stale play() AbortError from an interrupted start() must NOT clear isActive
    // when a newer start()/claim() has already taken over.
    let rejectFirstPlay;
    let firstPlay = true;
    const origPlay = audio.play;
    audio.play = function () {
        this.playCalls++;
        this.paused = false;
        if (firstPlay) {
            firstPlay = false;
            return new Promise((_, reject) => { rejectFirstPlay = reject; });
        }
        return Promise.resolve();
    };
    np.prime();
    np.claimAnchor();
    rejectFirstPlay(Object.assign(new Error('interrupted'), { name: 'AbortError' }));
    await Promise.resolve();
    await Promise.resolve();
    check(anchor.isActive === true, 'stale play() AbortError does not clear isActive after newer claim');
    audio.play = origPlay;

    // 'playing' DOM event + play().then() fire onActive only once per activation.
    let activeCount = 0;
    const dedupeAnchor = new SilentAudioAnchor({
        onActive: () => { activeCount++; },
        createAudio: () => ({
            paused: true,
            _listeners: {},
            setAttribute() {},
            addEventListener(e, fn) { (this._listeners[e] ??= []).push(fn); },
            removeEventListener() {},
            play() {
                this.paused = false;
                for (const fn of this._listeners.playing ?? []) fn();
                return Promise.resolve();
            },
            pause() { this.paused = true; },
        }),
        createUrl: () => 'blob:dedupe',
        revokeUrl: () => {},
    });
    dedupeAnchor.start();
    await Promise.resolve();
    check(activeCount === 1, 'playing event + play().then() fire onActive only once per start');
    dedupeAnchor.destroy();

    // While hidden (locked screen), claimAnchor still re-promotes the silent anchor
    // so AudioContext cannot shadow it and gray out the lock-screen seek bar.
    const origDocument = globalThis.document;
    globalThis.document = /** @type {any} */ ({ hidden: true });
    try {
        const playsWhileHidden = audio.playCalls;
        np.prime();
        np.claimAnchor();
        await Promise.resolve();
        check(audio.playCalls > playsWhileHidden && audio.paused === false, 'claimAnchor re-promotes anchor even while screen is locked');
    } finally {
        globalThis.document = origDocument;
    }

    // Deferred claimAnchor coalesces rapid calls and cancels cleanly on stopAnchor().
    const playsBeforeDelay = audio.playCalls;
    player.isPlaying = true;
    np.claimAnchor({ delayMs: 25 });
    np.claimAnchor({ delayMs: 25 });
    await new Promise((r) => setTimeout(r, 50));
    check(audio.playCalls === playsBeforeDelay + 1, 'deferred claimAnchor coalesces overlapping claims into one');

    const playsBeforeCancel = audio.playCalls;
    np.claimAnchor({ delayMs: 25 });
    np.stopAnchor();
    await new Promise((r) => setTimeout(r, 50));
    check(audio.playCalls === playsBeforeCancel, 'stopAnchor cancels a pending deferred claim');

    // Lock-screen seekto also restores autoplay mute.
    const restoredLabels = [];
    player.restoreAutoplayAudio = (label) => restoredLabels.push(label);
    session.handlers.seekto({ seekTime: 42 });
    check(restoredLabels.length === 1 && restoredLabels[0] === 'Lock screen seek', 'seekto restores autoplay mute');

    // Loading transition (duration=0 while isLoading=true) does not wipe position state.
    const positionsBeforeLoad = session.positions.length;
    player.isLoading = true;
    player.duration = 0;
    np.sync();
    check(session.positions.length === positionsBeforeLoad, 'does not clear position state mid-load when resetUI zeroes duration');
    player.isLoading = false;

    // YouTube / stream mode stops the anchor so we don't fight their own media element.
    np.prime();
    player.backend = {};
    np.sync();
    check(audio.paused === true, 'stops anchor when another backend (YouTube) is active');

    np.destroy();
    check(revokedUrl === 'blob:silent-test' && audio.src === '', 'destroy releases the silent audio element and revokes its blob URL');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
