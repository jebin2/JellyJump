/**
 * Background / lock-screen auto-advance tests.
 *
 * When a phone is locked or a tab is hidden, requestAnimationFrame stops, so
 * end-of-item detection cannot rely on the render loop alone; suspending the
 * AudioContext between tracks can also drop iOS's background audio session,
 * and awaiting video decoding while hidden stalls audio. These tests verify
 * each piece directly against PlaybackState, PlaybackTransport, AudioEngine,
 * and PlaybackSession without needing a real screen lock.
 *
 *   node scripts/background-advance-test.mjs
 */
import {
    getPlayerPlaybackTime,
    completePlayerMedia,
    schedulePlayerEndCheck,
    clearPlayerEndCheck,
    handlePlayerVisibilityChange,
    seekPlayerTo,
    requestPlayerSeek,
} from '../assets/js/core/playback/PlaybackState.js';
import { playPlayer, pausePlayer } from '../assets/js/core/playback/PlaybackTransport.js';
import { runPlayerAudioIterator } from '../assets/js/core/audio/AudioEngine.js';
import { AudioSession } from '../assets/js/core/audio/AudioSession.js';
import { AudioBufferQueue } from '../assets/js/core/audio/AudioBufferQueue.js';
import { PlaybackSession } from '../assets/js/core/playback/PlaybackSession.js';

let pass = 0, fail = 0;
const check = (ok, label) => {
    if (ok) { pass++; console.log(`  PASS  ${label}`); }
    else { fail++; console.log(`  FAIL  ${label}`); }
};

function makeAudioContext(now = 0) {
    const sources = [];
    const ctx = {
        state: 'running',
        currentTime: now,
        outputLatency: 0,
        suspendCalls: 0,
        resumeCalls: 0,
        sources,
        async suspend() { this.suspendCalls++; this.state = 'suspended'; },
        async resume() { this.resumeCalls++; this.state = 'running'; },
        createBufferSource() {
            const node = {
                buffer: null,
                playbackRate: { value: 1 },
                onended: null,
                connect() {},
                start() {},
                stop() {},
            };
            sources.push(node);
            return node;
        },
    };
    return ctx;
}

function makePlayer(ctx, overrides = {}) {
    const audio = AudioSession.over(ctx);
    const playback = new PlaybackSession(audio);
    const audioBuffers = new AudioBufferQueue();
    const calls = [];
    const player = {
        calls,
        audio,
        playback,
        audioBuffers,
        queuedAudioNodes: new Set(),
        isPlaying: false,
        isLive: false,
        isStreamMode: false,
        isAudioMode: false,
        isLoading: false,
        currentTime: 0,
        duration: 10,
        playbackRate: 1,
        loopMode: 'off',
        loopStart: null,
        loopEnd: null,
        animationFrameId: null,
        controlBarMode: 'fixed',
        config: { volume: 1, muted: false, controls: { playOverlay: false } },
        ui: {},
        media: { videoTrack: null, audioTrack: null, videoSink: null, audioSink: null, decodesAudio: true },
        frames: {
            isOpen: false,
            async close() { this.isOpen = false; },
            beginFetch() {},
            endFetch() {},
            setPending() {},
            open() { this.isOpen = true; return null; },
        },
        stream: {
            onPlay() {},
            onPause() {},
            async playStream() { return false; },
            pauseStream() { return false; },
        },
        announce: {
            progress() {},
            playState() {},
            volume() {},
            ended() { calls.push('ended-event'); },
        },
        setLoading(v) { this.isLoading = v; },
        pause(showOverlay = true, options = {}) {
            calls.push(['pause', showOverlay, !!options.keepAudioAlive]);
            return pausePlayer(this, showOverlay, options);
        },
        play() {
            calls.push(['play']);
            return playPlayer(this);
        },
        seek(t) {
            calls.push(['seek', t]);
            return seekPlayerTo(this, t);
        },
        onEnded: null,
        ...overrides,
    };
    return player;
}

// Stub rAF so startPlayerRenderLoop never ticks (simulates locked screen / hidden tab).
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};

console.log('\npaused clock holds startPosition even when AudioContext stays running');
{
    const ctx = makeAudioContext(10);
    let timeAtPlayState = null;
    const player = makePlayer(ctx, { isPlaying: true, currentTime: 5, duration: 20 });
    player.announce.playState = () => { timeAtPlayState = player.currentTime; };
    player.playback.anchor.set(10, 5);
    ctx.currentTime = 12;
    check(Math.abs(getPlayerPlaybackTime(player) - 7) < 1e-6, 'advances while playing');
    player.pause(false, { keepAudioAlive: true });
    check(Math.abs(timeAtPlayState - 7) < 1e-6 && Math.abs(player.currentTime - 7) < 1e-6, 'pause refreshes stale currentTime from audio clock before announcing playState');
    check(ctx.state === 'running' && ctx.suspendCalls === 0, 'keepAudioAlive leaves AudioContext running');
    ctx.currentTime = 50;
    check(Math.abs(getPlayerPlaybackTime(player) - 7) < 1e-6, 'paused position stays frozen even as audio clock advances');
}

console.log('\ncompletePlayerMedia keeps AudioContext alive when advancing, suspends at playlist end');
{
    const ctx1 = makeAudioContext(20);
    let stopped1 = 0;
    const p1 = makePlayer(ctx1, { isPlaying: true, duration: 10, currentTime: 10, nowPlaying: { stopAnchor() { stopped1++; } } });
    p1.onEnded = () => {
        // Simulates Playlist.playNext() -> selectItem() starting the next load.
        p1.setLoading(true);
        return true;
    };
    completePlayerMedia(p1);
    check(ctx1.state === 'running' && ctx1.suspendCalls === 0 && stopped1 === 0, 'keeps AudioContext and silent anchor running while next item loads');

    const ctx2 = makeAudioContext(20);
    let stopped2 = 0;
    const p2 = makePlayer(ctx2, { isPlaying: true, duration: 10, currentTime: 10, nowPlaying: { stopAnchor() { stopped2++; } } });
    p2.playback.anchor.set(10, 0);
    p2.onEnded = () => false; // last item in playlist
    completePlayerMedia(p2);
    check(ctx2.state === 'suspended' && ctx2.suspendCalls === 1 && stopped2 === 1, 'suspends AudioContext and stops silent anchor when nothing comes next');
    check(p2.playback.anchor.isAnchored, 'preserves anchor after ending (smoke-test invariant)');
}

console.log('\nloop-one background seek keeps AudioContext running');
{
    const ctx = makeAudioContext(5);
    const player = makePlayer(ctx, { isPlaying: true, duration: 10, currentTime: 10, loopMode: 'one' });
    player.playback.anchor.set(5, 10);
    // Avoid real play() after seek; inspect the pause step inside seekPlayerTo.
    let playedAfterSeek = false;
    let timeAtPause = null;
    const origPause = player.pause.bind(player);
    player.pause = (showOverlay, opts) => { timeAtPause = player.currentTime; return origPause(showOverlay, opts); };
    player.play = async () => { playedAfterSeek = true; player.isPlaying = true; };
    await seekPlayerTo(player, 0);
    check(ctx.state === 'running' && ctx.suspendCalls === 0, 'loop-one seek to 0 does not suspend AudioContext');
    check(timeAtPause === 0, 'seekPlayerTo updates currentTime before pausing (no lock-screen snap-back)');
    check(playedAfterSeek && player.currentTime === 0, 'resumes from 0');
}

console.log('\nplayPlayer resumes interrupted iOS AudioContext synchronously');
{
    const ctx = makeAudioContext(0);
    ctx.state = 'interrupted';
    const player = makePlayer(ctx, { duration: 10 });
    player.media.audioTrack = {};
    player.play(); // do NOT await: resume() must be called synchronously before any await
    check(ctx.resumeCalls === 1 && ctx.state === 'running', 'resumes interrupted AudioContext synchronously without yielding first');
    clearPlayerEndCheck(player);
    player.isPlaying = false;
}

console.log('\nAudioSession distinguishes OS external suspend from our own suspend()');
{
    let stateListener = null;
    const fakeCtx = {
        sampleRate: 44100,
        state: 'running',
        destination: {},
        createGain() { return { gain: { value: 1 }, connect() {} }; },
        addEventListener(e, fn) { if (e === 'statechange') stateListener = fn; },
        async suspend() { this.state = 'suspended'; stateListener?.(); },
        async resume() { this.state = 'running'; stateListener?.(); },
    };
    const origWindow = globalThis.window;
    globalThis.window = /** @type {any} */ ({ AudioContext: function FakeAudioContext() { return fakeCtx; } });
    try {
        const session = new AudioSession();
        const externalStates = [];
        let externalResumes = 0;
        let runningSignals = 0;
        session.onExternalSuspend = (s) => externalStates.push(s);
        session.onExternalResume = () => externalResumes++;
        session.onRunning = () => runningSignals++;
        session.open(44100, 1);

        // App-initiated suspend/resume must NOT trigger external callbacks.
        await session.suspend();
        check(externalStates.length === 0, 'self-initiated suspend does not fire onExternalSuspend');
        await session.resume();
        check(externalResumes === 0 && runningSignals === 1, 'self-initiated resume fires onRunning but not onExternalResume');

        // OS-initiated suspend / interruption / resume MUST trigger external callbacks.
        fakeCtx.state = 'suspended';
        stateListener?.();
        check(externalStates.length === 1 && externalStates[0] === 'suspended', 'OS suspend fires onExternalSuspend');
        fakeCtx.state = 'interrupted';
        stateListener?.();
        check(externalStates.length === 2 && externalStates[1] === 'interrupted', 'OS interruption fires onExternalSuspend');
        fakeCtx.state = 'running';
        stateListener?.();
        check(externalResumes === 1 && runningSignals === 2, 'OS resume fires both onExternalResume and onRunning');

        // Overlapping app-initiated resume() calls must not misclassify the second as external.
        let resolveFirst, resolveSecond;
        let callNum = 0;
        const origResume = fakeCtx.resume;
        fakeCtx.resume = function () {
            callNum++;
            if (callNum === 1) return new Promise((r) => { resolveFirst = r; });
            return new Promise((r) => { resolveSecond = () => { this.state = 'running'; stateListener?.(); r(); }; });
        };
        fakeCtx.state = 'suspended';
        const r1 = session.resume();
        const r2 = session.resume();
        resolveFirst();
        await r1;
        resolveSecond();
        await r2;
        check(externalResumes === 1, 'overlapping resume() calls do not fire onExternalResume');
        fakeCtx.resume = origResume;
    } finally {
        globalThis.window = origWindow;
    }
}

console.log('\naudio EOF + last source onended advances with zero rAF ticks');
{
    const ctx = makeAudioContext(10);
    const player = makePlayer(ctx, { isPlaying: true, duration: 5, currentTime: 0 });
    let advanced = false;
    player.onEnded = () => { advanced = true; player.setLoading(true); return true; };

    const sink = {
        buffers() {
            let yielded = false;
            return {
                [Symbol.asyncIterator]() { return this; },
                async next() {
                    if (!yielded) {
                        yielded = true;
                        return { value: { buffer: { duration: 1 }, timestamp: 4 }, done: false };
                    }
                    return { value: undefined, done: true };
                },
                async return() { return { value: undefined, done: true }; },
            };
        },
    };
    const iterator = player.audioBuffers.open(sink, 4);
    await runPlayerAudioIterator(player, iterator, 10, 4, null);
    check(!advanced, 'does not advance before the last scheduled audio node ends');
    check(ctx.sources.length === 1, 'scheduled the final audio buffer');

    ctx.currentTime = 11; // playbackTime = 4 + (11 - 10) = 5 === duration
    ctx.sources[0].onended();
    check(advanced, 'advances immediately when the final audio buffer ends');
    check(ctx.state === 'running' && ctx.suspendCalls === 0, 'AudioContext stays running into next item');
}

console.log('\ntimer fallback completes a video-only item with zero rAF ticks');
{
    const ctx = makeAudioContext(0);
    const player = makePlayer(ctx, { isPlaying: true, duration: 1.0, currentTime: 0.9 });
    player.playback.anchor.set(0, 0.9);
    let advanced = false;
    player.onEnded = () => { advanced = true; return false; };

    schedulePlayerEndCheck(player);
    setTimeout(() => { ctx.currentTime = 0.12; }, 40);
    await new Promise((r) => setTimeout(r, 250));
    clearPlayerEndCheck(player);
    check(advanced, 'end-check timer fires completePlayerMedia without rAF');
}

console.log('\nhidden play skips video decode while audio starts, and resumes video on wake');
{
    const ctx = makeAudioContext(0);
    let videoOpens = 0;
    let audioOpened = false;
    const player = makePlayer(ctx, { duration: 30 });
    player.media.videoTrack = {};
    player.media.audioTrack = {};
    player.media.videoSink = {
        canvases() {
            videoOpens++;
            return {
                async next() { return { value: null, done: true }; },
                async return() { return { value: undefined, done: true }; },
            };
        },
    };
    player.media.audioSink = {
        buffers() {
            audioOpened = true;
            return {
                [Symbol.asyncIterator]() { return this; },
                async next() { return { value: undefined, done: true }; },
                async return() { return { value: undefined, done: true }; },
            };
        },
    };
    player.frames.open = (sink, t) => {
        const it = sink.canvases(t);
        player.frames.isOpen = true;
        return it;
    };

    let syncCalls = 0;
    let primeCalls = 0;
    let claimCalls = 0;
    player.nowPlaying = {
        hasAnchor: true,
        sync() { syncCalls++; },
        prime() { primeCalls++; },
        claimAnchor() { claimCalls++; },
        stopAnchor() { stopAnchorCalls++; },
    };
    let stopAnchorCalls = 0;

    const origDocument = globalThis.document;
    globalThis.document = /** @type {any} */ ({ hidden: true });
    try {
        await playPlayer(player);
        check(audioOpened && videoOpens === 0, 'while hidden, audio starts without waiting on video decoder');
        check(primeCalls >= 1 && syncCalls >= 1 && claimCalls === 1, 'playPlayer re-claims anchor after audio starts so AudioContext does not gray out seek');

        // Pausing on a locked screen with the iOS anchor stops the anchor (Paused UI)
        // but keeps AudioContext running so lock-screen Play resumes without timing out.
        player.pause();
        check(stopAnchorCalls === 1 && ctx.state === 'running' && ctx.suspendCalls === 0, 'locked-screen iOS pause stops anchor without suspending AudioContext');
        player.isPlaying = true; // restore playing state for wake check below

        // Screen turns back on: visibilitychange resyncs video and resumes an interrupted AudioContext.
        ctx.state = 'interrupted';
        globalThis.document.hidden = false;
        await handlePlayerVisibilityChange(player);
        check(videoOpens === 1, 'returning to foreground opens the video decoder');
        check(ctx.resumeCalls === 1 && ctx.state === 'running', 'returning to foreground resumes an interrupted AudioContext');
    } finally {
        clearPlayerEndCheck(player);
        player.isPlaying = false;
        globalThis.document = origDocument;
    }
}

console.log('\naudio prefetch decoder failure retries slightly ahead and never crashes play()');
{
    const ctx = makeAudioContext(5);
    const openedAt = [];
    const player = makePlayer(ctx, { duration: 100 });
    player.playback.startPosition = 50;
    player.media.videoTrack = {};
    player.media.audioTrack = {};
    player.frames.isOpen = true;
    player.media.audioSink = {
        buffers(at) {
            openedAt.push(at);
            let called = false;
            return {
                [Symbol.asyncIterator]() { return this; },
                async next() {
                    if (openedAt.length === 1) {
                        throw new Error('InternalAudioDecoderCocoa decoding failed');
                    }
                    if (!called) {
                        called = true;
                        return { value: { buffer: { duration: 0.02 }, timestamp: at }, done: false };
                    }
                    return { value: undefined, done: true };
                },
                async return() { return { value: undefined, done: true }; },
            };
        },
    };
    await playPlayer(player);
    check(openedAt.length === 2 && Math.abs(openedAt[1] - 50.1) < 1e-6, 'retries audio prefetch +0.1s ahead after native decoder error');
    check(player.isPlaying && player.animationFrameId !== null && player.playback.anchor.isAnchored, 'anchors and starts render loop after retry succeeds');
    clearPlayerEndCheck(player);
    player.isPlaying = false;

    // When both attempts fail, playPlayer still starts the render loop without throwing.
    const ctx2 = makeAudioContext(5);
    const p2 = makePlayer(ctx2, { duration: 100 });
    p2.playback.startPosition = 50;
    p2.media.videoTrack = {};
    p2.media.audioTrack = {};
    p2.frames.isOpen = true;
    p2.media.audioSink = {
        buffers() {
            return {
                [Symbol.asyncIterator]() { return this; },
                async next() { throw new Error('InternalAudioDecoderCocoa decoding failed'); },
                async return() { return { value: undefined, done: true }; },
            };
        },
    };
    let threw = false;
    try { await playPlayer(p2); } catch { threw = true; }
    check(!threw && p2.isPlaying && p2.animationFrameId !== null, 'persistent audio decoder error does not crash play() or block video render loop');
    clearPlayerEndCheck(p2);
    p2.isPlaying = false;
}

console.log('\nmid-load play() and rejected seek() stay safe');
{
    const ctx = makeAudioContext(0);
    const player = makePlayer(ctx, { duration: 30 });
    await playPlayer(player);
    check(!player.isPlaying, 'play() without tracks (mid-load after cleanup) does not start playback');

    let unhandled = false;
    const onUnhandled = () => { unhandled = true; };
    process.on('unhandledRejection', onUnhandled);
    try {
        player.seekQueue = { pending: null, active: false };
        player.seek = async () => { throw new Error('InternalAudioDecoderCocoa decoding failed'); };
        requestPlayerSeek(player, 10);
        await new Promise((r) => setTimeout(r, 20));
        check(!unhandled && player.seekQueue.active === false, 'requestPlayerSeek catches seek errors without unhandled rejection');
    } finally {
        process.off('unhandledRejection', onUnhandled);
    }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
