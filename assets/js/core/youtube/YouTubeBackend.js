// @ts-check
import {
    syncYouTubeAudio,
    cancelYouTubeAutoplayRetry,
} from './YouTubePlayback.js';

/**
 * The YouTube embed behind the player's transport (ARCHITECTURE_PLAN.md, J4).
 *
 * While a YouTube video is loaded the player's `backend` is one of these, and
 * play, pause, seek, speed and volume go to it instead of the decode pipeline;
 * otherwise `backend` is null. What the embed cannot do is said by the
 * player's `capabilities` (no canvas frames, no audio graph, no playing
 * backwards, no speed override), so nothing outside core/youtube tests which
 * engine is playing.
 *
 * The embed itself (`player.youtube`, YouTubeEngine.js) and the mode switch,
 * the position ticker and the autoplay handling (YouTubePlayback.js) are
 * unchanged; this only gathers the branches the transport used to take.
 */
export class YouTubeBackend {
    /** @param {any} player */
    constructor(player) {
        this.player = player;
    }

    /** Why playing backwards is unavailable, in words for the user. */
    get reverseUnavailableReason() { return 'YouTube videos cannot be played backwards.'; }

    play() {
        this.player.youtube?.play();
    }

    pause() {
        // Pausing overrules a pending autoplay retry: without this, a video
        // stopped within the retry window would start itself again.
        cancelYouTubeAutoplayRetry(this.player);
        this.player.youtube?.pause();
    }

    /** @param {number} time */
    seek(time) {
        const p = this.player;
        p.youtube?.seek(time);
        p.currentTime = Math.max(0, time);
        p.announce.progress();
    }

    /** @param {number} rate */
    setRate(rate) {
        const p = this.player;
        p.playbackRate = rate;
        p.youtube?.setRate(rate);
    }

    /** Push the player's volume and mute to the embed. */
    syncVolume() {
        return syncYouTubeAudio(this.player);
    }
}
