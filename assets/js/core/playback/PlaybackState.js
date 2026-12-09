// @ts-check
import { saveProgress, loadProgress } from '../../shared/settings/Progress.js';
import { isPlayerStalled, resetBufferWaitChoice, notePlaybackStarted } from './BufferingGuard.js';
import { Logger } from '../../shared/utils/Logger.js';
import { startPlayerVideoIterator } from './VideoIterator.js';

/** Players whose tab was hidden while they played, to resync on return. @type {WeakSet<object>} */
const hiddenWhilePlaying = new WeakSet();
/** The document listeners a scrub added, per player, for its end. @type {WeakMap<object, {move: EventListener, end: EventListener}>} */
const scrubHandlers = new WeakMap();
/** Fallback end-of-item timers for when rAF is suspended (locked screen / hidden tab). @type {WeakMap<object, ReturnType<typeof setTimeout>>} */
const endCheckTimers = new WeakMap();

/** Maximum interval (ms) between background end-of-item checks. */
const END_CHECK_MAX_MS = 15000;
/** Minimum delay (ms) between background end-of-item checks. */
const END_CHECK_MIN_MS = 100;
/** Cushion (ms) past the nominal end so the clock has crossed duration. */
const END_CHECK_CUSHION_MS = 50;

export function getPlayerPlaybackTime(player) {
    if (player.isStreamMode && player.streamVideo) {
        return player.streamVideo.currentTime;
    }

    const anchor = player.isLive ? player.stream?.anchor : player.playback.anchor;
    // Held while waiting for data (BufferingGuard): see PlaybackSession.position.
    return player.playback.position(anchor, player.playbackRate,
        { playing: player.isPlaying, held: isPlayerStalled(player) });
}

/**
 * Remember that playback is running while the tab is hidden (including a track
 * that started via background auto-advance), so video decoding resumes on wake.
 * @param {object} player
 */
export function markPlayerHiddenWhilePlaying(player) {
    hiddenWhilePlaying.add(player);
}

/**
 * Cancel any pending background end-of-item timer for `player`.
 * @param {object} player
 */
export function clearPlayerEndCheck(player) {
    const timer = endCheckTimers.get(player);
    if (!timer) return;
    clearTimeout(timer);
    endCheckTimers.delete(player);
}

/**
 * Watch for end-of-item (or A-B loop end) without relying on requestAnimationFrame,
 * which browsers pause when the screen locks or the tab is backgrounded.
 * @param {any} player
 */
export function schedulePlayerEndCheck(player) {
    clearPlayerEndCheck(player);
    if (!player.isPlaying || player.isLive || player.isStreamMode) return;
    const duration = Number(player.duration);
    if (!Number.isFinite(duration) || duration <= 0) return;

    const rate = Number(player.playbackRate) || 1;
    const now = getPlayerPlaybackTime(player);
    const hasAbLoop = player.loopMode === 'one' && player.loopStart !== null && player.loopEnd !== null;
    const target = hasAbLoop ? Math.min(duration, player.loopEnd) : duration;
    const remaining = target - now;

    if (remaining <= 0) {
        if (hasAbLoop && player.loopEnd < duration) player.seek(player.loopStart);
        else completePlayerMedia(player);
        return;
    }

    const delayMs = Math.min(Math.max((remaining / rate) * 1000 + END_CHECK_CUSHION_MS, END_CHECK_MIN_MS), END_CHECK_MAX_MS);
    endCheckTimers.set(player, setTimeout(() => {
        endCheckTimers.delete(player);
        schedulePlayerEndCheck(player);
    }, delayMs));
}

export async function handlePlayerVisibilityChange(player) {
    if (player.isStreamMode) return;
    if (!player.isPlaying) return;

    if (document.hidden) {
        hiddenWhilePlaying.add(player);
        player.currentTime = getPlayerPlaybackTime(player);
        player.nowPlaying?.sync();
        Logger.log(`[Visibility] Tab hidden at playback time: ${player.currentTime.toFixed(2)}s`);
    } else if (hiddenWhilePlaying.has(player)) {
        if (player.audio?.isOpen && player.audio.state !== 'running') {
            player.audio.resume().catch(() => { });
        }
        if (!player.isLive && player.media?.videoSink) {
            player.setLoading(true);
            notePlaybackStarted(player);
            const currentTime = getPlayerPlaybackTime(player);
            Logger.log(`[Visibility] Tab visible, syncing VOD video to: ${currentTime.toFixed(2)}s`);
            await startPlayerVideoIterator(player);
            player.setLoading(false);
        } else if (player.isLive) {
            // For LIVE streams, we don't restart the loop or jump to the edge.
            // Our catch-up logic in PlayerStream handles syncing automatically
            // by skipping frames until we are back in line with the audio clock.
            Logger.log('[Visibility] Tab visible, allowing Live loop to catch up naturally');
        }

        hiddenWhilePlaying.delete(player);
        player.nowPlaying?.sync();
    }
}

export function togglePlayerPlay(player) {
    player.restoreAutoplayAudio('Play button pressed');

    if (!player.media.videoTrack && !player.media.audioTrack && !player.isStreamMode && !player.currentVideoId) {
        if (player.onPlayRequest) {
            player.onPlayRequest();
        }
        return;
    }

    if (player.isPlaying) {
        player.pause();
    } else {
        player.play();
    }
}

export function cyclePlayerSpeed(player, direction) {
    const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
    let index = speeds.indexOf(player.playbackRate);
    if (index === -1) index = 3;

    index += direction;
    if (index >= 0 && index < speeds.length) {
        player.setPlaybackRate(speeds[index]);
    }
}

export function stepPlayerFrame(player, direction) {
    const fps = player.frameRate || 30;
    const frameDuration = 1 / fps;
    // Held in editor mode this repeats at the key-repeat rate, far faster than
    // a decoder rebuild, so it goes through the coalescing path for the same
    // reason the relative-seek keys do. _requestSeek also moves currentTime
    // synchronously, so each repeat steps from the position the last one asked
    // for rather than from whatever has finished decoding.
    requestPlayerSeek(player, player.currentTime + (direction * frameDuration));
}

/**
 * The current item is over: stop, sit exactly on the end, and tell whoever is
 * listening — which is how the playlist advances.
 *
 * Shared with the render loop rather than living only there. Reaching the end
 * by playing into it and reaching it by seeking to it are the same event, and
 * when only the loop knew about it a seek to the end wedged: playback was not
 * resumed (there is nothing left to play) and nothing ended the item either, so
 * it sat paused on the last frame. The next play() then saw a position at the
 * end and restarted from zero, which is what that looked like from outside.
 */
export function completePlayerMedia(player) {
    clearPlayerEndCheck(player);

    // 'one' means repeat this item, so the end is not an end at all.
    if (player.loopMode === 'one') {
        const hasAbLoop = player.loopStart !== null && player.loopEnd !== null;
        player.seek(hasAbLoop ? player.loopStart : 0);
        return;
    }

    // Keep the AudioContext running across the handoff to onEnded so iOS does
    // not drop the background audio session between tracks; suspend below if
    // nothing actually starts loading next.
    const hasEndedHandler = typeof player.onEnded === 'function';
    player.pause(true, { keepAudioAlive: hasEndedHandler });
    player.playback.startPosition = player.duration;
    player.currentTime = player.duration;
    player.announce.progress();
    player.announce?.ended();
    if (!hasEndedHandler) return;

    const startedNext = player.onEnded();
    if (!startedNext && !player.isLoading && !player.isPlaying) {
        player.nowPlaying?.stopAnchor();
        player.audio?.suspend?.().catch?.(() => { });
    }
}

export async function seekPlayerTo(player, time) {
    resetBufferWaitChoice(player);   // a sized wait applies again after a seek
    Logger.log(`[Seek] seek time=${time.toFixed(3)}, vodAnchorWall=${player.playback.anchor.wall?.toFixed(3)}, vodAnchorContent=${player.playback.anchor.content?.toFixed(3)}, playbackTime=${getPlayerPlaybackTime(player).toFixed(3)}`);

    player.setLoading(true);

    const target = Math.max(0, Math.min(player.duration, time));
    const wasPlaying = player.isPlaying;
    // Move currentTime before pausing so NowPlaying's 'pause' sync never snaps
    // the lock-screen scrubber back to the old position mid-seek.
    player.currentTime = target;
    // Keeping the AudioContext running while repositioning avoids a suspend/resume
    // round trip that iOS can block when looping or seeking from the lock screen.
    if (wasPlaying) player.pause(false, { keepAudioAlive: true, keepCurrentTime: true });

    // Re-resume the context NOW, while still inside the tap's user-gesture
    // window. pause() suspends it, and by the time play() tries to resume
    // (after the async iterator rebuild), iOS no longer counts the tap as
    // a gesture - resume stalls, the timeout fallback auto-mutes, and the
    // video resumes silent until the next tap restores it.
    // NOT gated on wasPlaying: bar seeks arrive here from playerScrubStart,
    // which already paused (so wasPlaying is false) - the context still
    // needs waking for the play() that playerScrubEnd issues. Resuming a
    // running context is a no-op, and with playback paused there are no
    // scheduled buffers, so this can't make a paused player audible.
    player.audio.resume().catch(() => { });

    player.playback.startPosition = target;
    player.currentTime = target;
    player.announce.progress();

    player.playback.anchor.clear();

    const isHiddenWithAudio = typeof document !== 'undefined' && document.hidden && !!player.media?.audioSink;
    try {
        if (isHiddenWithAudio) markPlayerHiddenWhilePlaying(player);
        else await startPlayerVideoIterator(player);
    } finally {
        player.setLoading(false);
    }

    // Seeking to the end of something that was playing ends it, exactly as
    // playing into the end would. There is nothing left to resume, and the
    // render loop cannot notice on its own because it only checks while
    // playing — which this no longer is.
    const landedAtEnd = !player.isLive
        && player.duration > 0
        && player.playback.startPosition >= player.duration;

    if (wasPlaying && landedAtEnd) {
        // Anything still queued belongs to the item being left, not to whatever
        // the playlist moves on to.
        player.seekQueue.pending = null;
        completePlayerMedia(player);
        return;
    }

    if (wasPlaying) {
        await player.play();
    } else {
        if (player.isPlaying) player.currentTime = getPlayerPlaybackTime(player);
        player.nowPlaying?.sync();
    }
}

/**
 * Seek to a position that may be superseded before it lands.
 *
 * Every seek tears down and rebuilds the video iterator — a decoder spin-up
 * from the nearest key frame — which takes far longer than the gap between
 * repeat events from a held arrow key or a dragged scrub bar. Firing one per
 * event floods the pipeline with concurrent decoders and, worse, leaves a
 * backlog that keeps landing after the input stops: the video goes on
 * forwarding for a moment after the key is released.
 *
 * So only the newest requested position is kept, and seeks run one at a time.
 * A held key settles on its final position one seek after release instead of
 * replaying every step of the hold.
 */
export function requestPlayerSeek(player, time) {
    const target = Math.max(0, Math.min(player.duration, time));

    // Move the clock and the bar now. The decode is coalesced, so without this
    // the position would sit still for the whole hold and then jump — and each
    // repeat would measure its step from a stale currentTime, so holding the
    // key would crawl instead of scanning.
    player.seekQueue.pending = target;
    if (!player.isPlaying) player.playback.startPosition = target;
    player.currentTime = target;
    player.announce.progress();
    player.nowPlaying?.sync();

    if (player.seekQueue.active) return;
    player.seekQueue.active = true;
    (async () => {
        try {
            while (player.seekQueue.pending != null) {
                const next = player.seekQueue.pending;
                player.seekQueue.pending = null;
                await player.seek(next);
            }
        } catch (err) {
            Logger.error('[Seek] Seek failed:', err);
        } finally {
            player.seekQueue.active = false;
        }
    })();
}

export function playerSeek(player, e) {
    const rect = player.ui.progressContainer.getBoundingClientRect();
    let pos = (e.clientX - rect.left) / rect.width;
    pos = Math.max(0, Math.min(1, pos));
    // Clicks on the bar can land faster than a seek completes, and a bare
    // _seekTo per click runs them concurrently: the clock ends up on the last
    // click while the canvas can keep a frame decoded for an earlier one, so
    // the picture disagrees with the position it reports. Coalescing makes the
    // newest click the only one that paints.
    requestPlayerSeek(player, pos * player.duration);
}

export function playerScrubStart(player, e) {
    player.isScrubbing = true;
    // Playing backwards counts as playing: it resumes, backwards, on release.
    player.playback.scrubWasPlaying = player.isPlaying || !!player.reverse?.active;

    if (player.playback.scrubWasPlaying) player.pause(false, { keepAudioAlive: true });

    // Wake the context pause() just suspended while we are guaranteed to be
    // inside the input event (scrub start is always user input), so the
    // play() on scrub end finds it running instead of stalling on iOS.
    if (player.playback.scrubWasPlaying && player.audio.isOpen) {
        player.audio.resume().catch(() => { });
    }

    playerSeek(player, e);

    const handlers = {
        move: (/** @type {MouseEvent} */ e) => playerScrubMove(player, e),
        end: (/** @type {MouseEvent} */ e) => playerScrubEnd(player, e),
    };
    scrubHandlers.set(player, handlers);
    document.addEventListener('mousemove', handlers.move);
    document.addEventListener('mouseup', handlers.end);
}

export function playerScrubMove(player, e) {
    if (!player.isScrubbing) return;
    e.preventDefault();

    const rect = player.ui.progressContainer.getBoundingClientRect();
    const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    requestPlayerSeek(player, pos * player.duration);
}

export function playerScrubEnd(player, e) {
    if (!player.isScrubbing) return;

    player.isScrubbing = false;
    const handlers = scrubHandlers.get(player);
    scrubHandlers.delete(player);
    if (handlers) {
        document.removeEventListener('mousemove', handlers.move);
        document.removeEventListener('mouseup', handlers.end);
    }

    if (player.playback.scrubWasPlaying) player.play();
}

export function savePlayerPlaybackState(player) {
    if (!player.currentVideoId || player.duration < 1) return;

    saveProgress(player.currentVideoId, player.currentTime);
}

export function loadPlayerPlaybackState(player) {
    const time = loadProgress(player.currentVideoId);
    return time === null ? null : { videoIdentifier: player.currentVideoId, timestamp: time };
}
