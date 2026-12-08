// @ts-check
import { Logger } from '../../shared/utils/Logger.js';
import { YouTubeEngine } from './YouTubeEngine.js';
import { completePlayerMedia } from '../playback/PlaybackState.js';
import { YouTubeBackend } from './YouTubeBackend.js';

/**
 * The player driving a YouTube video instead of its own decode pipeline.
 *
 * Kept beside the engine rather than spread through Player: while this mode
 * is on, the player's `backend` is a YouTubeBackend and its transport goes
 * there, and `capabilities` says what the embed cannot do. `player.engine`
 * names the mode and is tested only in core/youtube.
 *
 * What this mode deliberately does not do is reimplement the end of a video.
 * YouTube's ENDED state routes into completePlayerMedia, the same function the
 * render loop and a seek to the end use, so auto-advance and every loop mode
 * behave identically to a local file with no logic duplicated for them.
 */

/**
 * What this mode keeps per player, here rather than on the player: the
 * position ticker, the autoplay retry, and whether the user wants sound.
 * @type {WeakMap<object, {ticker: number|null, autoplayRetry: ReturnType<typeof setTimeout>|null, wantsSound: boolean}>}
 */
const youtubeState = new WeakMap();
/** @param {object} player */
function stateOf(player) {
    let state = youtubeState.get(player);
    if (!state) youtubeState.set(player, state = { ticker: null, autoplayRetry: null, wantsSound: false });
    return state;
}

/** Whether sound is still to be given back once the video plays. @param {object} player */
export function youtubeWantsSound(player) { return stateOf(player).wantsSound; }

/**
 * Switch the player between its own pipeline and YouTube's, in one place.
 *
 * Written as a single toggle rather than as matching blocks in load and
 * teardown: two mirrored lists drift, and a mode that half-restores leaves a
 * hidden canvas or a missing control bar behind on the next video.
 *
 * The canvas stays in the DOM either way, so layout and fullscreen are
 * unchanged — it is simply not what is being looked at.
 *
 * The control bar is hidden for YouTube because the embed draws its own over
 * the video, and two scrub bars disagreeing with each other is worse than one.
 * Inline display rather than a class, so the auto-hide logic that toggles
 * `visible` cannot bring it back. Navigation is not lost: the playlist panel is
 * separate, and the video still auto-advances when it ends.
 */
function applyYouTubeMode(player, on) {
    player.engine = on ? 'youtube' : 'mediabunny';
    player.backend = on ? (player.backend ?? new YouTubeBackend(player)) : null;
    // Frames cannot be read out of a cross-origin iframe and no AudioContext
    // can attach to it, so the features built on either are unavailable. It
    // cannot play backwards, and its speed is YouTube's: a tool may not
    // override it.
    player.capabilities = { canvasFrames: !on, audioGraph: !on, reverse: !on, speedOverride: !on };

    if (player.canvas) player.canvas.style.visibility = on ? 'hidden' : '';
    if (player.ui?.controls) player.ui.controls.style.display = on ? 'none' : '';
    if (player.ui?.playOverlay) player.ui.playOverlay.style.display = on ? 'none' : '';
}

/**
 * Start playing a YouTube video.
 * @param {Object} player
 * @param {{id: string, start: number}} video
 * @param {boolean} autoplay
 */
export async function loadPlayerYouTube(player, video, autoplay) {
    const mount = player.canvas?.parentElement;
    if (!mount) throw new Error('No player container to mount the video in');

    applyYouTubeMode(player, true);

    player.duration = 0;
    player.currentTime = video.start || 0;
    player.isPlaying = false;

    // Whether the user wants sound, which is not the same as whether the
    // player is muted right now: a mute this code applied to get autoplay past
    // the browser must not read back as "they asked for silence" on the next
    // video, or one refusal makes every later video permanently silent.
    stateOf(player).wantsSound = !player.config.muted || !!player.stream?.wasMutedForAutoplay;

    // Reuse before creating. A video handed to the embed that is already there
    // inherits that frame's user activation, so once sound has been allowed
    // once it keeps working; a fresh iframe per video throws that away every
    // time and lands back on muted. See YouTubeEngine.canLoadAnother.
    if (player.youtube?.canLoadAnother(mount)) {
        player.youtube.setVisible(true);
        // Armed before asking, so the playing event can cancel it.
        if (autoplay) watchYouTubeAutoplay(player);
        player.youtube.load({ videoId: video.id, start: video.start, autoplay });
        player.setLoading(false);
        syncYouTubeAudio(player);
        if (player.playbackRate !== 1) player.youtube.setRate(player.playbackRate);
        Logger.log(`[YouTube] Reused embed for ${video.id}`);
        return;
    }

    // Muted autoplay is the only autoplay a phone allows on a frame it has
    // never seen touched, and unlike the decode pipeline a tap does not help:
    // the gesture does not cross into a cross-origin iframe, so even "the user
    // just tapped this item" is not enough for YouTube to start with sound.
    // Starting muted is the difference between playing and sitting on a still
    // frame — and it is undone as soon as the video is genuinely playing.
    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    if (autoplay && isMobile && !player.config.muted) {
        player.config.muted = true;
        player.stream.wasMutedForAutoplay = true;
        player.announce.volume();
    }

    player.youtube = new YouTubeEngine({
        mount,
        videoId: video.id,
        start: video.start,
        autoplay,
        muted: player.config.muted,
        onReady: () => {
            player.setLoading(false);
            // The embed starts at its own defaults, so the player's current
            // volume, mute and speed are pushed once it can accept them.
            syncYouTubeAudio(player);
            if (player.playbackRate !== 1) player.youtube?.setRate(player.playbackRate);

            // Asked again, out loud. autoplay in the URL is a request the
            // player may quietly decline — a second video loads into a fresh
            // iframe that never saw the tap which started the first, and it
            // sits on a still frame. Calling play once it is ready costs
            // nothing when autoplay already worked.
            if (autoplay) {
                watchYouTubeAutoplay(player);
                player.youtube?.play();
            }
        },
        onDuration: (duration) => {
            player.duration = duration;
            player.announce.progress();
        },
        onStateChange: (state) => {
            if (state === 'playing') {
                cancelYouTubeAutoplayRetry(player);
                player.isPlaying = true;
                player.announce.playState();
                startYouTubeTicker(player);
                unmuteOncePlaying(player);
            } else if (state === 'buffering') {
                // Buffering means the request was accepted and the video is on
                // its way, so the watchdog has nothing to recover — without
                // this, a slow connection looks exactly like a refusal and a
                // perfectly good video gets muted for being late.
                cancelYouTubeAutoplayRetry(player);
            } else if (state === 'paused') {
                player.isPlaying = false;
                player.announce.playState();
            } else if (state === 'ended') {
                cancelYouTubeAutoplayRetry(player);
                player.isPlaying = false;
                player.announce.playState();
                stopYouTubeTicker(player);
                // Same completion as a local file: the playlist advances, and
                // loop-one restarts, without either being special-cased here.
                completePlayerMedia(player);
            }
        },
        onError: (message) => {
            Logger.error('[YouTube]', message);
            player.setLoading(false);
            if (player.onStreamError && player.currentVideoId) {
                player.onStreamError(player.currentVideoId, message);
            }
        },
    });

    await player.youtube.mount();
    Logger.log(`[YouTube] Mounted ${video.id}${video.start ? ` at ${video.start}s` : ''}`);
}

/**
 * Position has to be polled — the IFrame API has no timeupdate — so this drives
 * the progress bar and subtitle timing the way the render loop does for a file.
 * It runs only while playing, so a paused tab costs nothing.
 */
export function startYouTubeTicker(player) {
    if (stateOf(player).ticker) return;

    const tick = () => {
        if (player.engine !== 'youtube' || !player.youtube) return stopYouTubeTicker(player);

        player.currentTime = player.youtube.getTime();
        if (!player.duration) player.duration = player.youtube.getDuration();

        // A-B looping, on the same terms the render loop applies it to a file.
        // The markers can be set from the keyboard whatever is playing, so
        // without this they are accepted and then quietly ignored.
        if (player.loopMode === 'one' && player.loopStart !== null && player.loopEnd !== null
            && player.currentTime >= player.loopEnd) {
            player.youtube.seek(player.loopStart);
            player.currentTime = player.loopStart;
        }

        player.announce.progress();
        player.trigger('timeupdate', { currentTime: player.currentTime });

        stateOf(player).ticker = requestAnimationFrame(tick);
    };

    stateOf(player).ticker = requestAnimationFrame(tick);
}

export function stopYouTubeTicker(player) {
    if (!stateOf(player).ticker) return;
    cancelAnimationFrame(stateOf(player).ticker);
    stateOf(player).ticker = null;
}

/**
 * Stop the current video and get out of the way, keeping the embed.
 *
 * Called from the player's cleanup, which runs before every load and cannot
 * know yet what is being loaded. Nothing is destroyed here because the next
 * video may be another YouTube link, and dropping the iframe would drop the
 * frame's user activation with it — the reason sound stopped surviving past
 * the first video. The caller destroys it once it knows the next load is not
 * YouTube.
 */
export function suspendPlayerYouTube(player) {
    if (!player.youtube) return;

    cancelYouTubeAutoplayRetry(player);
    stopYouTubeTicker(player);
    player.youtube.pause();
    player.youtube.setVisible(false);
    player.isPlaying = false;
    applyYouTubeMode(player, false);
}

/**
 * Put everything back as it was, so the next load takes the normal path.
 * Called once the player knows it is not loading another YouTube video.
 */
export function teardownPlayerYouTube(player) {
    if (player.engine !== 'youtube' && !player.youtube) return;

    cancelYouTubeAutoplayRetry(player);
    stopYouTubeTicker(player);
    player.youtube?.destroy();
    player.youtube = null;

    applyYouTubeMode(player, false);
    player.isPlaying = false;
}

/**
 * Push the player's volume and mute to the embed.
 *
 * Called from the player's own volume funnel as well as at load: without it
 * the slider moved the Web Audio gain node, which a YouTube video does not go
 * through, so the control appeared to do nothing.
 */
export function syncYouTubeAudio(player) {
    if (player.engine !== 'youtube' || !player.youtube) return;
    player.youtube.setMuted(player.config.muted || player.config.volume === 0);
    player.youtube.setVolume(player.config.volume);
}

/**
 * How long to give an autoplay request before treating it as refused.
 *
 * Long enough that a slow start is not mistaken for a refusal, short enough
 * that a video which is never going to start does not just sit there.
 */
const AUTOPLAY_RETRY_MS = 1500;

/**
 * Notice an autoplay that never started, and retry it muted.
 *
 * Every way of starting a video ends in a request the browser may decline, and
 * a decline looks like nothing at all happening — no error, no event, a still
 * frame. Only one of those paths used to be covered: a phone got muted up
 * front because that case was known to fail, while a reused embed and a
 * desktop load simply assumed the request was honoured.
 *
 * So rather than predicting which situations need muting, this asks for what
 * the user wants and falls back only when the browser actually says no. The
 * mute is recorded as owed, which routes into unmuteOncePlaying — the sound
 * comes back the moment it is allowed.
 */
function watchYouTubeAutoplay(player) {
    cancelYouTubeAutoplayRetry(player);

    stateOf(player).autoplayRetry = setTimeout(() => {
        stateOf(player).autoplayRetry = null;
        if (player.engine !== 'youtube' || !player.youtube) return;
        if (player.isPlaying) return; // it started; nothing to recover

        // Muting is what a refusal is usually about, so it is the first thing
        // to give up — but only when the mute would be this code's doing.
        // Re-asking an already-muted player still costs nothing and sometimes
        // catches an embed that was simply not ready the first time.
        if (!player.config.muted) {
            Logger.log('[YouTube] Autoplay was refused; retrying muted');
            player.config.muted = true;
            player.stream.wasMutedForAutoplay = true;
            syncYouTubeAudio(player);
            player.announce.volume();
        } else {
            Logger.log('[YouTube] Autoplay did not start; asking again');
        }

        player.youtube.play();
    }, AUTOPLAY_RETRY_MS);
}

/**
 * Stop waiting on an autoplay request — it started, it ended, or the user
 * decided otherwise. Exported because pausing is the user overruling the
 * retry, and a watchdog that fires afterwards would restart a video they
 * deliberately stopped.
 */
export function cancelYouTubeAutoplayRetry(player) {
    if (!stateOf(player).autoplayRetry) return;
    clearTimeout(stateOf(player).autoplayRetry);
    stateOf(player).autoplayRetry = null;
}

/**
 * Turn the sound back on once the video is genuinely playing.
 *
 * Muting is what gets autoplay past a phone, but leaving it muted means
 * reaching for the control on every video — and the restriction is on
 * *starting* with sound, not on unmuting something already playing.
 *
 * If the browser disagrees and pauses rather than unmutes, that is recovered
 * from: muted and playing beats unmuted and stopped. Checked rather than
 * assumed, because which browsers allow this differs and a silent failure here
 * would look like the video simply stopping for no reason.
 */
function unmuteOncePlaying(player) {
    if (!player.stream?.wasMutedForAutoplay || !stateOf(player).wantsSound) return;
    // Once per video: a video that pauses and resumes must not fight this again.
    stateOf(player).wantsSound = false;

    player.restoreAutoplayAudio('YouTube started playing');

    setTimeout(() => {
        if (player.engine !== 'youtube' || !player.youtube) return;

        // Asked, not inferred. "Still playing" is true both when unmuting
        // worked and when the embed ignored it, so reading playback alone
        // reports success for a video that is silently still muted — which is
        // exactly the state this exists to get out of.
        const stillMuted = player.youtube.isMuted();
        if (!player.isPlaying) {
            Logger.log('[YouTube] Unmuting stopped playback; staying muted');
        } else if (stillMuted === true) {
            Logger.log('[YouTube] Embed refused to unmute; staying muted');
        } else {
            return; // unmuting was allowed, or the embed cannot say
        }

        // The mute stays a mute *this code* applied, never a preference: the
        // flag is what tells the next video, and the next user interaction,
        // that sound is still owed.
        player.config.muted = true;
        player.stream.wasMutedForAutoplay = true;
        syncYouTubeAudio(player);
        player.announce.volume();
        if (!player.isPlaying) player.youtube.play();
    }, 500);
}
