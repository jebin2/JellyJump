// @ts-check
/**
 * EffectsTimelineView - manages the Effects panel's fixed bottom bar
 * (Reset, Show, Generate) and the "Show" view listing every timed effect
 * added to the video with editable Start/End times, play-to-preview, and remove.
 */
import { formatTime, parseTime } from '../../shared/utils/mediaUtils.js';
import { Toast } from '../../shared/utils/Toast.js';
import { html } from '../../shared/utils/html.js';
import { getEffectsExportState, generateEffectsVideo } from './EffectsExport.js';

/** Short category tags shown on each card in the Show view. */
const KIND_META = {
    rain: { icon: '✨', label: 'Sprinkle' },
    look: { icon: '🎨', label: 'Look' },
    grade: { icon: '🎞️', label: 'Grade' },
    effect: { icon: '⚡', label: 'FX' },
    finish: { icon: '🌟', label: 'Texture' },
    adjustments: { icon: '🎚️', label: 'Tune' },
    face: { icon: '👑', label: 'Face' },
    border: { icon: '🖼️', label: 'Frame' },
    caption: { icon: '💬', label: 'Caption' },
    sticker: { icon: '😍', label: 'Sticker' },
};

/**
 * Bind the fixed bottom bar and Show timeline view inside `panel`.
 * @param {any} player
 * @param {HTMLElement} panel
 * @param {{onReset: () => void, onEntriesChanged: () => void}} callbacks
 */
export function setupEffectsTimelineView(player, panel, { onReset, onEntriesChanged }) {
    const contentEl = /** @type {HTMLElement|null} */ (panel.querySelector('.jellyjump-panel-content'));
    const viewEl = /** @type {HTMLElement|null} */ (panel.querySelector('#mb-fx-timeline-view'));
    const listEl = /** @type {HTMLElement|null} */ (panel.querySelector('#mb-fx-timeline-list'));
    const countEl = /** @type {HTMLElement|null} */ (panel.querySelector('#mb-fx-timeline-count'));
    const playAllBtn = /** @type {HTMLButtonElement|null} */ (panel.querySelector('#mb-fx-timeline-play'));
    const closeBtn = /** @type {HTMLButtonElement|null} */ (panel.querySelector('#mb-fx-timeline-close'));

    const resetBtn = /** @type {HTMLButtonElement|null} */ (panel.querySelector('#mb-reset-filters-btn'));
    const showBtn = /** @type {HTMLButtonElement|null} */ (panel.querySelector('#mb-fx-show-btn'));
    const showBadge = /** @type {HTMLElement|null} */ (panel.querySelector('#mb-fx-show-badge'));
    const generateBtn = /** @type {HTMLButtonElement|null} */ (panel.querySelector('#mb-fx-generate-btn'));

    let isOpen = false;
    let lastRenderKey = '';

    const setShowOpen = (open) => {
        isOpen = !!open;
        if (viewEl) viewEl.hidden = !isOpen;
        if (contentEl) contentEl.hidden = isOpen;
        if (showBtn) {
            showBtn.classList.toggle('active', isOpen);
            showBtn.setAttribute('aria-expanded', String(isOpen));
        }
        if (isOpen) renderList(true);
    };

    const playFrom = (timeSec) => {
        const target = Math.max(0, Number.isFinite(timeSec) ? timeSec : 0);
        if (typeof player.seek === 'function') player.seek(target);
        else player.currentTime = target;
        player.effectsTimeline?.applyAt(target, { force: true });
        if (!player.isPlaying) player.play?.();
    };

    const renderCard = (entry, activeNow) => {
        const meta = KIND_META[/** @type {keyof typeof KIND_META} */ (entry.kind)] || { icon: '✨', label: 'Effect' };
        const startStr = formatTime(entry.startTime);
        const endStr = entry.endTime === null ? '' : formatTime(entry.endTime);
        const hasEnd = entry.endTime !== null;
        return html`
            <article class="fx-timeline-card${activeNow ? ' is-active-now' : ''}" data-entry-id="${entry.id}">
                <div class="fx-timeline-card__head">
                    <span class="fx-timeline-card__tag" title="${meta.label}">${meta.icon}</span>
                    <span class="fx-timeline-card__name" title="${entry.label}">${entry.label}</span>
                    <span class="fx-timeline-card__live"${activeNow ? '' : ' hidden'}>Live</span>
                    <button type="button" class="fx-timeline-card__icon-btn fx-timeline-card__play" data-fx-play="${entry.id}" title="Play from start of this effect" aria-label="Play from ${startStr}">▶</button>
                    <button type="button" class="fx-timeline-card__icon-btn fx-timeline-card__remove" data-fx-remove="${entry.id}" title="Remove effect" aria-label="Remove ${entry.label}">✕</button>
                </div>
                <div class="fx-timeline-card__times">
                    <div class="fx-timeline-card__field">
                        <label>Start</label>
                        <div class="fx-timeline-card__input-row">
                            <input type="text" class="fx-timeline-card__input" data-fx-start="${entry.id}" value="${startStr}" placeholder="0:00.000" aria-label="Start time for ${entry.label}">
                            <button type="button" class="fx-timeline-card__mini-btn" data-fx-start-here="${entry.id}" title="Set start to current video time">Here</button>
                        </div>
                    </div>
                    <div class="fx-timeline-card__field">
                        <label>End</label>
                        <div class="fx-timeline-card__input-row">
                            <input type="text" class="fx-timeline-card__input" data-fx-end="${entry.id}" value="${endStr}" placeholder="End" aria-label="End time for ${entry.label}">
                            <button type="button" class="fx-timeline-card__mini-btn" data-fx-end-here="${entry.id}" title="Set end to current video time">Here</button>
                            ${hasEnd ? html`<button type="button" class="fx-timeline-card__mini-btn" data-fx-end-clear="${entry.id}" title="Run until the end of the video">∞</button>` : ''}
                        </div>
                    </div>
                </div>
            </article>`;
    };

    const renderList = (force = false) => {
        if (!listEl || !isOpen) return;
        const timeline = player.effectsTimeline;
        const entries = timeline?.getEntries?.() || [];
        const renderKey = entries.map((e) => `${e.id}:${e.label}:${e.startTime}:${e.endTime}`).join('|');

        if (countEl) countEl.textContent = String(entries.length);
        if (playAllBtn) playAllBtn.disabled = entries.length === 0;

        // Avoid blowing away an input the user is actively typing in.
        if (!force && renderKey === lastRenderKey) {
            updateActiveHighlights();
            return;
        }
        lastRenderKey = renderKey;

        if (!entries.length) {
            listEl.innerHTML = String(html`
                <div class="fx-timeline-view__empty">
                    <p>No timed effects added yet.</p>
                    <p>Pick any sprinkle, look, face prop, sticker, or frame — it starts at the current video time and runs to the end unless you turn it off later.</p>
                </div>`);
            return;
        }

        const t = player.currentTime || 0;
        listEl.innerHTML = entries.map((entry) => String(renderCard(entry, timeline.isActiveAt(entry, t)))).join('');
    };

    const updateActiveHighlights = () => {
        if (!listEl || !isOpen) return;
        const timeline = player.effectsTimeline;
        if (!timeline) return;
        const t = player.currentTime || 0;
        const byId = new Map(timeline.entries.map((e) => [e.id, e]));
        for (const card of listEl.querySelectorAll('.fx-timeline-card')) {
            const id = Number(/** @type {HTMLElement} */ (card).dataset.entryId);
            const entry = byId.get(id);
            const active = !!entry && timeline.isActiveAt(entry, t);
            card.classList.toggle('is-active-now', active);
            const live = /** @type {HTMLElement|null} */ (card.querySelector('.fx-timeline-card__live'));
            if (live) live.hidden = !active;
        }
    };

    const refreshBar = () => {
        const timeline = player.effectsTimeline;
        const count = timeline?.entries?.length || 0;
        const exportState = getEffectsExportState(player);
        const hasAnything = count > 0 || exportState.hasEffects;

        if (resetBtn) resetBtn.disabled = !hasAnything;
        if (showBtn) {
            showBtn.hidden = !!player.isStreamMode;
            showBtn.classList.toggle('has-items', count > 0);
        }
        if (showBadge) {
            showBadge.textContent = String(count);
            showBadge.hidden = count === 0;
        }
        if (generateBtn) {
            generateBtn.hidden = !!player.isStreamMode;
            generateBtn.disabled = !exportState.canExport;
            generateBtn.title = exportState.canExport
                ? 'Generate video with these effects'
                : exportState.reason || 'Generate video with these effects';
        }
        if (isOpen) renderList();
    };

    const commitInput = (input) => {
        const timeline = player.effectsTimeline;
        if (!timeline) return;
        const isStart = 'fxStart' in input.dataset;
        const id = Number(isStart ? input.dataset.fxStart : input.dataset.fxEnd);
        const raw = input.value.trim();

        let update;
        if (isStart) {
            const parsed = raw ? parseTime(raw) : 0;
            if (parsed === null) {
                Toast.show('Enter a time like 0:05.0 or 12.5.', 2500, true);
                renderList(true);
                return;
            }
            update = { startTime: parsed };
        } else if (!raw || raw.toLowerCase() === 'end') {
            update = { endTime: null };
        } else {
            const parsed = parseTime(raw);
            if (parsed === null) {
                Toast.show('Enter a time like 0:15.0 or leave blank for End.', 2500, true);
                renderList(true);
                return;
            }
            update = { endTime: parsed };
        }

        const result = timeline.updateTiming(id, update);
        if (!result.ok) {
            Toast.show(result.error || 'Invalid time range.', 2500, true);
        }
        renderList(true);
        onEntriesChanged();
    };

    // --- Event listeners ----------------------------------------------------

    showBtn?.addEventListener('click', () => {
        setShowOpen(!isOpen);
        showBtn.blur();
    });

    closeBtn?.addEventListener('click', () => {
        setShowOpen(false);
        closeBtn.blur();
    });

    playAllBtn?.addEventListener('click', () => {
        const entries = player.effectsTimeline?.getEntries?.() || [];
        const firstStart = entries.length ? entries[0].startTime : 0;
        playFrom(firstStart > 0.25 ? Math.max(0, firstStart - 0.5) : 0);
        playAllBtn.blur();
    });

    generateBtn?.addEventListener('click', () => {
        generateEffectsVideo(player);
        generateBtn.blur();
    });

    resetBtn?.addEventListener('click', () => {
        onReset();
        if (isOpen) renderList(true);
        resetBtn.blur();
    });

    listEl?.addEventListener('click', (event) => {
        const btn = /** @type {HTMLElement|null} */ (/** @type {Element} */ (event.target).closest('button'));
        if (!btn) return;
        const timeline = player.effectsTimeline;
        if (!timeline) return;
        const d = btn.dataset;

        if (d.fxPlay) {
            const entry = timeline.entries.find((e) => e.id === Number(d.fxPlay));
            if (entry) {
                if (entry.kind === 'sticker' && entry.stickerId != null) {
                    player.stickers?.select?.(entry.stickerId);
                }
                playFrom(entry.startTime);
            }
        } else if (d.fxRemove) {
            timeline.removeEntry(Number(d.fxRemove));
            renderList(true);
            onEntriesChanged();
        } else if (d.fxStartHere) {
            const res = timeline.updateTiming(Number(d.fxStartHere), { startTime: timeline.now() });
            if (!res.ok) Toast.show(res.error || 'Invalid start time.', 2500, true);
            renderList(true);
            onEntriesChanged();
        } else if (d.fxEndHere) {
            const res = timeline.updateTiming(Number(d.fxEndHere), { endTime: timeline.now() });
            if (!res.ok) Toast.show(res.error || 'Invalid end time.', 2500, true);
            renderList(true);
            onEntriesChanged();
        } else if (d.fxEndClear) {
            timeline.updateTiming(Number(d.fxEndClear), { endTime: null });
            renderList(true);
            onEntriesChanged();
        }
        btn.blur();
    });

    listEl?.addEventListener('change', (event) => {
        const input = /** @type {HTMLInputElement|null} */ (/** @type {Element} */ (event.target).closest('input.fx-timeline-card__input'));
        if (input) commitInput(input);
    });

    listEl?.addEventListener('keydown', (event) => {
        const input = /** @type {HTMLInputElement|null} */ (/** @type {Element} */ (event.target).closest('input.fx-timeline-card__input'));
        if (!input) return;
        event.stopPropagation();
        if (event.key === 'Enter') {
            event.preventDefault();
            input.blur();
        }
    });

    return {
        isShowOpen: () => isOpen,
        openShow: () => setShowOpen(true),
        closeShow: () => setShowOpen(false),
        refresh: refreshBar,
        updateActiveHighlights,
    };
}
