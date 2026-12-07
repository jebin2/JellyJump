// @ts-check
import { MediaBunny, ensureDecodersFor } from '../../shared/media/MediaBunny.js';
import { mediaFetchFn } from '../../shared/net/mediaFetch.js';
import { openRemotePlayback } from '../../shared/media/buffer/RemotePlayback.js';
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

/**
 * Choose an audio track the browser can actually decode.
 *
 * The container's primary track is often one WebCodecs has no decoder for —
 * BluRay rips typically list DTS or TrueHD first with an AC-3 or AAC track
 * behind it. Taking the primary track unconditionally gave those files video
 * with permanent silence, even though a playable track was sitting right
 * there. Prefer the primary track, then fall back to the first decodable one.
 *
 * DTS and TrueHD are now decodable too, but only once their plugins are
 * loaded, so the tracks are inspected before anything is asked whether it can
 * decode — otherwise the answer would be no for the very files the plugins
 * exist for.
 *
 * @returns {Promise<Object|null>} null when nothing is decodable (video still plays)
 */
export async function pickDecodableAudioTrack(input) {
    const tracks = await input.getAudioTracks();
    await ensureDecodersFor(tracks);

    // Mediabunny's primary already prefers audio that goes with the primary
    // video, then the file's default track.
    const primary = await input.getPrimaryAudioTrack();
    if (primary && await primary.canDecode()) return primary;

    // The fallback keeps that preference: in an HLS stream whose variants
    // each carry their own audio, the first decodable track can belong to a
    // different variant from the picture being shown.
    const video = await input.getPrimaryVideoTrack().catch(() => null);
    const ordered = video
        ? [...tracks.filter(t => t.canBePairedWith(video)), ...tracks.filter(t => !t.canBePairedWith(video))]
        : tracks;

    for (const track of ordered) {
        if (track === primary) continue;
        if (await track.canDecode()) {
            Logger.warn(`[MediaLifecycle] Primary audio track (${primary ? await primary.getCodec() : 'unknown codec'}) can't be decoded here — using ${await track.getCodec()} (${track.languageCode || 'und'}) instead`);
            return track;
        }
    }

    if (tracks.length > 0) {
        Logger.warn(`[MediaLifecycle] No decodable audio track (${tracks.length} present) — playing video without sound`);
    }
    return null;
}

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

export async function cleanupPlayerForLoad(player) {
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
    player.pause(false);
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

    player.subtitles.reset();
}

/** blob: and file: — a local source, where a failed read is never a blip. */
const LOCAL_SOURCE = /^(blob|file):/i;

/** Give up on a remote source after this many failed attempts. */
const FETCH_ATTEMPTS = 4;

/**
 * The same, for a server that has not answered even once. A blip is still
 * survived, but a channel that is off the air or does not allow other sites
 * says so in seconds, not after fifteen of them on a black screen.
 */
const FIRST_ANSWER_ATTEMPTS = 2;

/** How long a stream's server has to answer the first time, in ms. */
const FIRST_ANSWER_MS = 10000;

/**
 * How long to wait before retrying a failed fetch, and when to stop.
 *
 * UrlSource's default is infinite exponential backoff capped at 16s, which
 * turns a request that can never succeed into a load() that never settles:
 * an empty file answers the very first range request with 416, the library
 * retried it for ever, and the player sat on a spinner with no error. The
 * catch in loadPlayerMedia had been there the whole time — nothing ever
 * reached it.
 *
 * A local source gets no retries at all: there is no network between us and a
 * blob, so a failure is the answer, not a blip. A remote one keeps a few
 * backoff attempts, which playing from a shared library over Wi-Fi genuinely
 * needs, and then gives up as well.
 * @param {string} url
 * @param {{answered: boolean}} server - whether it ever answered (firstAnswerFetch)
 */
function retryPolicyFor(url, server) {
    if (LOCAL_SOURCE.test(url)) return () => null;
    return (previousAttempts, error) => {
        // It had its time already; asking again would only double the wait.
        if (error?.name === 'TimeoutError') return null;
        const most = server.answered ? FETCH_ATTEMPTS : FIRST_ANSWER_ATTEMPTS;
        return previousAttempts >= most ? null : Math.min(2 ** previousAttempts, 8);
    };
}

/**
 * The playback fetch, noting in `server` when the server first answers. A
 * stream's has FIRST_ANSWER_MS to do it: an address nobody is at can
 * otherwise hang for minutes. A file's has no limit, as a large one on a slow
 * machine may well take its time.
 * @param {{answered: boolean}} server
 * @param {boolean} isHls
 * @returns {typeof fetch}
 */
function firstAnswerFetch(server, isHls) {
    const fetchMedia = mediaFetchFn('playback');
    return async (input, init) => {
        if (server.answered || !isHls) {
            const response = await fetchMedia(input, init);
            server.answered = true;
            return response;
        }
        let timer;
        try {
            const response = await Promise.race([
                fetchMedia(input, init),
                new Promise((_, reject) => {
                    timer = setTimeout(() => reject(new DOMException('The server did not answer', 'TimeoutError')), FIRST_ANSWER_MS);
                }),
            ]);
            server.answered = true;
            return response;
        } finally {
            clearTimeout(timer);
        }
    };
}

/**
 * Why a source could not be read, in words worth putting on a playlist item.
 *
 * Reached only once a load has already failed, so it costs nothing in the
 * normal case. An empty file is the common cause and the one worth naming —
 * it is indistinguishable from a broken one in the error the library raises,
 * but it answers a plain request with a Content-Length of 0, which a revoked
 * blob URL or a host that has gone away cannot do. The body is cancelled
 * rather than read, so asking this of a multi-GB file buffers nothing.
 * @param {string} url
 * @param {Error} error the original failure, returned when nothing better is known
 * @returns {Promise<Error>}
 */
async function explainSourceFailure(url, error) {
    try {
        const response = await fetch(url);
        const size = Number(response.headers.get('content-length'));
        response.body?.cancel();
        if (response.ok && size === 0) {
            return new Error('This file is empty (0 bytes) — there is nothing to play');
        }
    } catch {
        // The probe failing tells us nothing the original error does not.
    }
    return error;
}

/**
 * A remote file (not HLS) through the buffer (ARCHITECTURE_PLAN.md phase U,
 * ADR 0013): its pieces are kept, fetched ahead while it plays or is paused,
 * and a seek aborts what it left behind. Null when it cannot be: a server
 * that will not send part of a file, a file never kept on a server not
 * reached (the plain source then reports why), or a newer load meanwhile.
 * @returns {Promise<any|null>} the MediaBunny source, with player.media.remote set
 */
async function openBufferedSource(player, url, isHls, isCurrent) {
    if (isHls || !/^https?:/i.test(url)) return null;
    try {
        const remote = await openRemotePlayback(url, {
            init: player.config.withCredentials ? { credentials: 'include' } : {},
            isPlaying: () => player.isPlaying,
        });
        if (!isCurrent()) {
            // Another load started while this one opened; it owns the player.
            remote.close();
            return null;
        }
        player.media.remote?.close();
        player.media.remote = remote;
        return remote.source;
    } catch (error) {
        Logger.log(`[MediaLifecycle] Not buffered (${error?.code || error?.message}); reading it straight from the network`);
        return null;
    }
}

/** Thrown to stop a load once a newer one has the player. */
class SupersededLoad extends Error {}

/**
 * @param {() => boolean} isCurrent - false once another load has started:
 *   nothing found after that may be put on the player, which by then holds
 *   the other video's tracks
 */
async function setupPlayerMediaTracks(player, url, isHls, isCurrent) {
    const stillOurs = () => { if (!isCurrent()) throw new SupersededLoad(); };
    const urlSourceOptions = player.config.withCredentials ? { requestInit: { credentials: 'include' } } : {};
    Logger.log(`[MediaLifecycle] Setting up tracks for ${url} (isHls: ${isHls})`);
    const buffered = await openBufferedSource(player, url, isHls, isCurrent);
    stillOurs();
    const server = { answered: false };
    const input = new MediaBunny.Input({
        source: buffered ?? new MediaBunny.UrlSource(url, {
            ...urlSourceOptions, getRetryDelay: retryPolicyFor(url, server), fetchFn: firstAnswerFetch(server, isHls),
        }),
        formats: [...(MediaBunny.HLS_FORMATS || []), ...MediaBunny.ALL_FORMATS]
    });
    player.media.input = input;

    if (!isHls) {
        let duration;
        try {
            duration = await input.computeDuration();
        } catch (e) {
            stillOurs();
            throw await explainSourceFailure(url, e);
        }
        stillOurs();
        player.duration = duration;
        player.media.remote?.setDuration(player.duration);
        player.announce.progress();
    }

    try {
        Logger.log('[MediaLifecycle] Fetching primary video track...');
        const videoTrack = await input.getPrimaryVideoTrack();
        stillOurs();
        player.media.videoTrack = videoTrack;

        // Asked before the branch below, because a track that cannot be decoded
        // has to be dropped rather than set up: nothing checked this at all
        // before, so a codec the browser has no decoder for produced a sink
        // that could never yield a frame — audio playing under a frozen picture
        // and an endless spinner, with nothing saying why. HEVC is the common
        // case: browsers decode it only on hardware that supports it, and
        // 10-bit narrower still.
        //
        // Reported, not thrown. Throwing refused the whole file, which threw
        // away sound that decodes perfectly well — EAC3 and AC-3 go through our
        // own plugin — and made a file that had been playing badly stop playing
        // at all. canDecode() is the browser's opinion before anything is
        // tried, and on a machine whose hardware decoder comes and goes it is
        // not always right, so it must not be the last word on the whole file.
        //
        // Not for HLS: those tracks cannot answer until a segment has been
        // read, and asking early reports every stream as undecodable.
        if (player.videoTrack && !isHls && !(await player.videoTrack.canDecode())) {
            const codec = String(await player.videoTrack.getCodec()).toUpperCase();
            Logger.warn(`[MediaLifecycle] ${codec} cannot be decoded here — playing sound only`);
            player.media.videoTrack = null;
            if (player.onStreamError && player.currentVideoId) {
                player.onStreamError(player.currentVideoId,
                    `This video is ${codec}, which this browser cannot decode — playing the sound only. `
                    + 'Converting it to H.264 will show the picture too.');
            }
        }

        if (player.videoTrack) {
            // getCodec(), not `.codec`. The synchronous getter throws for a
            // track whose codec is not known yet, which is every HLS track, and
            // this line sits outside the !isHls guard below -- so a logging
            // statement was aborting setup for every HLS stream, leaving the
            // duration at 0 and no audio track at all.
            Logger.log(`[MediaLifecycle] Video track found: ${await player.videoTrack.getCodec()}`);
            if (!isHls) {
                try {
                    // The dedicated frame-rate API, not packet stats: it
                    // probes ~256 packets instead of scanning the whole file,
                    // and it is more accurate where it counts. Measured on a
                    // 60s 720p clip, the scan returned 29.99983 fps in 22ms
                    // and this returns exactly 30 in 2ms -- and frameRate
                    // feeds frame-duration maths, where 29.99983 drifts.
                    const metrics = await player.videoTrack.computeFrameRateMetrics();
                    player.frameRate = metrics.bestGuessFrameRate || 30;
                    Logger.log(`Detected frame rate: ${player.frameRate} fps`);
                } catch (e) {
                    Logger.warn("Could not compute frame rate, defaulting to 30fps", e);
                    player.frameRate = 30;
                }
            } else {
                player.frameRate = 30;
            }

            player.media.videoSink = new MediaBunny.CanvasSink(player.videoTrack, {
                poolSize: isHls ? 6 : 2,
                fit: 'contain'
            });

            const [width, height] = [await videoTrack.getDisplayWidth(), await videoTrack.getDisplayHeight()];
            stillOurs();
            player.canvas.width = width;
            player.canvas.height = height;
            Logger.log(`[MediaLifecycle] Video dimensions: ${player.canvas.width}x${player.canvas.height}`);
        } else {
            Logger.log('[MediaLifecycle] No video track found - enabling Audio Mode');
            player.isAudioMode = true;
            const containerRect = player.container.getBoundingClientRect();
            player.canvas.width = containerRect.width || 1280;
            player.canvas.height = containerRect.height || 720;
        }

        Logger.log('[MediaLifecycle] Fetching primary audio track...');
        const audioTrack = await pickDecodableAudioTrack(input);
        stillOurs();
        player.media.audioTrack = audioTrack;

        if (player.audioTrack) {
            Logger.log(`[MediaLifecycle] Audio track found: ${await player.audioTrack.getCodec()}`);
            player.media.audioSink = new MediaBunny.AudioBufferSink(player.audioTrack);
        }
    } catch (e) {
        stillOurs();
        Logger.error('[MediaLifecycle] Error setting up media tracks:', e);
        throw await explainSourceFailure(url, e);
    }

    player.announce.tracks();
}

/** @param {() => void} stillOurs - throws once a newer load has the player */
async function handlePlayerHlsState(player, stillOurs) {
    Logger.log('[MediaLifecycle] Handling HLS state...');
    const isLive = player.videoTrack ? await player.videoTrack.isLive() : false;
    stillOurs();
    player.isLive = isLive;

    Logger.log(`[Live:Load] isLive=${player.isLive}, videoTrack=${!!player.videoTrack}, audioTrack=${!!player.audioTrack}, audioSink=${!!player.audioSink}`);

    if (player.isLive) {
        player.playbackRate = 1;
        player.announce.rate();

        Logger.log('[MediaLifecycle] Fetching live duration and refresh interval...');
        const [currentDur, refreshInterval] = await Promise.all([
            player.videoTrack.getDurationFromMetadata({ skipLiveWait: true }),
            player.videoTrack.getLiveRefreshInterval(),
        ]);
        stillOurs();

        // Start 3 segments back to avoid stuttering at the live edge
        const backoff = (refreshInterval || 6) * 3;
        const startTs = Math.max(0, (currentDur ?? 0) - backoff);
        
        player.stream.liveStartTimestamp = startTs;
        
        Logger.log(`[Live:Load] liveEdge=${(currentDur ?? 0).toFixed(3)}, refreshInterval=${refreshInterval ?? 6}s, starting at=${startTs.toFixed(3)} (backoff: ${backoff}s)`);
        player.duration = 0;
    } else {
        player.stream.liveStartTimestamp = null;
        const duration = await player.input.getDurationFromMetadata() ?? 0;
        stillOurs();
        player.duration = duration;
        Logger.log(`[Live:Load] VOD duration=${player.duration.toFixed(3)}s`);
    }

    player.announce.progress();
    player.announce.streamState();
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
    if (!player.videoSink) return;

    const iterator = player.videoSink.canvases(timestamp);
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
            if (player.videoTrack) await extractAndDrawPlayerFrame(player, middleTimestamp);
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

        await cleanupPlayerForLoad(player);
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
