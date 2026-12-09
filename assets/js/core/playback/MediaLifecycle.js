// @ts-check
import { clearPlayerStall, resetBufferWaitChoice } from './BufferingGuard.js';
import { watchDownloadedRanges, stopDownloadedRanges } from './DownloadedRanges.js';
import { Logger } from '../../shared/utils/Logger.js';
import { parseYouTubeUrl } from '../../shared/utils/YouTubeUrl.js';
import { StreamDetector } from '../../shared/utils/StreamDetector.js';
import { loadPlayerYouTube, teardownPlayerYouTube, suspendPlayerYouTube } from '../youtube/YouTubePlayback.js';
import { closePlayerAudioBufferIterator, closePlayerAudioBufferIteratorSoon, closePlayerAudioContext, stopPlayerQueuedAudio, suspendPlayerAudioContext, syncPlayerVolume } from '../audio/AudioEngine.js';
import { loadPlayerPlaybackState } from './PlaybackState.js';
import { resetPlayerFrameSyncLog } from './RenderLoop.js';
import { startPlayerVideoIterator } from './VideoIterator.js';
import { setupPlayerMediaTracks, handlePlayerHlsState, SupersededLoad } from './SourceOpening.js';

export function clearPlayerCanvas(player) {
    if (player.ctx && player.canvas) {
        player.ctx.clearRect(0, 0, player.canvas.width, player.canvas.height);
    }
}

export function disposeMediaBunnyResources(player) {
    stopDownloadedRanges(player);
    player.media.dispose();
}

export async function resetPlayer(player) {
    // A load still running has nothing to load into any more.
    player.loadId = ++loadCount;
    player.pause();

    if (player.isLive || player.isStreamMode) {
        player.stream?.cleanupHLS();
    }

    if (player.isAudioMode) {
        cleanupPlayerAudioMode(player);
    }

    clearPlayerCanvas(player);

    player.currentTime = 0;
    player.duration = 0;
    player.audioContextStartTime = null;
    player.playback.fallbackStartTime = undefined;

    player.thumbnails?.cleanup();

    // A queue that will not close cleanly is left behind either way; the
    // reset carries on, but a failure here is worth seeing while developing.
    try {
        await player.frames.close();
    } catch (e) { Logger.warn('[MediaLifecycle] Frame queue did not close cleanly:', e); }
    try {
        await closePlayerAudioBufferIterator(player);
    } catch (e) { Logger.warn('[MediaLifecycle] Audio queue did not close cleanly:', e); }

    disposeMediaBunnyResources(player);

    player.media.videoTrack = null;
    player.media.audioTrack = null;
    player.currentVideoId = null;

    player.announce.progress();
    player.announce.progress();
    if (player.ui?.loader) player.ui.loader.style.display = 'none';

    stopPlayerQueuedAudio(player);

    Logger.log('[Player] Reset complete - select a video to play');
}

export async function cleanupPlayerForLoad(player, { keepAudioAlive = false } = {}) {
    clearPlayerStall(player);
    resetBufferWaitChoice(player);
    // Nothing to hand back to: the media is being replaced. A new file
    // always starts forward, so it never surprises anyone by running
    // backwards.
    await player.reverse?.stop({ reposition: false });
    player.reverse?.release();
    if (player.direction !== 'forward') {
        player.direction = 'forward';
        player.announce.playState();
    }
    // Always, not only when leaving YouTube: this runs before every load,
    // and a playing iframe left visible would sit on top of the next video.
    // Suspended rather than destroyed — load() destroys it once it knows
    // the next video is not another YouTube link.
    suspendPlayerYouTube(player);
    player.stream.isMediaReady = false;
    player.pause(false, { keepAudioAlive });
    player.thumbnails?.cleanup();
    cleanupPlayerAudioMode(player);
    player.stream?.cleanupHLS();
    player.stream.resetForLoad();
    player.stream?.setWebcamModeControls(false);
    player.currentTime = 0;

    await player.frames.close();
    await player.audioBuffers.settle();
    await closePlayerAudioBufferIterator(player);
    player.playback.newRun();
    player.playback.startPosition = 0;
    player.audioContextStartTime = null;
    stopPlayerQueuedAudio(player);
    player.playback.anchor.clear();
    resetPlayerFrameSyncLog(player);
    player.stream?.anchor.reset();
    player.playback.fallbackStartTime = undefined;
    player.isLive = false;
    if (player.stream) {
        player.stream.isLive = false;
        player.stream?.cleanupHLS();
    }
    
    clearPlayerCanvas(player);
    player.announce.progress();
    disposeMediaBunnyResources(player);
    // Clear stale tracks from the previous item immediately so a Play tap
    // while a slow remote load is still opening cannot start playback mid-load.
    player.media.videoTrack = null;
    player.media.audioTrack = null;

    player.subtitles.reset();
}

export function cleanupPlayerAudioMode(player) {
    player.isAudioMode = false;

    if (player.audioVisualizer) {
        player.audioVisualizer.disconnect();
        player.audioVisualizer = null;
    }
}

export function resetPlayerUI(player) {
    clearPlayerCanvas(player);
    player.currentTime = 0;
    player.duration = 0;
    player.announce.progress();
}

export async function extractAndDrawPlayerFrame(player, timestamp) {
    if (!player.media.videoSink) return;

    const iterator = player.media.videoSink.canvases(timestamp);
    const result = await iterator.next();
    const frame = result.value;

    if (frame) {
        player.presentFrame(frame.canvas);
    }

    await iterator.return();
}

export async function handlePlayerInitialFrame(player, autoplay = false) {
    if (player.isLive) {
        if (autoplay) await player.play().catch(e => Logger.warn('Live autoplay failed:', e));
        return;
    }

    const savedState = loadPlayerPlaybackState(player);
    let startTimestamp = 0;

    if (savedState && savedState.videoIdentifier === player.currentVideoId) {
        Logger.log('Restoring playback state:', savedState);
        startTimestamp = savedState.timestamp;
    } else {
        Logger.log('No saved state, using default frame');
        if (!autoplay) {
            const middleTimestamp = player.duration * 0.5;
            if (player.media.videoTrack) await extractAndDrawPlayerFrame(player, middleTimestamp);
            return;
        }
    }

    player.playback.startPosition = startTimestamp;
    player.currentTime = startTimestamp;
    player.announce.progress();

    Logger.log(`[InitialFrame] Restored state - isAudioMode: ${player.isAudioMode}, playbackTimeAtStart: ${player.playback.startPosition}, currentTime: ${player.currentTime}`);

    if (autoplay) {
        try {
            const playPromise = player.play();
            const timeoutPromise = new Promise((_, reject) =>
                setTimeout(() => reject(new Error('Autoplay timeout')), 10000)
            );
            await Promise.race([playPromise, timeoutPromise]);
        } catch (e) {
            Logger.warn('Autoplay failed or timed out:', e);

            if (!player.config.muted) {
                Logger.log('Attempting fallback to muted autoplay...');
                player.config.muted = true;
                if (player.ui.muteBtn) player.announce.volume();

                try {
                    await suspendPlayerAudioContext(player);
                    await player.play();
                    return;
                } catch (retryErr) {
                    Logger.warn('Muted autoplay fallback also failed:', retryErr);
                }
            }

            Logger.warn('Falling back to paused state.');
            player.isPlaying = false;
            player.announce.playState();

            closePlayerAudioBufferIteratorSoon(player);
            await suspendPlayerAudioContext(player);
            stopPlayerQueuedAudio(player);
            await closePlayerAudioContext(player);

            try {
                await startPlayerVideoIterator(player);
            } catch (e) {
                Logger.warn('Fallback video iterator failed:', e);
            }

            if (player.ui.playOverlay && player.config.controls.playOverlay) player.ui.playOverlay.style.display = 'flex';
            player.isPlaying = false;
        }
    } else {
        try {
            await startPlayerVideoIterator(player);
        } catch (e) {
            Logger.warn('Initial video iterator failed:', e);
        }
    }
    player.announce.volume();
}

export async function cleanupPlayerMediaBunny(player) {
    // A queue that will not close cleanly is left behind either way; the
    // reset carries on, but a failure here is worth seeing while developing.
    try {
        await player.frames.close();
    } catch (e) { Logger.warn('[MediaLifecycle] Frame queue did not close cleanly:', e); }

    try {
        await closePlayerAudioBufferIterator(player);
    } catch (e) { Logger.warn('[MediaLifecycle] Audio queue did not close cleanly:', e); }

    disposeMediaBunnyResources(player);

    player.media.videoTrack = null;
    player.media.audioTrack = null;
}


/**
 * Load a URL into the player.
 *
 * The orchestration lived on Player while every step it calls -- the cleanup,
 * the track setup, the HLS state, the initial frame -- already lived here, so
 * reading the load path meant moving between two files for no reason.
 *
 * The `options` argument is gone. Nothing ever read it: Playlist passed
 * `{ isAudio }` and no one looked, because isAudioMode is decided from the
 * tracks the file actually has rather than from what the playlist believed.
 */
/** Numbers each load, so its log entries can be told from the next one's. */
let loadCount = 0;

export async function loadPlayerMedia(player, url, autoplay = false, videoId = null, savedSubtitles = null) {
    const load = ++loadCount;
    Logger.setTrace('load', load);
    player.loadId = load;
    const isCurrent = () => player.loadId === load;
    const stillOurs = () => { if (!isCurrent()) throw new SupersededLoad(); };
    player.sourceUrl = url;
    try {
        const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
        // Pre-emptively mute ONLY the autoplay iOS will actually block:
        // no transient user activation AND an audio pipeline never yet
        // unlocked by a gesture. Gesture-driven loads (tapping a playlist
        // item or Add Video) are allowed to play sound, and once the
        // context has been unlocked, video switches keep it. If a resume
        // still fails later, play()'s timeout fallback mutes and arms
        // restore-on-interaction, so nothing is left silently broken.
        const gestureActive = typeof navigator !== 'undefined' && navigator.userActivation
            ? navigator.userActivation.isActive
            : false;
        if (autoplay && isMobile && !player.config.muted && !gestureActive && !player.audio.isOpen) {
            Logger.log('[Player] Mobile autoplay without user activation - enforcing muted playback');
            player.config.muted = true;
            // The AudioContext and its volume node survive across loads, so the flag
            // alone doesn't silence anything - sync the gain or the icon
            // shows muted while audio keeps playing.
            syncPlayerVolume(player);
            // Mark as auto-muted so the first user interaction restores
            // audio instead of leaving the video silent until a manual
            // unmute. Skipped when the user muted deliberately (guard
            // above): auto-restore must not override their choice.
            player.stream.wasMutedForAutoplay = true;
            player.announce.volume();
        }

        const youtube = parseYouTubeUrl(url);
        const isHls = !youtube && StreamDetector.detect(url) === StreamDetector.TYPE_HLS;
        if (isHls) player.isLive = true;

        await cleanupPlayerForLoad(player, { keepAudioAlive: autoplay && !youtube });
        stillOurs();

        // The embed is kept alive across YouTube videos and only dropped
        // here, where what comes next is finally known — leaving it would
        // park a hidden cross-origin iframe behind a local file.
        if (!youtube) teardownPlayerYouTube(player);

        // A YouTube link has no media stream to demux, so the whole track
        // setup below does not apply — YouTube's own player takes over the
        // picture and the sound.
        if (youtube) {
            player.currentVideoId = videoId || url;
            player.setLoading(true);
            await loadPlayerYouTube(player, youtube, autoplay);
            // The direction button hides for YouTube.
            player.announce.playState();
            Logger.log('Media loaded successfully (youtube)');
            return;
        }

        // cleanup's pause() suspended the AudioContext; wake it now while
        // the tap's transient activation is still valid (same race as the
        // seek path), so play() below finds it already running.
        if (autoplay && player.audio.isOpen) {
            player.audio.resume().catch(() => { });
        }

        player.setLoading(true);
        Logger.log(`Loading media: ${url}`);
        player.currentVideoId = videoId || url;

        await setupPlayerMediaTracks(player, url, isHls, isCurrent);

        if (isHls) await handlePlayerHlsState(player, stillOurs);
        stillOurs();
        if (savedSubtitles?.length > 0) player.subtitles?.restoreSavedSubtitles(savedSubtitles);

        await handlePlayerInitialFrame(player, autoplay);
        stillOurs();
        // Open: what is read from now on is playback, and the buffer starts
        // reading ahead of it. Once all of the file is kept, it is as good as
        // a local one: the seek bar's thumbnails are made from the pieces.
        const remote = player.media.remote;
        remote?.loaded();
        remote?.onComplete(() => {
            if (player.media.remote === remote) player.thumbnails?.startGeneration();
        });
        // The seek bar shades what is downloaded (none for a local file).
        watchDownloadedRanges(player);
        player.announce.tracks();

        if (!player.isLive) player.setLoading(false);
        // Now that it is known whether this is live and has a picture, the
        // direction button shows or hides to match.
        player.announce.playState();
        Logger.log('Media loaded successfully');

    } catch (error) {
        // Another video was chosen meanwhile. Whatever went wrong here --
        // usually its own file being closed under it -- is not that one's
        // failure: it used to be marked broken while it played.
        if (!isCurrent()) {
            Logger.log(`Load ${load} left for a newer one`);
            return;
        }
        Logger.error('Error loading media:', error);
        player.setLoading(false);
        // Clear any tracks left over from the previous item so a trailing play()
        // call cannot start playback against a failed load with duration=0.
        disposeMediaBunnyResources(player);
        player.media.videoTrack = null;
        player.media.audioTrack = null;
        if (!player.isPlaying) {
            player.nowPlaying?.clear();
            suspendPlayerAudioContext(player);
        }
        // Put up before it was known whether the stream would open.
        if (player.isLive) {
            player.isLive = false;
            player.announce.streamState();
        }
        if (player.onStreamError && player.currentVideoId) {
            player.onStreamError(player.currentVideoId, error.message || 'Failed to load media');
        }
    }
}
