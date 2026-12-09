import { Logger } from '../../shared/utils/Logger.js';
import { formatTime } from '../../shared/utils/mediaUtils.js';

/** Loop mode after each press of the playlist's loop button. */
const NEXT_MODE = { off: 'one', one: 'playlist', playlist: 'off' };

/**
 * The loop, as the UI sets it. Two controls, so neither does the other's job:
 * the playlist header's button picks the mode (off, one video, the playlist),
 * and the player bar's panel sets an A-B region. A region loops in mode
 * 'one', so setting one switches to it, and clearing it puts back the mode
 * that was on before.
 */
export class PlayerLoopControl {
    /** The mode before an A-B region switched to 'one'; null when it was 'one' already. */
    #modeBeforeAb = null;

    constructor(player) {
        this.player = player;
    }

    #enterAb() {
        const p = this.player;
        if (p.loopMode !== 'one') {
            this.#modeBeforeAb = p.loopMode;
            p.loopMode = 'one';
        }
    }

    /** Set A at `time` (seconds); a B at or before it is dropped. */
    setLoopStartAt(time) {
        const p = this.player;
        p.loopStart = time;
        if (p.loopEnd !== null && p.loopStart >= p.loopEnd) {
            p.loopEnd = null;
        }
        this.#enterAb();
        p.announce?.loop();
        Logger.log('Loop Start set:', p.loopStart);
    }

    /** Set B at `time` (seconds); with no A yet, it becomes A. */
    setLoopEndAt(time) {
        const p = this.player;
        if (p.loopStart === null) {
            this.setLoopStartAt(time);
            return;
        }
        if (time <= p.loopStart) {
            Logger.warn('Loop End must be after Loop Start');
            return;
        }
        p.loopEnd = time;
        this.#enterAb();
        p.announce?.loop();
        Logger.log('Loop End set:', p.loopEnd);
    }

    setLoopStart() { this.setLoopStartAt(this.player.currentTime); }

    setLoopEnd() { this.setLoopEndAt(this.player.currentTime); }

    /** Clear the A-B region, back to the mode that was on before it. */
    clearLoopMarkers() {
        const p = this.player;
        p.loopStart = null;
        p.loopEnd = null;
        if (this.#modeBeforeAb !== null && p.loopMode === 'one') p.loopMode = this.#modeBeforeAb;
        this.#modeBeforeAb = null;
        p.announce?.loop();
    }

    resetLoop() {
        const p = this.player;
        this.#modeBeforeAb = null;
        p.loopStart = null;
        p.loopEnd = null;
        p.loopMode = 'off';
        p.announce?.loop();
    }

    /** The playlist's loop button: off, one video, the playlist, off. Drops an A-B region. */
    cycleLoopMode() {
        const p = this.player;
        this.#modeBeforeAb = null;
        p.setLoop(NEXT_MODE[p.loopMode] ?? 'off', null, null);
    }

    toggleLoopPanel() {
        const p = this.player;
        const isVisible = p.ui.loopPanel.style.display !== 'none';
        p.ui.loopPanel.style.display = isVisible ? 'none' : 'block';
        if (!isVisible) this.renderLoopUI();
    }

    /**
     * Draw the bar's A-B button, panel and the A-B markers on the progress bar.
     * Called by the UI on loopmodechange and durationchange (the markers are
     * placed as a share of the duration), not by the core.
     */
    renderLoopUI() {
        const p = this.player;
        const btn = p.ui.loopBtn;
        if (!btn) return;

        // The bar's button is the A-B region only; the mode is the playlist's.
        const abOn = p.loopMode === 'one' && (p.loopStart !== null || p.loopEnd !== null);
        btn.style.color = abOn ? 'var(--accent-primary)' : '';
        btn.setAttribute('aria-label', abOn ? 'A-B loop: on' : 'A-B loop');
        btn.querySelector('use')?.setAttribute('href', 'assets/icons/sprite.svg#icon-loop-ab');

        if (p.ui.loopStartInput) {
            p.ui.loopStartInput.value = p.loopStart !== null ? formatTime(p.loopStart) : '';
        }
        if (p.ui.loopEndInput) {
            p.ui.loopEndInput.value = p.loopEnd !== null ? formatTime(p.loopEnd) : '';
        }

        if (p.duration > 0) {
            // Only an A-B loop that plays is drawn. Turning the loop off keeps
            // the A and B times, so choosing One again brings the loop back,
            // but they must not stay on the bar as if it still looped.
            const drawAb = p.loopMode === 'one';
            if (drawAb && p.loopStart !== null) {
                p.ui.loopMarkerA.style.display = 'block';
                p.ui.loopMarkerA.style.left = `${(p.loopStart / p.duration) * 100}%`;
            } else {
                p.ui.loopMarkerA.style.display = 'none';
            }

            if (drawAb && p.loopEnd !== null) {
                p.ui.loopMarkerB.style.display = 'block';
                p.ui.loopMarkerB.style.left = `${(p.loopEnd / p.duration) * 100}%`;
            } else {
                p.ui.loopMarkerB.style.display = 'none';
            }

            if (drawAb && p.loopStart !== null && p.loopEnd !== null) {
                p.ui.loopRegion.style.display = 'block';
                const startPct = (p.loopStart / p.duration) * 100;
                const endPct = (p.loopEnd / p.duration) * 100;
                p.ui.loopRegion.style.left = `${startPct}%`;
                p.ui.loopRegion.style.width = `${endPct - startPct}%`;
            } else {
                p.ui.loopRegion.style.display = 'none';
            }
        }
    }
}
