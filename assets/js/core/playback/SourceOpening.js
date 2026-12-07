// @ts-check
/**
 * Opening a source: fetching it (with retries sized to where it comes from),
 * playing a remote file through the buffer, reading its tracks into the
 * MediaPipeline and setting the player up from them (duration, frame rate,
 * canvas size, audio-only), and an HLS stream's live or VOD state.
 *
 * Moved verbatim out of MediaLifecycle.js (ARCHITECTURE_PLAN.md, J3), which
 * keeps loading, cleanup and the first frame and calls setupPlayerMediaTracks.
 */
import { MediaBunny, ensureDecodersFor } from '../../shared/media/MediaBunny.js';
import { mediaFetchFn } from '../../shared/net/mediaFetch.js';
import { openRemotePlayback } from '../../shared/media/buffer/RemotePlayback.js';
import { Logger } from '../../shared/utils/Logger.js';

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
export class SupersededLoad extends Error {}

/**
 * @param {() => boolean} isCurrent - false once another load has started:
 *   nothing found after that may be put on the player, which by then holds
 *   the other video's tracks
 */
export async function setupPlayerMediaTracks(player, url, isHls, isCurrent) {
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
        if (player.media.videoTrack && !isHls && !(await player.media.videoTrack.canDecode())) {
            const codec = String(await player.media.videoTrack.getCodec()).toUpperCase();
            Logger.warn(`[MediaLifecycle] ${codec} cannot be decoded here — playing sound only`);
            player.media.videoTrack = null;
            if (player.onStreamError && player.currentVideoId) {
                player.onStreamError(player.currentVideoId,
                    `This video is ${codec}, which this browser cannot decode — playing the sound only. `
                    + 'Converting it to H.264 will show the picture too.');
            }
        }

        if (player.media.videoTrack) {
            // getCodec(), not `.codec`. The synchronous getter throws for a
            // track whose codec is not known yet, which is every HLS track, and
            // this line sits outside the !isHls guard below -- so a logging
            // statement was aborting setup for every HLS stream, leaving the
            // duration at 0 and no audio track at all.
            Logger.log(`[MediaLifecycle] Video track found: ${await player.media.videoTrack.getCodec()}`);
            if (!isHls) {
                try {
                    // The dedicated frame-rate API, not packet stats: it
                    // probes ~256 packets instead of scanning the whole file,
                    // and it is more accurate where it counts. Measured on a
                    // 60s 720p clip, the scan returned 29.99983 fps in 22ms
                    // and this returns exactly 30 in 2ms -- and frameRate
                    // feeds frame-duration maths, where 29.99983 drifts.
                    const metrics = await player.media.videoTrack.computeFrameRateMetrics();
                    player.frameRate = metrics.bestGuessFrameRate || 30;
                    Logger.log(`Detected frame rate: ${player.frameRate} fps`);
                } catch (e) {
                    Logger.warn("Could not compute frame rate, defaulting to 30fps", e);
                    player.frameRate = 30;
                }
            } else {
                player.frameRate = 30;
            }

            player.media.videoSink = new MediaBunny.CanvasSink(player.media.videoTrack, {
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

        if (player.media.audioTrack) {
            Logger.log(`[MediaLifecycle] Audio track found: ${await player.media.audioTrack.getCodec()}`);
            player.media.audioSink = new MediaBunny.AudioBufferSink(player.media.audioTrack);
        }
    } catch (e) {
        stillOurs();
        Logger.error('[MediaLifecycle] Error setting up media tracks:', e);
        throw await explainSourceFailure(url, e);
    }

    player.announce.tracks();
}

/** @param {() => void} stillOurs - throws once a newer load has the player */
export async function handlePlayerHlsState(player, stillOurs) {
    Logger.log('[MediaLifecycle] Handling HLS state...');
    const isLive = player.media.videoTrack ? await player.media.videoTrack.isLive() : false;
    stillOurs();
    player.isLive = isLive;

    Logger.log(`[Live:Load] isLive=${player.isLive}, videoTrack=${!!player.media.videoTrack}, audioTrack=${!!player.media.audioTrack}, audioSink=${!!player.media.audioSink}`);

    if (player.isLive) {
        player.playbackRate = 1;
        player.announce.rate();

        Logger.log('[MediaLifecycle] Fetching live duration and refresh interval...');
        const [currentDur, refreshInterval] = await Promise.all([
            player.media.videoTrack.getDurationFromMetadata({ skipLiveWait: true }),
            player.media.videoTrack.getLiveRefreshInterval(),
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
        const duration = await player.media.input.getDurationFromMetadata() ?? 0;
        stillOurs();
        player.duration = duration;
        Logger.log(`[Live:Load] VOD duration=${player.duration.toFixed(3)}s`);
    }

    player.announce.progress();
    player.announce.streamState();
}
