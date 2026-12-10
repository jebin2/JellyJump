/**
 * FilterPanel - the effects panel ("Magic Studio"): one-tap sets, colour
 * grades, stickers, rain and frames, each tab with live previews.
 *
 * The previews are drawn from the video itself: a clean copy of the frame
 * showing (taken before any effect is baked onto it), run through each look,
 * each shower and each frame by the very same code the player uses. What a
 * tile shows is what tapping it does. The rain and frame tiles animate while
 * their tab is open, a dozen-odd times a second, and stop the moment it is
 * not -- nothing runs while the panel is shut.
 *
 * This module only wires controls to VideoFilters, DecorationLayer and
 * StickerLayer. It holds no effect state of its own beyond what is selected
 * in the UI, so the panel can be closed, reopened or rebuilt at any time.
 */
import { DecorationLayer, RAIN_PRESETS, RAIN_STYLES, BORDER_PRESETS, FINISHES, CAPTION_STYLES, MAX_CUSTOM_GLYPHS }
    from './DecorationLayer.js';
import { STICKER_MOTIONS } from './StickerLayer.js';
import { ART_STICKERS, ART, artPreviewUrl } from './DecorationArt.js';
import { GRADES, ensureGradeFilter, gradeMatrix } from './VideoFilters.js';
import { FILTER_SETS, applyFilterSet, clearFilterSet, lookFilter } from './FilterSets.js';
import { EmojiPicker } from './EmojiPicker.js';
import { syncPlayerFilterSliders, updatePlayerFiltersButtonState } from './PlayerPanels.js';
import { Toast } from '../../shared/utils/Toast.js';
import { html, trusted } from '../../shared/utils/html.js';

/** Curated rows above the full picker: the ones people reach for. */
const STICKER_PACKS = {
    love: { label: '💘 Love', items: ['❤️', '💖', '💕', '💞', '💓', '💗', '💘', '💝', '😍', '🥰', '😘', '💋', '💌', '💑', '🫶', '🤍', '💜', '❣️'] },
    flowers: { label: '🌸 Flowers', items: ['🌸', '🌺', '🌻', '🌹', '🌷', '💐', '🌼', '🪷', '🥀', '🌿', '🍀', '🪻'] },
    cute: { label: '🧸 Cute', items: ['🧸', '🐻', '🐰', '🐱', '🐶', '🦊', '🐼', '🐥', '🦄', '🐧', '🐨', '🐹'] },
    sparkle: { label: '✨ Sparkle', items: ['✨', '💫', '⭐', '🌟', '🌙', '🌈', '☀️', '⚡', '🔥', '💎', '👑', '🪄'] },
    party: { label: '🎉 Party', items: ['🎉', '🎊', '🎈', '🎂', '🎁', '🥳', '🍾', '🥂', '🎀', '🪩', '🎆', '🎇'] },
    sweet: { label: '🍓 Sweet', items: ['🍓', '🍒', '🍫', '🧁', '🍰', '🍩', '🍭', '🍬', '🍦', '☕', '🍷', '🍕'] },
    faces: { label: '😊 Faces', items: ['😊', '😂', '🥹', '😎', '🤩', '😇', '🥺', '😜', '🤭', '😴', '🤗', '😏'] },
};

/** How many pieces a preview tile shows, by motion -- enough to read, not a blizzard. */
const PREVIEW_DENSITY = { fall: 22, flutter: 22, rise: 18, snow: 40, twinkle: 30, wander: 10, burst: 42, streak: 60 };

/** Preview canvases are drawn at this many device pixels per CSS pixel, at most. */
const PREVIEW_DPR = Math.min(2, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1);

const PREVIEW_FPS = 15;

/**
 * A stub player for the scratch layer that draws previews: it has a clock we
 * set, and nothing to redraw.
 */
function previewPlayer() {
    return { timeMs: 0, overlayTimeMs() { return this.timeMs; }, redraw() {}, addRenderCallback() {}, removeRenderCallback() {} };
}

/** @param {HTMLElement} panel */
export function setupFilterPanel(player) {
    const panel = player.ui.filterPanel;
    if (!panel || !player.videoFilters || !player.decorations) return;
    const $ = sel => panel.querySelector(sel);
    const vf = player.videoFilters;
    const deco = player.decorations;

    const ui = {
        tabs: panel.querySelector('.fx-tabs'),
        setGrid: $('#mb-set-grid'),
        gradeGrid: $('#mb-grade-grid'),
        gradeIntensity: $('#mb-grade-intensity'),
        gradeIntensityValue: $('#mb-grade-intensity-value'),
        finishGrid: $('#mb-finish-grid'),
        fxGrid: $('#mb-fx-grid'),
        artGrid: $('#mb-art-grid'),
        packTabs: $('#mb-pack-tabs'),
        packGrid: $('#mb-sticker-grid'),
        motionGrid: $('#mb-motion-grid'),
        rainGrid: $('#mb-rain-grid'),
        rainCustom: $('#mb-rain-custom'),
        rainStyleGrid: $('#mb-rain-style-grid'),
        density: $('#mb-rain-density'),
        densityValue: $('#mb-density-value'),
        speed: $('#mb-rain-speed'),
        speedValue: $('#mb-rain-speed-value'),
        size: $('#mb-rain-size'),
        sizeValue: $('#mb-rain-size-value'),
        wind: $('#mb-rain-wind'),
        windValue: $('#mb-rain-wind-value'),
        borderGrid: $('#mb-border-grid'),
        caption: $('#mb-caption'),
        captionStyle: $('#mb-caption-style'),
        borderCustom: $('#mb-border-custom'),
        selectedCard: $('#mb-sticker-selected'),
        selectedPreview: $('#mb-selected-preview'),
        selectedTitle: $('#mb-selected-title'),
        selectedHint: $('#mb-selected-hint'),
        stickerSize: $('#mb-sticker-size'),
        stickerSizeValue: $('#mb-sticker-size-value'),
        stickerOpacity: $('#mb-sticker-opacity'),
        stickerOpacityValue: $('#mb-sticker-opacity-value'),
    };

    const view = { tab: 'sets', activeSet: null, pack: 'love', userCaption: '' };

    // --- building ----------------------------------------------------------

    /** A preview tile. `attr` is one of our own data-attribute names. */
    const tile = (attr, key, label, extraClass = '') =>
        html`<button type="button" class="fx-tile${extraClass}" ${trusted(attr)}="${key}" title="${label}">`
        + html`<canvas class="fx-thumb"></canvas><span class="fx-tile-label">${label}</span></button>`;

    /** The first tile of a grid: turn this kind of effect off. */
    const noneTile = (attr, label = 'None') =>
        html`<button type="button" class="fx-tile fx-tile-none" ${trusted(attr)}="none" title="${label}">`
        + html`<span class="fx-thumb fx-none-thumb" aria-hidden="true">∅</span><span class="fx-tile-label">${label}</span></button>`;

    if (ui.setGrid) {
        ui.setGrid.innerHTML = html`<button type="button" class="fx-set-card fx-set-none" data-set="none" title="No set: a plain picture">
                <span class="fx-thumb fx-none-thumb" aria-hidden="true">∅</span>
                <span class="fx-set-name">None</span></button>` + FILTER_SETS.map(s =>
            html`<button type="button" class="fx-set-card" data-set="${s.id}" title="${s.blurb}">
                <canvas class="fx-thumb"></canvas>
                <span class="fx-set-name"><b>${s.emoji}</b> ${s.name}</span>
                <span class="fx-set-blurb">${s.blurb}</span></button>`).join('');
    }
    if (ui.gradeGrid) {
        ui.gradeGrid.innerHTML = noneTile('data-grade', 'Original')
            + Object.entries(GRADES).map(([k, g]) => tile('data-grade', k, g.label)).join('');
        // Each tile shows its grade at full strength, whatever the slider says.
        for (const k of Object.keys(GRADES)) ensureGradeFilter(`jj-grade-${k}-100`, gradeMatrix(k, 100));
    }
    if (ui.fxGrid) {
        const order = ['dreamy', 'noir', 'vaporwave', 'comic', 'psychedelic', 'crt', 'pixelate', 'thermal', 'matrix', 'robot', 'emboss', 'negative'];
        const icons = { dreamy: '✨', noir: '🎬', vaporwave: '🌆', comic: '💥', psychedelic: '🌀', crt: '📺',
            pixelate: '🟦', thermal: '🌡️', matrix: '💚', robot: '🤖', emboss: '🪙', negative: '🔀' };
        ui.fxGrid.innerHTML = noneTile('data-effect') + order.filter(k => vf.effects[k]).map(k =>
            tile('data-effect', k, `${icons[k] || ''} ${vf.effects[k].label}`, ' filter-fx-btn')).join('');
    }
    if (ui.finishGrid) {
        ui.finishGrid.innerHTML = '<button type="button" class="filter-preset-btn" data-finish="none">∅ None</button>'
            + Object.entries(FINISHES).map(([k, f]) =>
            html`<button type="button" class="filter-preset-btn" data-finish="${k}">${f.label}</button>`).join('');
    }
    if (ui.artGrid) {
        ui.artGrid.innerHTML = ART_STICKERS.map(k =>
            html`<button type="button" class="fx-art-btn" data-art="${k}" title="${ART[k].label}">
                <img alt="${ART[k].label}" src="${artPreviewUrl(k, 72)}" draggable="false"></button>`).join('');
    }
    if (ui.packTabs) {
        ui.packTabs.innerHTML = Object.entries(STICKER_PACKS).map(([k, p]) =>
            html`<button type="button" class="fx-pack-tab" data-pack="${k}">${p.label}</button>`).join('');
    }
    const renderPack = () => {
        if (!ui.packGrid) return;
        ui.packGrid.innerHTML = STICKER_PACKS[view.pack].items.map(e =>
            html`<button type="button" class="filter-preset-btn sticker-btn" data-sticker="${e}">${e}</button>`).join('');
    };
    renderPack();
    if (ui.motionGrid) {
        ui.motionGrid.innerHTML = '<button type="button" class="filter-preset-btn" data-motion="none">∅ Still</button>'
            + Object.entries(STICKER_MOTIONS).map(([k, m]) =>
            html`<button type="button" class="filter-preset-btn" data-motion="${k}">${m.label}</button>`).join('');
    }
    if (ui.rainGrid) {
        ui.rainGrid.innerHTML = noneTile('data-rain')
            + Object.entries(RAIN_PRESETS).map(([k, r]) => tile('data-rain', k, r.label)).join('');
    }
    if (ui.rainStyleGrid) {
        ui.rainStyleGrid.innerHTML = '<button type="button" class="filter-preset-btn" data-rain-style="auto">🪄 Auto</button>'
            + Object.entries(RAIN_STYLES).map(([k, s]) =>
                html`<button type="button" class="filter-preset-btn" data-rain-style="${k}">${s.label}</button>`).join('');
    }
    if (ui.borderGrid) {
        ui.borderGrid.innerHTML = noneTile('data-border')
            + Object.entries(BORDER_PRESETS).map(([k, b]) => tile('data-border', k, b.label)).join('');
    }
    if (ui.captionStyle) {
        ui.captionStyle.innerHTML = Object.entries(CAPTION_STYLES).map(([k, c]) =>
            html`<button type="button" class="filter-preset-btn" data-caption-style="${k}">${c.label}</button>`).join('');
    }

    // --- the clean frame the previews are drawn from -----------------------

    /** A 16:9 copy of the frame showing, without effects. */
    const backdrop = document.createElement('canvas');
    backdrop.width = 320;
    backdrop.height = 180;
    const backdropCtx = backdrop.getContext('2d');
    let haveFrame = false;

    const paintFallback = () => {
        // A soft dusk gradient, for when there is no picture to show.
        const g = backdropCtx.createLinearGradient(0, 0, backdrop.width, backdrop.height);
        g.addColorStop(0, '#ffb3c7');
        g.addColorStop(0.5, '#c79bff');
        g.addColorStop(1, '#6a7dff');
        backdropCtx.fillStyle = g;
        backdropCtx.fillRect(0, 0, backdrop.width, backdrop.height);
    };
    paintFallback();

    /** Cover-fit `source` into the backdrop. */
    const takeFrame = (source) => {
        const sw = source.displayWidth || source.videoWidth || source.width;
        const sh = source.displayHeight || source.videoHeight || source.height;
        if (!sw || !sh) return;
        const scale = Math.max(backdrop.width / sw, backdrop.height / sh);
        const w = sw * scale, h = sh * scale;
        try {
            backdropCtx.drawImage(source, (backdrop.width - w) / 2, (backdrop.height - h) / 2, w, h);
            haveFrame = true;
        } catch { /* a frame that is gone already; keep the last one */ }
    };

    /**
     * Ask the player for the next frame it presents, before effects go on.
     * Paused, a redraw presents one straight away.
     */
    const requestFrame = () => new Promise((resolve) => {
        let done = false;
        const finish = () => { if (!done) { done = true; resolve(); } };
        (player.frameSnapshotRequests ||= []).push((source) => { takeFrame(source); finish(); });
        try { player.redraw?.(); } catch { /* nothing to redraw */ }
        // No frame coming (audio only, an embed): fall back to what is on
        // the canvas, or keep the gradient.
        setTimeout(() => {
            if (done) return;
            const reqs = player.frameSnapshotRequests || [];
            reqs.length = 0;
            if (!haveFrame && !vf.canvasMode && player.canvas?.width) takeFrame(player.canvas);
            finish();
        }, 500);
    });

    // --- previews ------------------------------------------------------------

    const scratchPlayer = previewPlayer();
    const scratch = new DecorationLayer(scratchPlayer);

    /** Size a tile's canvas to its box, once it has one. */
    const fit = (canvas) => {
        const w = Math.max(1, Math.round(canvas.clientWidth * PREVIEW_DPR));
        const h = Math.max(1, Math.round(canvas.clientHeight * PREVIEW_DPR));
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        return canvas.getContext('2d');
    };

    const drawBackdrop = (ctx, w, h, filter = 'none') => {
        ctx.filter = filter;
        ctx.drawImage(backdrop, 0, 0, w, h);
        ctx.filter = 'none';
    };

    const drawPixelated = (ctx, w, h) => {
        ctx.imageSmoothingEnabled = false;
        const small = document.createElement('canvas');
        small.width = Math.max(4, Math.round(w / 10));
        small.height = Math.max(4, Math.round(h / 10));
        small.getContext('2d').drawImage(backdrop, 0, 0, small.width, small.height);
        ctx.drawImage(small, 0, 0, w, h);
        ctx.imageSmoothingEnabled = true;
    };

    /** Static: the colour tiles, which only change when the frame does. */
    const drawLookTiles = () => {
        for (const btn of panel.querySelectorAll('.fx-tile[data-grade]')) {
            const c = btn.querySelector('canvas'); if (!c?.clientWidth) continue;
            const ctx = fit(c);
            drawBackdrop(ctx, c.width, c.height, `url(#jj-grade-${btn.dataset.grade}-100)`);
        }
        for (const btn of panel.querySelectorAll('.fx-tile[data-effect]')) {
            const c = btn.querySelector('canvas'); if (!c?.clientWidth) continue;
            const ctx = fit(c);
            const eff = vf.effects[btn.dataset.effect];
            if (eff?.pixelate) { drawPixelated(ctx, c.width, c.height); continue; }
            const filter = eff?.psychedelic ? 'hue-rotate(140deg) saturate(1.8)' : (eff?.css?.join(' ') || 'none');
            drawBackdrop(ctx, c.width, c.height, filter);
            if (eff?.overlay === 'scanlines') {
                ctx.fillStyle = 'rgba(0,0,0,0.25)';
                for (let y = 0; y < c.height; y += 4) ctx.fillRect(0, y + 2, c.width, 2);
            }
        }
    };

    /** Tiles scrolled out of the panel are not drawn: Scenes holds over thirty. */
    const scroller = panel.querySelector('.jellyjump-panel-content');
    const inView = (el, box) => {
        const r = el.getBoundingClientRect();
        return r.bottom > box.top && r.top < box.bottom;
    };
    const canvasFor = (btn, box) => {
        const c = btn.querySelector('canvas');
        return c?.clientWidth && inView(c, box) ? c : null;
    };

    /** Animated: scenes (sets and rain) and frames, at time `t` (ms). */
    const drawSceneTiles = (t) => {
        scratchPlayer.timeMs = t;
        // Docked, the sidebar scrolls rather than the panel: clip to the window too.
        const r = (scroller || panel).getBoundingClientRect();
        const box = { top: Math.max(r.top, 0), bottom: Math.min(r.bottom, globalThis.innerHeight || r.bottom) };
        if (view.tab === 'sets') {
            for (const btn of panel.querySelectorAll('[data-set]')) {
                const c = canvasFor(btn, box); if (!c) continue;
                const set = FILTER_SETS.find(s => s.id === btn.dataset.set);
                const ctx = fit(c);
                drawBackdrop(ctx, c.width, c.height, lookFilter(set.look));
                scratch.applyState({ ...set.scene, density: Math.min(set.scene.density || 0, 40), rainSize: 1.3 });
                scratch.drawInto(c, ctx, t);
            }
            for (const btn of panel.querySelectorAll('[data-rain]')) {
                const c = canvasFor(btn, box); if (!c) continue;
                const key = btn.dataset.rain;
                const style = deco.rainStyle || RAIN_PRESETS[key].style;
                const ctx = fit(c);
                drawBackdrop(ctx, c.width, c.height, 'brightness(0.7)');
                scratch.applyState({ rain: key, density: PREVIEW_DENSITY[style] || 24, rainSize: 1.5,
                    rainStyle: deco.rainStyle, wind: deco.wind, rainSpeed: deco.rainSpeed });
                scratch.drawInto(c, ctx, t);
            }
        } else if (view.tab === 'frames') {
            for (const btn of panel.querySelectorAll('[data-border]')) {
                const c = canvasFor(btn, box); if (!c) continue;
                const ctx = fit(c);
                drawBackdrop(ctx, c.width, c.height);
                scratch.applyState({ border: btn.dataset.border, caption: deco.caption, captionStyle: deco.captionStyle });
                scratch.drawInto(c, ctx, t);
            }
        }
    };

    let raf = 0, lastDraw = 0;
    const isOpen = () => panel.style.display !== 'none';
    const animate = (now) => {
        raf = 0;
        if (!isOpen() || !['sets', 'frames'].includes(view.tab)) return;
        if (now - lastDraw >= 1000 / PREVIEW_FPS) {
            lastDraw = now;
            drawSceneTiles(now);
        }
        raf = requestAnimationFrame(animate);
    };
    const startPreviews = () => {
        if (!isOpen()) return;
        if (view.tab === 'looks') drawLookTiles();
        if (!raf && ['sets', 'frames'].includes(view.tab)) raf = requestAnimationFrame(animate);
    };

    /** Fresh frame, then repaint whichever tiles are showing. */
    const refreshPreviews = () => {
        requestFrame().then(() => { startPreviews(); if (view.tab === 'looks') drawLookTiles(); });
        startPreviews();
    };

    // --- state -> UI ---------------------------------------------------------

    const toggleAll = (selector, attr, isOn) => {
        for (const el of panel.querySelectorAll(selector)) el.classList.toggle('active', isOn(el.dataset[attr]));
    };

    const chipRow = (row, glyphs, kind, active) => {
        if (!row) return;
        // `kind` is 'rain' or 'border', our own word, so it can name an attribute.
        const attr = trusted(kind);
        const chips = glyphs.map(e =>
            html`<button type="button" class="fx-chip" data-remove-${attr}="${e}" title="Remove">${e}<i>×</i></button>`);
        const label = active ? '✓ On' : `▶ ${kind === 'rain' ? 'Rain' : 'Frame'} these`;
        row.innerHTML = glyphs.length
            ? html`${chips}<button type="button" class="filter-preset-btn fx-use-custom${active ? ' active' : ''}" data-use-${attr}>${label}</button>`
            : '<span class="fx-empty">Nothing yet — open the picker below.</span>';
    };

    const pickers = {};

    /** The card at the top of the Stickers tab: the one tapped on the video. */
    let shownSticker = undefined;
    const renderSelected = (sticker) => {
        if (!ui.selectedCard) return;
        ui.selectedCard.classList.toggle('has-selection', !!sticker);
        for (const el of ui.selectedCard.querySelectorAll('.fx-selected-controls button, .fx-selected-controls input')) {
            el.disabled = !sticker;
        }
        if (sticker) {
            ui.stickerSize.value = String(Math.round(sticker.w * 100));
            ui.stickerSizeValue.textContent = `${Math.round(sticker.w * 100)}%`;
            ui.stickerOpacity.value = String(Math.round(sticker.opacity * 100));
            ui.stickerOpacityValue.textContent = `${Math.round(sticker.opacity * 100)}%`;
        }
        // The picture and words only change with the sticker, not per drag.
        if (shownSticker === sticker) return;
        shownSticker = sticker;
        const count = player.stickers?.stickers.length || 0;
        if (!sticker) {
            ui.selectedPreview.innerHTML = '∅';
            ui.selectedTitle.textContent = count ? 'No sticker selected' : 'No stickers yet';
            ui.selectedHint.textContent = count
                ? 'Tap a sticker on the video to give it its own motion, size and opacity.'
                : 'Add one below, then drag it on the video. The corner handle resizes it.';
            return;
        }
        ui.selectedPreview.innerHTML = sticker.kind === 'emoji' ? String(html`${sticker.value}`)
            : sticker.kind === 'art' ? String(html`<img alt="" src="${artPreviewUrl(sticker.value, 72)}">`)
                : '🖼️';
        ui.selectedTitle.textContent = 'Selected sticker';
        ui.selectedHint.textContent = 'Drag it on the video to move it. Its settings below are its own.';
    };
    if (player.stickers) player.stickers.onChange = () => refresh();

    const refresh = () => {
        const st = vf.getState();
        // "none" is on exactly when nothing of its kind is.
        const is = (current) => k => (k === 'none' ? !current : k === current);
        toggleAll('[data-set]', 'set', is(view.activeSet));
        toggleAll('[data-grade]', 'grade', is(st.grade));
        toggleAll('[data-effect]', 'effect', is(st.effect));
        toggleAll('[data-finish]', 'finish', k => (k === 'none' ? deco.finishes.size === 0 : deco.finishes.has(k)));
        toggleAll('[data-rain]', 'rain', is(deco.rain));
        toggleAll('[data-rain-style]', 'rainStyle', k => k === (deco.rainStyle || 'auto'));
        toggleAll('[data-border]', 'border', is(deco.border));
        toggleAll('[data-caption-style]', 'captionStyle', k => k === deco.captionStyle);
        toggleAll('[data-pack]', 'pack', k => k === view.pack);
        const selected = player.stickers?.selected?.() ?? null;
        toggleAll('[data-motion]', 'motion', is(selected?.motion));
        renderSelected(selected);

        if (ui.gradeIntensity) {
            ui.gradeIntensity.value = String(st.gradeIntensity);
            ui.gradeIntensity.disabled = !st.grade;
            ui.gradeIntensityValue.textContent = `${st.gradeIntensity}%`;
        }
        if (ui.density) { ui.density.value = String(deco.density); ui.densityValue.textContent = String(deco.density); }
        if (ui.speed) { ui.speed.value = String(Math.round(deco.rainSpeed * 100)); ui.speedValue.textContent = `${deco.rainSpeed.toFixed(1)}×`; }
        if (ui.size) { ui.size.value = String(Math.round(deco.rainSize * 100)); ui.sizeValue.textContent = `${deco.rainSize.toFixed(1)}×`; }
        if (ui.wind) {
            ui.wind.value = String(Math.round(deco.wind * 100));
            const pct = Math.round(Math.abs(deco.wind) * 100);
            ui.windValue.textContent = pct < 3 ? 'calm' : `${deco.wind < 0 ? '←' : '→'} ${pct}%`;
        }
        if (ui.caption && document.activeElement !== ui.caption) ui.caption.value = deco.caption;

        chipRow(ui.rainCustom, deco.customRain, 'rain', deco.rain === 'custom');
        chipRow(ui.borderCustom, deco.customBorder, 'border', deco.border === 'custom');
        pickers.rain?.refreshSelection();
        pickers.border?.refreshSelection();

        // A dot on each tab that has something switched on, so nothing is
        // left on by accident in a tab you are not looking at.
        const on = {
            sets: !!view.activeSet || !!deco.rain,
            looks: vf.isActive() || deco.finishes.size > 0,
            stickers: (player.stickers?.stickers.length || 0) > 0,
            frames: !!deco.border || !!deco.caption.trim(),
        };
        for (const btn of panel.querySelectorAll('.fx-tab')) btn.classList.toggle('has-effect', !!on[btn.dataset.tab]);
        updatePlayerFiltersButtonState(player);
    };

    /** Something was changed by hand, so whatever set was applied is no longer what is showing. */
    const touched = () => { view.activeSet = null; };

    // --- UI -> state ---------------------------------------------------------

    const showTab = (name) => {
        view.tab = name;
        for (const btn of panel.querySelectorAll('.fx-tab')) {
            const on = btn.dataset.tab === name;
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-selected', String(on));
        }
        for (const pane of panel.querySelectorAll('.fx-pane')) pane.hidden = pane.dataset.pane !== name;
        panel.querySelector('.jellyjump-panel-content')?.scrollTo?.({ top: 0 });
        // Pickers are built on first sight: the emoji data loads then.
        if (name === 'stickers' && !pickers.sticker) {
            pickers.sticker = new EmojiPicker($('#mb-sticker-picker'), {
                onPick: e => { player.stickers?.addEmoji(e); refresh(); },
            });
        }
        startPreviews();
    };

    const ensureCustomPicker = (kind) => {
        if (pickers[kind]) return;
        const mount = $(kind === 'rain' ? '#mb-rain-picker' : '#mb-border-picker');
        if (!mount) return;
        const list = () => (kind === 'rain' ? deco.customRain : deco.customBorder);
        pickers[kind] = new EmojiPicker(mount, {
            isSelected: e => list().includes(e),
            placeholder: kind === 'rain' ? 'Search… try "kiss", "cat", "pizza"' : 'Search… try "rose", "star"',
            onPick: (e) => {
                const cur = list();
                let next;
                if (cur.includes(e)) next = cur.filter(x => x !== e);
                else if (cur.length >= MAX_CUSTOM_GLYPHS) {
                    Toast.show(`Up to ${MAX_CUSTOM_GLYPHS} — tap one above to remove it first.`, 2500);
                    return;
                } else next = [...cur, e];
                touched();
                if (kind === 'rain') {
                    deco.setCustomRain(next);
                    // Picking is choosing: show it straight away.
                    if (next.length) deco.setRain('custom');
                } else {
                    deco.setCustomBorder(next);
                    if (next.length) deco.setBorder('custom');
                }
                refresh();
            },
        });
    };
    for (const details of panel.querySelectorAll('.fx-details')) {
        details.addEventListener('toggle', () => {
            if (!details.open) return;
            if (details.querySelector('#mb-rain-picker')) ensureCustomPicker('rain');
            if (details.querySelector('#mb-border-picker')) ensureCustomPicker('border');
        });
    }

    // One delegated listener for every button in the panel.
    panel.addEventListener('click', (event) => {
        const btn = /** @type {HTMLElement} */ (event.target).closest('button');
        if (!btn || !panel.contains(btn)) return;
        const d = btn.dataset;

        if (d.tab) { showTab(d.tab); return; }

        if (d.set) {
            const set = FILTER_SETS.find(s => s.id === d.set);
            const keepCaption = view.userCaption.trim() ? view.userCaption : '';
            if (view.activeSet === d.set || d.set === 'none') { clearFilterSet(player, { keepCaption }); view.activeSet = null; }
            else if (set) { applyFilterSet(player, set, { keepCaption }); view.activeSet = d.set; }
            syncPlayerFilterSliders(player);
        } else if (d.grade) {
            touched(); vf.setGrade(d.grade === 'none' ? null : d.grade);
        } else if (d.effect) {
            touched();
            if (d.effect !== 'none') vf.applyEffect(d.effect);
            else if (vf.effect) vf.applyEffect(vf.effect);   // applying the current one clears it
        } else if (d.preset) {
            touched();
            vf.applyPreset(d.preset);
            if (d.preset === 'reset') { vf.setBlur(0); vf.setInvert(0); }
            syncPlayerFilterSliders(player);
        } else if (d.finish) {
            touched();
            if (d.finish === 'none') for (const f of [...deco.finishes]) deco.setFinish(f, false);
            else deco.setFinish(d.finish);
        } else if (d.art) {
            player.stickers?.addArt(d.art);
        } else if (d.pack) {
            view.pack = d.pack; renderPack();
        } else if (d.sticker) {
            player.stickers?.addEmoji(d.sticker);
        } else if (d.motion) {
            player.stickers?.setMotion(d.motion);
        } else if (d.rain) {
            touched(); deco.setRain(deco.rain === d.rain || d.rain === 'none' ? null : d.rain);
        } else if (d.rainStyle) {
            touched(); deco.setRainStyle(d.rainStyle === 'auto' ? null : d.rainStyle);
        } else if (d.border) {
            touched(); deco.setBorder(deco.border === d.border || d.border === 'none' ? null : d.border);
        } else if ('captionClear' in d) {
            view.userCaption = '';
            if (ui.caption) ui.caption.value = '';
            deco.setCaption('');
        } else if (d.stickerAction) {
            const st = player.stickers;
            if (d.stickerAction === 'duplicate') st?.duplicateSelected();
            else if (d.stickerAction === 'delete') st?.removeSelected();
            else st?.select(null);
        } else if (d.captionStyle) {
            deco.setCaption(deco.caption, d.captionStyle);
        } else if ('useRain' in d) {
            touched(); deco.setRain(deco.rain === 'custom' ? null : 'custom');
        } else if ('useBorder' in d) {
            touched(); deco.setBorder(deco.border === 'custom' ? null : 'custom');
        } else if (d.removeRain) {
            deco.setCustomRain(deco.customRain.filter(e => e !== d.removeRain));
        } else if (d.removeBorder) {
            deco.setCustomBorder(deco.customBorder.filter(e => e !== d.removeBorder));
        } else if (btn.id === 'mb-reset-filters-btn') {
            vf.reset();
            deco.applyState({ customRain: deco.customRain, customBorder: deco.customBorder });
            player.stickers?.clear();
            view.activeSet = null;
            view.userCaption = '';
            if (ui.caption) ui.caption.value = '';
            syncPlayerFilterSliders(player);
        } else {
            return;
        }
        // Drop focus after a click so the player's keyboard shortcuts work.
        if (!btn.closest('.emoji-picker')) btn.blur();
        refresh();
    });

    const slider = (el, apply) => el?.addEventListener('input', () => { apply(Number(el.value)); refresh(); });
    slider(ui.gradeIntensity, v => vf.setGradeIntensity(v));
    slider(ui.density, v => deco.setDensity(v));
    slider(ui.speed, v => deco.setRainSpeed(v / 100));
    slider(ui.size, v => deco.setRainSize(v / 100));
    slider(ui.wind, v => deco.setWind(Math.abs(v) < 4 ? 0 : v / 100));
    slider(ui.stickerSize, v => player.stickers?.updateSelected({ w: v / 100 }));
    slider(ui.stickerOpacity, v => player.stickers?.updateSelected({ opacity: v / 100 }));
    for (const el of panel.querySelectorAll('input[type="range"]')) {
        el.addEventListener('pointerup', () => el.blur());
    }

    if (ui.caption) {
        ui.caption.addEventListener('input', () => {
            view.userCaption = ui.caption.value;
            deco.setCaption(ui.caption.value);
            refresh();
        });
        ui.caption.addEventListener('keydown', (e) => {
            e.stopPropagation();   // typing a space must not pause the video
            if (e.key === 'Enter') ui.caption.blur();
        });
    }

    // The panel's own open/close goes through PlayerPanels; watch for it
    // rather than reach into it, and take a fresh frame each time it opens.
    new MutationObserver(() => {
        if (isOpen()) { refresh(); refreshPreviews(); }
    }).observe(panel, { attributes: true, attributeFilter: ['style'] });

    // Tiles have no size until their tab is laid out; draw once they do.
    if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => startPreviews());
        for (const grid of [ui.setGrid, ui.gradeGrid, ui.fxGrid, ui.rainGrid, ui.borderGrid]) if (grid) ro.observe(grid);
    }

    showTab('sets');
    refresh();
    return { refresh };
}
