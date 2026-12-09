// @ts-check
import { Settings } from '../../shared/settings/Settings.js';
import { Logger } from '../../shared/utils/Logger.js';
import { startPlayerAudioVisualizer, initPlayerAudio, suspendPlayerAudioContext, stopPlayerQueuedAudio, closePlayerAudioBufferIterator, closePlayerAudioBufferIteratorSoon, runPlayerAudioIterator, syncPlayerVolume } from '../audio/AudioEngine.js';
import { startPlayerRenderLoop } from './RenderLoop.js';
import {
    savePlayerPlaybackState,
    getPlayerPlaybackTime,
    schedulePlayerEndCheck,
    clearPlayerEndCheck,
    markPlayerHiddenWhilePlaying,
} from './PlaybackState.js';
import { startPlayerVideoIterator } from './VideoIterator.js';
import { clearPlayerStall } from './BufferingGuard.js';

/** When each player last paused (performance.now()), to spot a long pause. @type {WeakMap<object, number>} */
const pausedAtWall = new WeakMap();
/** Step forward (seconds) if the first audio packet at a seek point fails native decoding. */
const AUDIO_DECODE_RETRY_OFFSET_S = 0.1;

/**
 * Open the VOD audio iterator and prefetch its first buffer for A/V anchoring.
 * Retries once slightly ahead if the native decoder (e.g. iOS WebKit's
 * InternalAudioDecoderCocoa) rejects the packet at a seek point, and falls
 * back to silent playback rather than crashing play()/seek().
 * @param {any} player
 * @param {number} startTime
 */
async function startVodAudio(player, startTime) {
    await closePlayerAudioBufferIterator(player);
    Logger.log(`[Play] Starting audio iterator at time: ${startTime.toFixed(2)}s`);
    const attempts = [startTime];
    const duration = Number(player.duration) || 0;
    const retryAt = startTime + AUDIO_DECODE_RETRY_OFFSET_S;
    if (!duration || retryAt < duration) attempts.push(retryAt);

    for (let i = 0; i < attempts.length; i++) {
        const at = attempts[i];
        const audioIterator = player.audioBuffers.open(player.media.audioSink, at);
        try {
            const firstResult = await audioIterator.next();
            if (!player.isPlaying || !player.audioBuffers.holds(audioIterator)) return;
            const vodPrefetchedBuffer = firstResult?.value ?? null;
            const vodAnchorWall = player.audio.now + 0.02;
            const vodAnchorContent = vodPrefetchedBuffer?.timestamp ?? at;
            player.playback.anchor.set(vodAnchorWall, vodAnchorContent);
            Logger.log(`[Play] VOD anchor prefetched — wall=${vodAnchorWall.toFixed(3)}, content=${vodAnchorContent.toFixed(3)}, buffer=${vodPrefetchedBuffer ? 'ok' : 'null'}`);
            runPlayerAudioIterator(player, audioIterator, vodAnchorWall, vodAnchorContent, vodPrefetchedBuffer);
            return;
        } catch (err) {
            if (!player.isPlaying || !player.audioBuffers.holds(audioIterator)) return;
            await closePlayerAudioBufferIterator(player).catch(() => { });
            const isLast = i === attempts.length - 1;
            Logger.warn(`[Play] Audio prefetch failed at ${at.toFixed(2)}s${isLast ? ' — continuing without audio' : ' — retrying slightly ahead'}:`, err);
        }
    }
}

export async function playPlayer(player) {
    player.stream.onPlay();

    if (player.isStreamMode && player.streamVideo) {
        const streamHandled = await player.stream.playStream();
        if (streamHandled) return;
    }

    player.announce.volume();

    if (player.isPlaying) return;
    if (!player.media.videoTrack && !player.media.audioTrack) return;
    clearPlayerStall(player);   // the context is resumed below
    // Prime the iOS silent <audio> anchor and resume AudioContext synchronously
    // (before any await) so Safari honors the user-gesture / Media Session activation.
    player.nowPlaying?.prime();

    Logger.log(`[Play] Starting playback - isAudioMode: ${player.isAudioMode}, playbackTimeAtStart: ${player.playback.startPosition}`);

    try {
        if (!player.audio.isOpen) initPlayerAudio(player);

        // Resume both 'suspended' and iOS's 'interrupted' AudioContext states.
        if (player.audio.state && player.audio.state !== 'running') {
            const resumePromise = player.audio.resume();
            const timeoutPromise = new Promise((_, reject) =>
                setTimeout(() => reject(new Error('AudioContext resume timed out')), 3000)
            );
            await Promise.race([resumePromise, timeoutPromise]);
        }
    } catch (e) {
        Logger.warn('[Play] AudioContext blocked/failed:', e);
        Logger.log('[Play] Auto-muting due to audio block...');
        player.stream.wasMutedForAutoplay = true;
        if (!player.config.muted) {
            player.config.muted = true;
            syncPlayerVolume(player);
            if (player.ui.muteBtn) player.announce.volume();
        }
    }

    if (!player.isLive && Number.isFinite(player.playback.startPosition)) {
        player.currentTime = player.playback.startPosition;
    }
    player.isPlaying = true;
    player.announce.playState();

    if (player.isLive) {
        let forceRestart = false;
        Logger.log(`[Play:Live] isLive=${player.isLive}, videoTrack=${!!player.media.videoTrack}, audioContext=${player.audio.isOpen}, audioCtxTime=${player.audio.isOpen ? player.audio.now.toFixed(3) : undefined}`);
        
        const lastPosition = getPlayerPlaybackTime(player);
        const isLastPosUnix = lastPosition > 1000000000;
        const isStartTsUnix = (player.stream?.liveStartTimestamp || 0) > 1000000000;

        if (lastPosition > 0 && isLastPosUnix === isStartTsUnix && Math.abs(lastPosition - (player.stream?.liveStartTimestamp || 0)) > 1.0) {
            player.stream.liveStartTimestamp = lastPosition;
            Logger.log(`[Play:Live] Resuming from last position: ${player.stream?.liveStartTimestamp.toFixed(3)}`);
        }

        if (player.isLive && player.stream?.liveStartTimestamp) {
            const currentLiveEdge = await player.media.videoTrack.getDurationFromMetadata({ skipLiveWait: true });
            const drift = (currentLiveEdge ?? 0) - player.stream?.liveStartTimestamp;
            // If drift is too large (lagging or leading), reset to edge
            if (Math.abs(drift) > 60) {
                Logger.log(`[Play:Live] Resume position drift is too high (${drift.toFixed(1)}s) — resetting to edge`);
                player.stream.liveStartTimestamp = null;
                forceRestart = true;
            }
        }

        if (!player.stream?.liveStartTimestamp || forceRestart) {
            if (player.media.videoTrack) {
                try {
                    const currentLiveEdge = await player.media.videoTrack.getDurationFromMetadata({ skipLiveWait: true });
                    const refreshInterval = await player.media.videoTrack.getLiveRefreshInterval();
                    const backoff = (refreshInterval || 6) * 3;
                    player.stream.liveStartTimestamp = Math.max(0, (currentLiveEdge ?? 0) - backoff);
                    Logger.log(`[Play:Live] Calculated new live start: ${player.stream?.liveStartTimestamp.toFixed(3)}`);
                } catch (e) {
                    player.stream.liveStartTimestamp = Date.now() / 1000 - 15;
                }
            } else {
                player.stream.liveStartTimestamp = Date.now() / 1000 - 15;
            }
        } else {
            Logger.log(`[Play:Live] Using existing live start timestamp: ${player.stream?.liveStartTimestamp.toFixed(3)}`);
        }
        
        await player.stream?.startLiveVideoLoop(forceRestart);
        player.announce.streamState();
        return; // IMPORTANT: Prevent VOD logic below from clobbering the live loop
    }

    // After a long pause the browser may reclaim the video decoder, wedging the
    // old iterator: its pending next() never resolves, so video freezes while
    // audio (restarted on every play) keeps going. Drop the stale iterator
    // WITHOUT awaiting return() — a wedged async generator queues return()
    // behind the stuck next(), which would hang this whole play() call — and
    // let the restart below spin up a fresh decoder at the same position.
    const pausedAt = pausedAtWall.get(player);
    const pausedForSec = pausedAt ? (performance.now() - pausedAt) / 1000 : 0;
    if (pausedForSec > 10 && player.frames.isOpen && !player.isLive) {
        Logger.log(`[Play] Resuming after ${pausedForSec.toFixed(0)}s pause — restarting video iterator (decoder may be reclaimed)`);
        player.frames.abandon();
    }
    pausedAtWall.delete(player);

    // Anchored before anything asks the clock, not after.
    //
    // When no audio anchor exists, position is measured as the time elapsed
    // since fallbackStartTime plus startPosition. Left over from an
    // earlier play, that origin reports a position with no relation to where
    // playback actually is -- and this used to be set below, after both the
    // check and the rebuild had already read it.
    //
    // What that cost: on loop-one, completeMedia seeks to 0 and calls play(),
    // the stale clock reported about 2s on a 2s file, so the reset branch fired
    // although playback was already at the start, and _startVideoIterator
    // opened an iterator past the end of the file. It yielded a frame or two,
    // the pump saw `done` and dropped it, and nothing reopened it -- the render
    // loop only pumps while the queue is open. The clock went on looping and
    // isPlaying stayed true, so the player looked healthy while drawing fell
    // from about 15fps to about 1fps. Pressing play after a video had ended
    // froze the picture the same way, for the same reason.
    player.playback.fallbackStartTime = performance.now();

    // Clear any anchor left over from before this pause so getPlayerPlaybackTime
    // below reads startPosition cleanly (even when AudioContext stayed running
    // across a seek or track switch) before play() anchors the new audio run.
    player.playback.anchor.clear();
    const isHiddenWithAudio = typeof document !== 'undefined' && document.hidden && !!player.media.audioSink;
    const currentPosition = getPlayerPlaybackTime(player);
    if (player.duration > 1.0 && currentPosition >= player.duration - 0.5) {
        Logger.log(`[Play] Resetting to start (position=${currentPosition.toFixed(2)}, duration=${player.duration.toFixed(2)})`);
        player.playback.startPosition = 0;
        // Both clocks move with the position, or the next reader disagrees.
        //
        // The anchor is the one that matters here and was the harder half to
        // see. getPlayerPlaybackTime prefers it whenever the AudioContext is
        // running, and play() resumes the context a few lines above -- so an
        // anchor left over from the finished playthrough (content near the
        // duration) reported a position past the end, the iterator was opened
        // there, and it was exhausted on arrival. seekPlayerTo already clears
        // it when repositioning; this branch is a reposition that did not.
        player.playback.fallbackStartTime = performance.now();
        player.playback.anchor.clear();
        if (isHiddenWithAudio) markPlayerHiddenWhilePlaying(player);
        else await startPlayerVideoIterator(player);
    } else if (!player.frames.isOpen) {
        if (isHiddenWithAudio) markPlayerHiddenWhilePlaying(player);
        else await startPlayerVideoIterator(player);
    }

    if (player.media.audioSink) {
        if (!player.isLive) {
            await startVodAudio(player, player.playback.startPosition);
        }

        await startPlayerAudioVisualizer(player);
    }

    startPlayerRenderLoop(player);
    schedulePlayerEndCheck(player);
    // Sync NowPlaying once audio is actually anchored and playing, then re-claim
    // the iOS silent <audio> anchor slightly after Web Audio's +20 ms first
    // buffer begins outputting so AudioContext cannot win the race and gray out
    // the lock-screen seek bar.
    player.currentTime = getPlayerPlaybackTime(player);
    player.nowPlaying?.sync();
    player.nowPlaying?.claimAnchor?.({ delayMs: 80 });

    if (player.controlBarMode === 'overlay') {
        setTimeout(() => {
            if (player.isPlaying && player.controlBarMode === 'overlay') {
                player.controlBar?.startAutoHideTimer();
            }
        }, 500);
    }

    if (player.ui.playOverlay) {
        player.ui.playOverlay.style.display = 'none';
    }
}

export function pausePlayer(player, showOverlay = true, { keepAudioAlive = false, keepCurrentTime = false } = {}) {
    Logger.log('Player.pause() called');

    clearPlayerEndCheck(player);
    player.stream.onPause();

    const streamHandled = player.stream.pauseStream(showOverlay);
    if (streamHandled) return;

    const calculatedTime = getPlayerPlaybackTime(player);

    if (calculatedTime < 0.1 && player.currentTime > 1.0) {
        Logger.warn(`[Pause] Correction: the playback clock returned ${calculatedTime} but currentTime is ${player.currentTime}. Keeping ${player.currentTime}.`);
        player.playback.startPosition = player.currentTime;
    } else {
        player.playback.startPosition = calculatedTime;
    }
    // While the screen is locked rAF stops, so currentTime can lag behind the
    // audio clock; refresh it before announce.playState() so NowPlaying reports
    // the real paused position instead of snapping back to lock time.
    if (!keepCurrentTime && !player.isLive && Number.isFinite(player.playback.startPosition)) {
        player.currentTime = player.playback.startPosition;
    }
    clearPlayerStall(player);   // read the held position first; the context is suspended below
    player.isPlaying = false;
    pausedAtWall.set(player, performance.now());
    player.controlBar?.clearAutoHideTimer();

    player.announce.playState();

    closePlayerAudioBufferIteratorSoon(player);

    if (player.animationFrameId) {
        cancelAnimationFrame(player.animationFrameId);
        player.animationFrameId = null;
    }

    // Silence queued Web Audio nodes immediately before pausing the anchor or
    // suspending the context, so no buffered tail leaks out on Pause.
    stopPlayerQueuedAudio(player);

    // On iOS, WebKit refuses AudioContext.resume() from JS while the screen is
    // locked (document.hidden). Keep the silent AudioContext running on a
    // locked-screen pause (queued nodes are already stopped and the <audio>
    // anchor is paused so the lock screen shows Paused) so lock-screen Play
    // resumes with instant sound instead of timing out into auto-mute.
    const keepAudioContext = keepAudioAlive
        || (typeof document !== 'undefined' && document.hidden && !!player.nowPlaying?.hasAnchor);
    if (!keepAudioAlive) {
        player.nowPlaying?.stopAnchor();
    }
    if (!keepAudioContext) {
        suspendPlayerAudioContext(player);
    }

    savePlayerPlaybackState(player);

    if (player.ui.playOverlay && !player.isLoading) {
        const shouldShow = showOverlay && player.config.controls.playOverlay;
        player.ui.playOverlay.style.display = shouldShow ? 'flex' : 'none';
    }

    if (player.isAudioMode && player.audioVisualizer) {
        player.audioVisualizer.stop();
    }
}

export async function setPlayerPlaybackRate(player, rate, { persist = true } = {}) {
    if (rate < 0.25 || rate > 2) return;
    if (player.isLive) {
        if (player.playbackRate !== 1) {
            player.playbackRate = 1;
        }
        player.announce.rate();
        return;
    }

    const wasPlaying = player.isPlaying;
    const currentPosition = getPlayerPlaybackTime(player);

    if (wasPlaying) {
        player.pause();
        await player.audioBuffers.settle();
    }

    player.playbackRate = rate;
    if (persist) Settings.set('speed', rate);
    player.announce.rate();

    if (wasPlaying) {
        await player.seek(currentPosition);
        await player.play();
    }
}
