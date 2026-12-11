/**
 * FilterPanel - the effects panel ("Magic Studio"): rain, colour grades,
 * props on faces, stickers and frames. No ready-made scenes: each piece is chosen on its
 * own, so people combine them however they like.
 *
 * The previews are drawn from the video itself: a clean copy of the frame
 * showing (taken before any effect is baked onto it), run through each look,
 * and each frame by the very same code the player uses. What a tile shows
 * is what tapping it does. The frame tiles animate while their tab is open,
 * a dozen-odd times a second, and stop the moment it is not -- nothing runs
 * while the panel is shut. Rain needs no tiles: picking a piece shows it on
 * the video straight away.
 *
 * This module only wires controls to VideoFilters, DecorationLayer and
 * StickerLayer. It holds no effect state of its own beyond what is selected
 * in the UI, so the panel can be closed, reopened or rebuilt at any time.
 */
import { DecorationLayer, RAIN_STYLES, SPRINKLE_VIBES, SPRINKLE_VIBE_PACKS, BORDER_PRESETS, BORDER_PACKS, FINISHES, CAPTION_STYLES, MAX_CUSTOM_GLYPHS,
    autoRainStyle, glyphName } from './DecorationLayer.js';
import { STICKER_MOTIONS } from './StickerLayer.js';
import { DESIGNER_PACKS, STICKER_ART, ART, SPRINKLE_ART_PACKS, artPreviewUrl } from './DecorationArt.js';
import { onEffectImage } from '../../shared/utils/EffectImages.js';
import { GRADES, SIGNATURE_LOOKS, SIGNATURE_LOOK_PACKS, CREATIVE_FX_PACKS, ensureGradeFilter, gradeMatrix, gradeCurve } from './VideoFilters.js';
import { EmojiPicker, emojiHtml, fallBackToGlyphs } from './EmojiPicker.js';
import { emojiKey, getEmojiStyle, isEmojiStyleReady, onEmojiImage } from '../../shared/utils/EmojiImages.js';
import { FACE_PROPS, FACE_PRESETS, FACE_STYLE_PACKS, FACE_SLOTS, propPreviewUrl } from './FaceArt.js';
import { syncPlayerFilterSliders, updatePlayerFiltersButtonState } from './PlayerPanels.js';
import { setupEffectsTimelineView } from './EffectsTimelineView.js';
import { formatTime } from '../../shared/utils/mediaUtils.js';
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
    const timeline = player.effectsTimeline;
    const useTimeline = () => !!timeline?.isEnabled();
    const noteEnded = (res) => {
        if (res === 'ended') Toast.show(`Ended at ${formatTime(timeline.now())}`, 1500);
    };

    const ui = {
        tabs: panel.querySelector('.fx-tabs'),
        signatureTabs: $('#mb-signature-tabs'),
        signatureGrid: $('#mb-signature-grid'),
        compareBtn: $('#mb-look-compare'),
        gradeGrid: $('#mb-grade-grid'),
        gradeIntensity: $('#mb-grade-intensity'),
        gradeIntensityValue: $('#mb-grade-intensity-value'),
        temperature: $('#mb-filter-temperature'),
        temperatureValue: $('#mb-temperature-value'),
        finishGrid: $('#mb-finish-grid'),
        fxTabs: $('#mb-fx-tabs'),
        fxGrid: $('#mb-fx-grid'),
        pixelateGroup: $('#mb-pixelate-group'),
        pixelateSize: $('#mb-pixelate-size'),
        pixelateSizeValue: $('#mb-pixelate-size-value'),
        designerTabs: $('#mb-designer-tabs'),
        artGrid: $('#mb-art-grid'),
        packTabs: $('#mb-pack-tabs'),
        packGrid: $('#mb-sticker-grid'),
        motionGrid: $('#mb-motion-grid'),
        rainVibeTabs: $('#mb-rain-vibe-tabs'),
        rainVibeGrid: $('#mb-rain-vibe-grid'),
        rainArtTabs: $('#mb-rain-art-tabs'),
        rainArtGrid: $('#mb-rain-art-grid'),
        faceStyleTabs: $('#mb-face-style-tabs'),
        facePresets: $('#mb-face-presets'),
        faceSlots: $('#mb-face-slots'),
        faceStatus: $('#mb-face-status'),
        faceOffsetY: $('#mb-face-offset-y'),
        faceOffsetYValue: $('#mb-face-offset-y-value'),
        faceScale: $('#mb-face-scale'),
        faceScaleValue: $('#mb-face-scale-value'),
        faceEyeY: $('#mb-face-eye-y'),
        faceEyeYValue: $('#mb-face-eye-y-value'),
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
        borderTabs: $('#mb-border-tabs'),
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

    const view = {
        tab: 'rain', signaturePack: 'art', fxPack: 'art', borderPack: 'art',
        rainVibePack: 'styles', rainArtPack: 'styles', faceStylePack: 'styles',
        designerPack: 'cartoon', pack: 'love', userCaption: '', activeVibe: null, activeLook: null,
    };

    // --- building ----------------------------------------------------------

    /** A preview tile. `attr` is one of our own data-attribute names. */
    const tile = (attr, key, label, extraClass = '') =>
        html`<button type="button" class="fx-tile${extraClass}" ${trusted(attr)}="${key}" title="${label}">`
        + html`<canvas class="fx-thumb"></canvas><span class="fx-tile-label">${label}</span></button>`;

    /** The first tile of a grid: turn this kind of effect off. */
    const noneTile = (attr, label = 'None') =>
        html`<button type="button" class="fx-tile fx-tile-none" ${trusted(attr)}="none" title="${label}">`
        + html`<span class="fx-thumb fx-none-thumb" aria-hidden="true">∅</span><span class="fx-tile-label">${label}</span></button>`;

    if (ui.signatureTabs) {
        ui.signatureTabs.innerHTML = Object.entries(SIGNATURE_LOOK_PACKS).map(([k, p]) =>
            html`<button type="button" class="fx-pack-tab" data-signature-pack="${k}">${p.label}</button>`).join('');
    }
    const renderSignaturePack = () => {
        if (!ui.signatureGrid) return;
        const items = SIGNATURE_LOOK_PACKS[view.signaturePack]?.items || Object.keys(SIGNATURE_LOOKS);
        ui.signatureGrid.innerHTML = items.filter(k => SIGNATURE_LOOKS[k]).map(k =>
            html`<button type="button" class="filter-preset-btn" data-signature-look="${k}">${SIGNATURE_LOOKS[k].label}</button>`).join('');
    };
    renderSignaturePack();
    if (ui.gradeGrid) {
        ui.gradeGrid.innerHTML = noneTile('data-grade', 'Original')
            + Object.entries(GRADES).map(([k, g]) => tile('data-grade', k, g.label)).join('');
        // Each tile shows its full 2-stage film LUT (matrix + curve) at 100%.
        for (const k of Object.keys(GRADES)) {
            ensureGradeFilter(`jj-grade-${k}-100`, gradeMatrix(k, 100), gradeCurve(k, 100));
        }
    }
    if (ui.fxTabs) {
        ui.fxTabs.innerHTML = Object.entries(CREATIVE_FX_PACKS).map(([k, p]) =>
            html`<button type="button" class="fx-pack-tab" data-fx-pack="${k}">${p.label}</button>`).join('');
    }
    const renderFxPack = () => {
        if (!ui.fxGrid) return;
        const items = CREATIVE_FX_PACKS[view.fxPack]?.items || [];
        ui.fxGrid.innerHTML = noneTile('data-effect') + items.filter(k => vf.effects[k]).map(k =>
            tile('data-effect', k, `${vf.effects[k].icon || ''} ${vf.effects[k].label}`, ' filter-fx-btn')).join('');
    };
    renderFxPack();
    if (ui.finishGrid) {
        ui.finishGrid.innerHTML = '<button type="button" class="filter-preset-btn" data-finish="none">∅ None</button>'
            + Object.entries(FINISHES).map(([k, f]) =>
            html`<button type="button" class="filter-preset-btn" data-finish="${k}">${f.label}</button>`).join('');
    }
    if (ui.designerTabs) {
        ui.designerTabs.innerHTML = Object.entries(DESIGNER_PACKS).map(([k, p]) =>
            html`<button type="button" class="fx-pack-tab" data-designer-pack="${k}">${p.label}</button>`).join('');
    }
    const renderDesignerPack = () => {
        if (!ui.artGrid) return;
        const items = DESIGNER_PACKS[view.designerPack]?.items || [];
        ui.artGrid.innerHTML = items.map(k =>
            html`<button type="button" class="fx-art-btn fx-designer-btn" data-art="${k}" title="${STICKER_ART[k].label}">
                <img alt="${STICKER_ART[k].label}" src="${artPreviewUrl(k)}" loading="lazy" draggable="false">
                <span class="fx-designer-label">${STICKER_ART[k].label}</span></button>`).join('');
    };
    renderDesignerPack();
    if (ui.rainVibeTabs) {
        ui.rainVibeTabs.innerHTML = Object.entries(SPRINKLE_VIBE_PACKS).map(([k, p]) =>
            html`<button type="button" class="fx-pack-tab" data-rain-vibe-pack="${k}">${p.label}</button>`).join('');
    }
    const renderRainVibePack = () => {
        if (!ui.rainVibeGrid) return;
        const items = SPRINKLE_VIBE_PACKS[view.rainVibePack]?.items || Object.keys(SPRINKLE_VIBES);
        ui.rainVibeGrid.innerHTML = items.filter(k => SPRINKLE_VIBES[k]).map(k =>
            html`<button type="button" class="filter-preset-btn" data-rain-vibe="${k}">${SPRINKLE_VIBES[k].label}</button>`).join('');
    };
    renderRainVibePack();
    if (ui.packTabs) {
        ui.packTabs.innerHTML = Object.entries(STICKER_PACKS).map(([k, p]) =>
            html`<button type="button" class="fx-pack-tab" data-pack="${k}">${p.label}</button>`).join('');
    }
    const renderPack = () => {
        if (!ui.packGrid) return;
        ui.packGrid.innerHTML = STICKER_PACKS[view.pack].items.map(e =>
            // In the set the pickers show, like any other pick.
            html`<button type="button" class="filter-preset-btn sticker-btn" data-sticker="${emojiKey(e, getEmojiStyle())}">${emojiHtml(emojiKey(e, getEmojiStyle()), 22)}</button>`).join('');
    };
    renderPack();
    if (ui.motionGrid) {
        ui.motionGrid.innerHTML = '<button type="button" class="filter-preset-btn" data-motion="none">∅ Still</button>'
            + Object.entries(STICKER_MOTIONS).map(([k, m]) =>
            html`<button type="button" class="filter-preset-btn" data-motion="${k}">${m.label}</button>`).join('');
    }
    if (ui.rainArtTabs) {
        ui.rainArtTabs.innerHTML = Object.entries(SPRINKLE_ART_PACKS).map(([k, p]) =>
            html`<button type="button" class="fx-pack-tab" data-rain-art-pack="${k}">${p.label}</button>`).join('');
    }
    const renderRainArtPack = () => {
        if (!ui.rainArtGrid) return;
        const items = SPRINKLE_ART_PACKS[view.rainArtPack]?.items || Object.keys(ART);
        ui.rainArtGrid.innerHTML = items.filter(k => ART[k]).map(k =>
            html`<button type="button" class="fx-art-btn" data-rain-glyph="${k}" title="${ART[k].label}">
                <img alt="${ART[k].label}" src="${artPreviewUrl(k)}" loading="lazy" draggable="false"></button>`).join('');
    };
    renderRainArtPack();
    if (ui.faceStyleTabs) {
        ui.faceStyleTabs.innerHTML = Object.entries(FACE_STYLE_PACKS).map(([k, p]) =>
            html`<button type="button" class="fx-pack-tab" data-face-style-pack="${k}">${p.label}</button>`).join('');
    }
    /** The studio & style AR face presets and props for the active style pack. */
    const renderFaceGrid = () => {
        const pack = FACE_STYLE_PACKS[view.faceStylePack];
        if (ui.facePresets) {
            const keys = pack?.presets || Object.keys(FACE_PRESETS);
            ui.facePresets.innerHTML = keys.filter(k => FACE_PRESETS[k]).map(k =>
                html`<button type="button" class="filter-preset-btn" data-face-preset="${k}">${FACE_PRESETS[k].label}</button>`).join('');
        }
        if (!ui.faceSlots) return;
        ui.faceSlots.innerHTML = Object.entries(FACE_SLOTS).map(([slot, s]) => {
            const none = html`<button type="button" class="fx-face-btn" data-face-slot="${slot}" data-face-prop="none" title="None">
                <span class="fx-face-none" aria-hidden="true">∅</span><span>None</span></button>`;
            const keys = pack?.props?.[slot] || Object.keys(FACE_PROPS).filter(k => FACE_PROPS[k].slot === slot);
            const props = keys.filter(k => FACE_PROPS[k]?.slot === slot).map(k => {
                const p = FACE_PROPS[k];
                return html`<button type="button" class="fx-face-btn" data-face-slot="${slot}" data-face-prop="${k}" title="${p.label}">
                    <img alt="" src="${propPreviewUrl(p.icon)}" loading="lazy" draggable="false"><span>${p.label}</span></button>`;
            });
            return String(html`<span class="filter-presets-label">${s.label}</span><div class="fx-face-grid">${none}${props}</div>`);
        }).join('');
    };
    renderFaceGrid();
    if (ui.rainStyleGrid) {
        ui.rainStyleGrid.innerHTML = '<button type="button" class="filter-preset-btn" data-rain-style="auto">🪄 Auto</button>'
            + Object.entries(RAIN_STYLES).map(([k, s]) =>
                html`<button type="button" class="filter-preset-btn" data-rain-style="${k}">${s.label}</button>`).join('');
    }
    if (ui.borderTabs) {
        ui.borderTabs.innerHTML = Object.entries(BORDER_PACKS).map(([k, p]) =>
            html`<button type="button" class="fx-pack-tab" data-border-pack="${k}">${p.label}</button>`).join('');
    }
    const renderBorderPack = () => {
        if (!ui.borderGrid) return;
        const items = BORDER_PACKS[view.borderPack]?.items || Object.keys(BORDER_PRESETS);
        ui.borderGrid.innerHTML = noneTile('data-border')
            + items.filter(k => BORDER_PRESETS[k]).map(k => tile('data-border', k, BORDER_PRESETS[k].label)).join('');
    };
    renderBorderPack();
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

    /** Tiles scrolled out of the panel are not drawn. */
    const scroller = panel.querySelector('.jellyjump-panel-content');
    const inView = (el, box) => {
        const r = el.getBoundingClientRect();
        return r.bottom > box.top && r.top < box.bottom;
    };
    const canvasFor = (btn, box) => {
        const c = btn.querySelector('canvas');
        return c?.clientWidth && inView(c, box) ? c : null;
    };

    /** Animated: the frames, at time `t` (ms). */
    const drawFrameTiles = (t) => {
        scratchPlayer.timeMs = t;
        // Docked, the sidebar scrolls rather than the panel: clip to the window too.
        const r = (scroller || panel).getBoundingClientRect();
        const box = { top: Math.max(r.top, 0), bottom: Math.min(r.bottom, globalThis.innerHeight || r.bottom) };
        for (const btn of panel.querySelectorAll('[data-border]')) {
            const c = canvasFor(btn, box); if (!c) continue;
            const ctx = fit(c);
            drawBackdrop(ctx, c.width, c.height);
            scratch.applyState({ border: btn.dataset.border, caption: deco.caption, captionStyle: deco.captionStyle });
            scratch.drawInto(c, ctx, t);
        }
    };

    let raf = 0, lastDraw = 0;
    const isOpen = () => panel.style.display !== 'none';
    const animate = (now) => {
        raf = 0;
        if (!isOpen() || view.tab !== 'frames') return;
        if (now - lastDraw >= 1000 / PREVIEW_FPS) {
            lastDraw = now;
            drawFrameTiles(now);
        }
        raf = requestAnimationFrame(animate);
    };
    const startPreviews = () => {
        if (!isOpen()) return;
        if (view.tab === 'looks') drawLookTiles();
        if (!raf && view.tab === 'frames') raf = requestAnimationFrame(animate);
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
        // `kind` is our own word, so it can name an attribute.
        const attr = trusted(kind);
        const chips = glyphs.map(e =>
            html`<button type="button" class="fx-chip" data-remove-${attr}="${e}" title="Remove">${emojiHtml(e, 20)}<i>×</i></button>`);
        const label = active ? '✓ On' : '▶ Frame these';
        row.innerHTML = glyphs.length
            ? html`${chips}<button type="button" class="filter-preset-btn fx-use-custom${active ? ' active' : ''}" data-use-${attr}>${label}</button>`
            : '<span class="fx-empty">Nothing yet — open the picker below.</span>';
    };

    const pickers = {};

    /** The rain mix: None first, then each piece, tapped to take it out. */
    const renderRainMix = () => {
        if (!ui.rainCustom) return;
        const glyph = e => (e.startsWith('@')
            ? html`<img alt="${glyphName(e)}" src="${artPreviewUrl(e, 48)}" draggable="false">`
            : emojiHtml(e, 20));
        const none = html`<button type="button" class="filter-preset-btn${deco.rain ? '' : ' active'}" data-rain-none>∅ None</button>`;
        const chips = deco.customRain.map(e =>
            html`<button type="button" class="fx-chip" data-rain-glyph="${e}" title="Take out ${glyphName(e)}">${glyph(e)}<i>×</i></button>`);
        ui.rainCustom.innerHTML = String(html`${none}${chips}`)
            + (chips.length ? '' : '<span class="fx-empty">Nothing yet. Tap a special or any emoji below.</span>');
    };

    /** In the mix, out of it. Picking is choosing: it rains straight away. */
    const toggleRainGlyph = (e) => {
        view.activeVibe = null;
        const cur = deco.customRain;
        let next;
        if (cur.includes(e)) {
            next = cur.filter(x => x !== e);
        } else if (cur.length >= MAX_CUSTOM_GLYPHS) {
            Toast.show(`Up to ${MAX_CUSTOM_GLYPHS}. Tap one in "Sprinkling now" to take it out first.`, 2500);
            return;
        } else {
            next = [...cur, e];
        }
        if (useTimeline()) {
            if (!next.length) {
                noteEnded(timeline.endRain());
            } else {
                timeline.setRain({
                    rain: 'custom',
                    customRain: next,
                    rainStyle: deco.rainStyle,
                    density: deco.density,
                    rainSpeed: deco.rainSpeed,
                    rainSize: deco.rainSize,
                    wind: deco.wind,
                    vibe: null,
                }, timeline.now(), { updateInPlace: deco.rain === 'custom' });
            }
            return;
        }
        deco.setCustomRain(next);
        deco.setRain(deco.customRain.length ? 'custom' : null);
    };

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
        ui.selectedPreview.innerHTML = sticker.kind === 'emoji' ? String(emojiHtml(sticker.value, 36))
            : sticker.kind === 'art' ? String(html`<img alt="" src="${artPreviewUrl(sticker.value, 72)}">`)
                : '🖼️';
        ui.selectedTitle.textContent = 'Selected sticker';
        ui.selectedHint.textContent = 'Drag it on the video to move it. Its settings below are its own.';
    };
    if (player.stickers) {
        player.stickers.onChange = () => refresh();
        player.stickers.onBeforeRemove = (sticker) => {
            if (!useTimeline()) return false;
            const res = timeline.endOrRemoveSticker(sticker.id);
            if (res === 'ended') {
                noteEnded('ended');
                refresh();
                return true;
            }
            return false;
        };
    }

    /** One steady status slot under the Face tab: loading, looking, or how many faces. */
    const renderFaceStatus = () => {
        const faces = player.faces;
        if (!ui.faceStatus || !faces) return;
        let text = 'Pick a preset or mix props below — they follow every face in the video.';
        let tone = '';
        if (player.capabilities && !player.capabilities.canvasFrames) {
            text = 'Face props cannot see inside an embedded video like YouTube.';
            tone = 'is-warn';
        } else if (faces.isActive()) {
            if (faces.status === 'loading') {
                text = 'Getting the face finder ready… (first time only)';
                tone = 'is-busy';
            } else if (faces.status === 'failed') {
                text = 'Face finding could not start on this device.';
                tone = 'is-warn';
            } else if (faces.facesFound > 0) {
                text = `✓ Following ${faces.facesFound} face${faces.facesFound === 1 ? '' : 's'}`;
                tone = 'is-busy';
            } else if (faces.status === 'ready') {
                text = 'Looking for a face in this frame…';
            }
        }
        ui.faceStatus.textContent = text;
        ui.faceStatus.classList.toggle('is-busy', tone === 'is-busy');
        ui.faceStatus.classList.toggle('is-warn', tone === 'is-warn');
    };
    if (player.faces) player.faces.onStatus = () => { renderFaceStatus(); refresh(); };

    const resetAllEffects = () => {
        view.activeVibe = null;
        view.activeLook = null;
        view.userCaption = '';
        if (ui.caption) ui.caption.value = '';
        if (timeline) {
            timeline.clear();
        } else {
            vf.reset();
            deco.applyState({ customRain: [], customBorder: deco.customBorder });
            player.stickers?.clear();
            player.faces?.clear();
        }
        syncPlayerFilterSliders(player);
        refresh();
    };

    const timelineView = setupEffectsTimelineView(player, panel, {
        onReset: resetAllEffects,
        onEntriesChanged: () => {
            syncPlayerFilterSliders(player);
            refresh();
        },
    });

    const refresh = () => {
        if (timeline?.hasEntries()) {
            view.activeLook = timeline.activeLook;
            view.activeVibe = timeline.activeVibe;
        }
        const st = vf.getState();
        // "none" is on exactly when nothing of its kind is.
        const is = (current) => k => (k === 'none' ? !current : k === current);
        const lookActive = vf.isActive() || deco.finishes.size > 0;
        toggleAll('[data-signature-look]', 'signatureLook', k => lookActive && k === view.activeLook);
        toggleAll('[data-grade]', 'grade', is(st.grade));
        toggleAll('[data-effect]', 'effect', is(st.effect));
        toggleAll('[data-finish]', 'finish', k => (k === 'none' ? deco.finishes.size === 0 : deco.finishes.has(k)));
        if (ui.compareBtn) ui.compareBtn.disabled = !lookActive;
        toggleAll('[data-rain-vibe]', 'rainVibe', k => !!deco.rain && k === view.activeVibe);
        toggleAll('.fx-art-btn[data-rain-glyph]', 'rainGlyph', k => deco.rain === 'custom' && deco.customRain.includes(k));
        toggleAll('[data-rain-style]', 'rainStyle', k => k === (deco.rainStyle || 'auto'));
        // On Auto, a dashed outline shows the motion it chose for this mix.
        const autoPick = !deco.rainStyle && deco.customRain.length ? autoRainStyle(deco.customRain) : null;
        for (const el of panel.querySelectorAll('[data-rain-style]')) {
            el.classList.toggle('fx-auto-pick', el.dataset.rainStyle === autoPick);
        }
        toggleAll('[data-border]', 'border', is(deco.border));
        toggleAll('[data-face-preset]', 'facePreset', k => {
            const fp = FACE_PRESETS[k];
            const cur = player.faces?.props;
            return !!(fp && cur && cur.head === fp.head && cur.eyes === fp.eyes && cur.face === fp.face);
        });
        for (const el of panel.querySelectorAll('[data-face-prop]')) {
            const current = player.faces?.props[/** @type {'head'|'eyes'|'face'} */ (el.dataset.faceSlot)] ?? null;
            el.classList.toggle('active', el.dataset.faceProp === 'none' ? !current : el.dataset.faceProp === current);
        }
        toggleAll('[data-caption-style]', 'captionStyle', k => k === deco.captionStyle);
        toggleAll('[data-signature-pack]', 'signaturePack', k => k === view.signaturePack);
        toggleAll('[data-fx-pack]', 'fxPack', k => k === view.fxPack);
        toggleAll('[data-border-pack]', 'borderPack', k => k === view.borderPack);
        toggleAll('[data-rain-vibe-pack]', 'rainVibePack', k => k === view.rainVibePack);
        toggleAll('[data-rain-art-pack]', 'rainArtPack', k => k === view.rainArtPack);
        toggleAll('[data-face-style-pack]', 'faceStylePack', k => k === view.faceStylePack);
        for (const el of panel.querySelectorAll('[data-signature-pack]')) {
            const items = SIGNATURE_LOOK_PACKS[el.dataset.signaturePack]?.items || [];
            el.classList.toggle('has-effect', !!(lookActive && view.activeLook && items.includes(view.activeLook)));
        }
        for (const el of panel.querySelectorAll('[data-fx-pack]')) {
            const items = CREATIVE_FX_PACKS[el.dataset.fxPack]?.items || [];
            el.classList.toggle('has-effect', !!(st.effect && items.includes(st.effect)));
        }
        for (const el of panel.querySelectorAll('[data-border-pack]')) {
            const items = BORDER_PACKS[el.dataset.borderPack]?.items || [];
            el.classList.toggle('has-effect', !!(deco.border && items.includes(deco.border)));
        }
        for (const el of panel.querySelectorAll('[data-rain-vibe-pack]')) {
            const items = SPRINKLE_VIBE_PACKS[el.dataset.rainVibePack]?.items || [];
            el.classList.toggle('has-effect', !!(deco.rain && view.activeVibe && items.includes(view.activeVibe)));
        }
        for (const el of panel.querySelectorAll('[data-rain-art-pack]')) {
            const items = SPRINKLE_ART_PACKS[el.dataset.rainArtPack]?.items || [];
            el.classList.toggle('has-effect', !!(deco.rain === 'custom' && deco.customRain.some(g => items.includes(g))));
        }
        for (const el of panel.querySelectorAll('[data-face-style-pack]')) {
            const p = FACE_STYLE_PACKS[el.dataset.faceStylePack]?.props;
            const cur = player.faces?.props;
            const has = !!(p && cur && Object.entries(cur).some(([slot, key]) => key && p[slot]?.includes(key)));
            el.classList.toggle('has-effect', has);
        }
        toggleAll('[data-designer-pack]', 'designerPack', k => k === view.designerPack);
        toggleAll('[data-pack]', 'pack', k => k === view.pack);
        const selected = player.stickers?.selected?.() ?? null;
        toggleAll('[data-motion]', 'motion', is(selected?.motion));
        renderSelected(selected);

        if (ui.gradeIntensity) {
            ui.gradeIntensity.value = String(st.gradeIntensity);
            ui.gradeIntensity.disabled = !st.grade;
            ui.gradeIntensityValue.textContent = `${st.gradeIntensity}%`;
        }
        if (ui.pixelateGroup) {
            ui.pixelateGroup.hidden = st.effect !== 'pixelate';
        }
        if (ui.pixelateSize) {
            ui.pixelateSize.value = String(st.pixelateSize);
            ui.pixelateSizeValue.textContent = `${st.pixelateSize}px`;
        }
        if (ui.temperature) {
            ui.temperature.value = String(st.temperature);
            const tVal = Math.round(st.temperature);
            ui.temperatureValue.textContent = Math.abs(tVal) < 3 ? 'neutral' : `${tVal > 0 ? 'warm +' : 'cool '}${tVal}`;
        }
        if (ui.density) { ui.density.value = String(deco.density); ui.densityValue.textContent = String(deco.density); }
        if (ui.speed) { ui.speed.value = String(Math.round(deco.rainSpeed * 100)); ui.speedValue.textContent = `${deco.rainSpeed.toFixed(1)}×`; }
        if (ui.size) { ui.size.value = String(Math.round(deco.rainSize * 100)); ui.sizeValue.textContent = `${deco.rainSize.toFixed(1)}×`; }
        if (ui.wind) {
            ui.wind.value = String(Math.round(deco.wind * 100));
            const pct = Math.round(Math.abs(deco.wind) * 100);
            ui.windValue.textContent = pct < 3 ? 'calm' : `${deco.wind < 0 ? '←' : '→'} ${pct}%`;
        }
        if (ui.faceOffsetY && player.faces) {
            const fy = Math.round(player.faces.fitY || 0);
            ui.faceOffsetY.value = String(fy);
            ui.faceOffsetYValue.textContent = fy === 0 ? '0' : `${fy < 0 ? '↑' : '↓'} ${Math.abs(fy)}`;
        }
        if (ui.faceScale && player.faces) {
            const fs = Math.round((player.faces.fitScale || 1) * 100);
            ui.faceScale.value = String(fs);
            ui.faceScaleValue.textContent = `${fs}%`;
        }
        if (ui.faceEyeY && player.faces) {
            const ey = Math.round(player.faces.eyeOffsetY || 0);
            ui.faceEyeY.value = String(ey);
            ui.faceEyeYValue.textContent = ey === 0 ? '0' : `${ey < 0 ? '↑' : '↓'} ${Math.abs(ey)}`;
        }
        if (ui.caption && document.activeElement !== ui.caption) ui.caption.value = deco.caption;

        renderRainMix();
        chipRow(ui.borderCustom, deco.customBorder, 'border', deco.border === 'custom');
        pickers.rain?.refreshSelection();
        pickers.border?.refreshSelection();

        // A dot on each tab that has something switched on, so nothing is
        // left on by accident in a tab you are not looking at.
        const entries = timeline?.entries || [];
        const on = {
            rain: !!deco.rain || entries.some(e => e.kind === 'rain'),
            face: !!player.faces?.isActive() || entries.some(e => e.kind === 'face'),
            looks: vf.isActive() || deco.finishes.size > 0 || entries.some(e => e.kind === 'look' || e.kind === 'grade' || e.kind === 'effect' || e.kind === 'finish' || e.kind === 'adjustments'),
            stickers: (player.stickers?.stickers.length || 0) > 0 || entries.some(e => e.kind === 'sticker'),
            frames: !!deco.border || !!deco.caption.trim() || entries.some(e => e.kind === 'border' || e.kind === 'caption'),
        };
        for (const btn of panel.querySelectorAll('.fx-tab')) btn.classList.toggle('has-effect', !!on[btn.dataset.tab]);
        updatePlayerFiltersButtonState(player);
        timelineView.refresh();
    };

    // --- UI -> state ---------------------------------------------------------

    const ensureRainPicker = () => {
        if (pickers.rain) return;
        const mount = $('#mb-rain-picker');
        if (!mount) return;
        pickers.rain = new EmojiPicker(mount, {
            isSelected: e => deco.rain === 'custom' && deco.customRain.includes(e),
            placeholder: 'Search… try "kiss", "cat", "pizza"',
            onPick: (e) => { toggleRainGlyph(e); refresh(); },
        });
    };

    const ensureStickerPicker = () => {
        if (pickers.sticker) return;
        const mount = $('#mb-sticker-picker');
        if (!mount) return;
        pickers.sticker = new EmojiPicker(mount, {
            onPick: e => {
                const s = player.stickers?.addEmoji(e);
                if (s && useTimeline()) timeline.registerSticker(s);
                refresh();
            },
        });
    };

    const showTab = (name) => {
        if (timelineView.isShowOpen()) timelineView.closeShow();
        view.tab = name;
        for (const btn of panel.querySelectorAll('.fx-tab')) {
            const on = btn.dataset.tab === name;
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-selected', String(on));
        }
        for (const pane of panel.querySelectorAll('.fx-pane')) pane.hidden = pane.dataset.pane !== name;
        panel.querySelector('.jellyjump-panel-content')?.scrollTo?.({ top: 0 });
        if (name === 'face') renderFaceStatus();
        startPreviews();
    };

    const ensureBorderPicker = () => {
        if (pickers.border) return;
        const mount = $('#mb-border-picker');
        if (!mount) return;
        pickers.border = new EmojiPicker(mount, {
            isSelected: e => deco.customBorder.includes(e),
            placeholder: 'Search… try "rose", "star"',
            onPick: (e) => {
                const cur = deco.customBorder;
                let next;
                if (cur.includes(e)) next = cur.filter(x => x !== e);
                else if (cur.length >= MAX_CUSTOM_GLYPHS) {
                    Toast.show(`Up to ${MAX_CUSTOM_GLYPHS} — tap one above to remove it first.`, 2500);
                    return;
                } else next = [...cur, e];
                if (useTimeline()) {
                    deco.customBorder = next;
                    if (next.length) timeline.setBorder('custom', next, timeline.now(), { updateInPlace: deco.border === 'custom' });
                    else noteEnded(timeline.setBorder(null));
                } else {
                    deco.setCustomBorder(next);
                    // Picking is choosing: show it straight away.
                    if (next.length) deco.setBorder('custom');
                }
                refresh();
            },
        });
    };
    for (const details of panel.querySelectorAll('.fx-details')) {
        details.addEventListener('toggle', () => {
            if (!details.open) return;
            if (details.querySelector('#mb-rain-picker')) ensureRainPicker();
            if (details.querySelector('#mb-sticker-picker')) ensureStickerPicker();
            if (details.querySelector('#mb-border-picker')) ensureBorderPicker();
        });
    }

    // One delegated listener for every button in the panel.
    panel.addEventListener('click', (event) => {
        const btn = /** @type {HTMLElement} */ (event.target).closest('button');
        if (!btn || !panel.contains(btn)) return;
        if (btn.closest('#mb-fx-timeline-view') || btn.closest('#mb-fx-bottom-bar')) return;
        const d = btn.dataset;

        if (d.tab) { showTab(d.tab); return; }

        if (d.signatureLook) {
            const look = SIGNATURE_LOOKS[d.signatureLook];
            if (!look) return;
            const turningOff = view.activeLook === d.signatureLook && (vf.isActive() || deco.finishes.size > 0);
            if (useTimeline()) {
                if (turningOff) noteEnded(timeline.endLook());
                else timeline.setLook(d.signatureLook);
            } else if (turningOff) {
                view.activeLook = null;
                vf.applyGrade(null);
                vf.setEffect(null);
                deco.setFinishes([]);
            } else {
                view.activeLook = d.signatureLook;
                vf.applyGrade(look.grade);
                vf.setGradeIntensity(look.intensity ?? 100);
                vf.setEffect(look.effect || null);
                deco.setFinishes(look.finishes || []);
            }
        } else if (d.grade) {
            view.activeLook = null;
            if (useTimeline()) {
                if (d.grade === 'none' || vf.grade === d.grade) noteEnded(timeline.endGrade());
                else timeline.setGrade(d.grade, vf.gradeIntensity);
            } else {
                vf.setGrade(d.grade === 'none' ? null : d.grade);
            }
        } else if (d.effect) {
            view.activeLook = null;
            if (useTimeline()) {
                if (d.effect === 'none' || vf.effect === d.effect) noteEnded(timeline.endCreativeEffect());
                else timeline.setCreativeEffect(d.effect, vf.pixelateSize);
            } else if (d.effect !== 'none') {
                vf.applyEffect(d.effect);
            } else if (vf.effect) {
                vf.applyEffect(vf.effect);   // applying the current one clears it
            }
        } else if (d.preset) {
            view.activeLook = null;
            vf.applyPreset(d.preset);
            if (d.preset === 'reset') { vf.setBlur(0); vf.setInvert(0); }
            if (useTimeline()) {
                const st = vf.getState();
                timeline.setAdjustments({
                    brightness: st.brightness, contrast: st.contrast, saturation: st.saturation,
                    temperature: st.temperature, sepia: st.sepia, grayscale: st.grayscale,
                    hueRotate: st.hueRotate, blur: st.blur, invert: st.invert,
                });
            }
            syncPlayerFilterSliders(player);
        } else if (d.finish) {
            view.activeLook = null;
            if (useTimeline()) {
                if (d.finish === 'none') timeline.endAllFinishes();
                else timeline.toggleFinish(d.finish);
            } else if (d.finish === 'none') {
                for (const f of [...deco.finishes]) deco.setFinish(f, false);
            } else {
                deco.setFinish(d.finish);
            }
        } else if (d.signaturePack) {
            view.signaturePack = d.signaturePack; renderSignaturePack();
        } else if (d.fxPack) {
            view.fxPack = d.fxPack; renderFxPack(); drawLookTiles();
        } else if (d.borderPack) {
            view.borderPack = d.borderPack; renderBorderPack(); drawFrameTiles(performance.now());
        } else if (d.rainVibePack) {
            view.rainVibePack = d.rainVibePack; renderRainVibePack();
        } else if (d.rainArtPack) {
            view.rainArtPack = d.rainArtPack; renderRainArtPack();
        } else if (d.faceStylePack) {
            view.faceStylePack = d.faceStylePack; renderFaceGrid();
        } else if (d.designerPack) {
            view.designerPack = d.designerPack; renderDesignerPack();
        } else if (d.art) {
            const s = player.stickers?.addArt(d.art);
            if (s && useTimeline()) timeline.registerSticker(s);
        } else if (d.pack) {
            view.pack = d.pack; renderPack();
        } else if (d.sticker) {
            const s = player.stickers?.addEmoji(d.sticker);
            if (s && useTimeline()) timeline.registerSticker(s);
        } else if (d.motion) {
            player.stickers?.setMotion(d.motion);
            if (useTimeline()) timeline.syncSticker(player.stickers?.selected?.());
        } else if (d.facePreset) {
            if (useTimeline()) {
                timeline.toggleFacePreset(d.facePreset);
            } else {
                const faces = player.faces;
                const fp = FACE_PRESETS[d.facePreset];
                const cur = faces?.props;
                const same = !!(fp && cur && cur.head === fp.head && cur.eyes === fp.eyes && cur.face === fp.face);
                if (same) faces?.clear();
                else faces?.applyPreset(d.facePreset);
            }
        } else if (d.faceProp && d.faceSlot) {
            const faces = player.faces;
            const slot = /** @type {'head'|'eyes'|'face'} */ (d.faceSlot);
            const current = faces?.props[slot];
            const nextProp = d.faceProp === 'none' || d.faceProp === current ? null : d.faceProp;
            if (useTimeline()) noteEnded(timeline.setFaceProp(slot, nextProp));
            else faces?.setProp(slot, nextProp);
        } else if (d.rainVibe) {
            const vibe = SPRINKLE_VIBES[d.rainVibe];
            if (deco.rain && view.activeVibe === d.rainVibe) {
                view.activeVibe = null;
                if (useTimeline()) noteEnded(timeline.endRain());
                else { deco.setCustomRain([]); deco.setRain(null); }
            } else if (vibe) {
                view.activeVibe = d.rainVibe;
                if (useTimeline()) {
                    timeline.setRain({
                        rain: 'custom',
                        customRain: [...vibe.glyphs],
                        rainStyle: vibe.style ?? null,
                        density: vibe.density ?? 60,
                        rainSpeed: vibe.speed ?? 1,
                        rainSize: vibe.size ?? 1,
                        wind: 0,
                        vibe: d.rainVibe,
                    });
                } else {
                    deco.applyVibe(d.rainVibe);
                }
            }
        } else if (d.rainGlyph) {
            toggleRainGlyph(d.rainGlyph);
        } else if ('rainNone' in d) {
            view.activeVibe = null;
            if (useTimeline()) noteEnded(timeline.endRain());
            else { deco.setCustomRain([]); deco.setRain(null); }
        } else if (d.rainStyle) {
            const style = d.rainStyle === 'auto' ? null : d.rainStyle;
            if (useTimeline() && deco.rain) {
                timeline.setRain({ rainStyle: style }, timeline.now(), { updateInPlace: true });
            } else {
                deco.setRainStyle(style);
            }
        } else if (d.border) {
            const nextBorder = deco.border === d.border || d.border === 'none' ? null : d.border;
            if (useTimeline()) noteEnded(timeline.setBorder(nextBorder, deco.customBorder));
            else deco.setBorder(nextBorder);
        } else if ('captionClear' in d) {
            view.userCaption = '';
            if (ui.caption) ui.caption.value = '';
            if (useTimeline()) noteEnded(timeline.setCaption('', deco.captionStyle));
            else deco.setCaption('');
        } else if (d.stickerAction) {
            const st = player.stickers;
            if (d.stickerAction === 'duplicate') {
                const copy = st?.duplicateSelected();
                if (copy && useTimeline()) timeline.registerSticker(copy);
            } else if (d.stickerAction === 'delete') {
                st?.removeSelected();
            } else {
                st?.select(null);
            }
        } else if (d.captionStyle) {
            if (useTimeline() && deco.caption.trim()) {
                timeline.setCaption(deco.caption, d.captionStyle);
            } else {
                deco.setCaption(deco.caption, d.captionStyle);
            }
        } else if ('useBorder' in d) {
            const nextBorder = deco.border === 'custom' ? null : 'custom';
            if (useTimeline()) noteEnded(timeline.setBorder(nextBorder, deco.customBorder));
            else deco.setBorder(nextBorder);
        } else if (d.removeBorder) {
            const next = deco.customBorder.filter(e => e !== d.removeBorder);
            if (useTimeline()) {
                deco.customBorder = next;
                if (deco.border === 'custom') {
                    if (next.length) timeline.setBorder('custom', next, timeline.now(), { updateInPlace: true });
                    else noteEnded(timeline.setBorder(null));
                }
            } else {
                deco.setCustomBorder(next);
            }
        } else {
            return;
        }
        // Drop focus after a click so the player's keyboard shortcuts work.
        if (!btn.closest('.emoji-picker')) btn.blur();
        refresh();
    });

    const slider = (el, apply) => el?.addEventListener('input', () => { apply(Number(el.value)); refresh(); });
    slider(ui.gradeIntensity, v => {
        if (useTimeline() && (vf.grade || timeline.activeInLane('look'))) {
            timeline.setGrade(vf.grade, v, timeline.now(), { updateInPlace: true });
        } else {
            vf.setGradeIntensity(v);
        }
    });
    slider(ui.pixelateSize, v => {
        if (useTimeline() && (vf.effect === 'pixelate' || timeline.activeInLane('look'))) {
            timeline.setCreativeEffect('pixelate', v, timeline.now(), { updateInPlace: true });
        } else {
            vf.setPixelateSize(v);
        }
    });
    slider(ui.temperature, v => {
        const temp = Math.abs(v) < 3 ? 0 : v;
        if (useTimeline()) timeline.setAdjustments({ temperature: temp });
        else vf.setTemperature(temp);
    });
    slider(ui.density, v => {
        if (useTimeline() && deco.rain) timeline.setRain({ density: v }, timeline.now(), { updateInPlace: true });
        else deco.setDensity(v);
    });
    slider(ui.speed, v => {
        if (useTimeline() && deco.rain) timeline.setRain({ rainSpeed: v / 100 }, timeline.now(), { updateInPlace: true });
        else deco.setRainSpeed(v / 100);
    });
    slider(ui.size, v => {
        if (useTimeline() && deco.rain) timeline.setRain({ rainSize: v / 100 }, timeline.now(), { updateInPlace: true });
        else deco.setRainSize(v / 100);
    });
    slider(ui.wind, v => {
        const w = Math.abs(v) < 4 ? 0 : v / 100;
        if (useTimeline() && deco.rain) timeline.setRain({ wind: w }, timeline.now(), { updateInPlace: true });
        else deco.setWind(w);
    });
    slider(ui.stickerSize, v => player.stickers?.updateSelected({ w: v / 100 }));
    slider(ui.stickerOpacity, v => player.stickers?.updateSelected({ opacity: v / 100 }));
    slider(ui.faceOffsetY, v => player.faces?.setFit({ offsetY: Math.abs(v) < 2 ? 0 : v }));
    slider(ui.faceScale, v => player.faces?.setFit({ scale: v / 100 }));
    slider(ui.faceEyeY, v => player.faces?.setFit({ eyeOffsetY: Math.abs(v) < 2 ? 0 : v }));
    for (const el of panel.querySelectorAll('input[type="range"]')) {
        el.addEventListener('pointerup', () => el.blur());
    }

    // Hold-to-compare: press & hold to preview the ungraded original frame.
    if (ui.compareBtn) {
        const setCompare = (on) => {
            ui.compareBtn.classList.toggle('is-comparing', on);
            vf.setBypass(on);
            deco.setFinishesBypass(on);
        };
        ui.compareBtn.addEventListener('pointerdown', (e) => {
            if (ui.compareBtn.disabled) return;
            e.preventDefault();
            ui.compareBtn.setPointerCapture?.(e.pointerId);
            setCompare(true);
        });
        for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) {
            ui.compareBtn.addEventListener(ev, () => setCompare(false));
        }
    }

    if (ui.caption) {
        ui.caption.addEventListener('input', () => {
            view.userCaption = ui.caption.value;
            if (useTimeline()) timeline.setCaption(ui.caption.value, deco.captionStyle);
            else deco.setCaption(ui.caption.value);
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
        for (const grid of [ui.gradeGrid, ui.fxGrid, ui.borderGrid]) if (grid) ro.observe(grid);
    }

    // The chips and the selected sticker show emoji in the chosen look.
    fallBackToGlyphs(panel);
    let drawnLook = '';
    onEmojiImage(() => {
        const look = `${getEmojiStyle()}${isEmojiStyleReady() ? '' : '…'}`;
        if (look !== drawnLook) { drawnLook = look; renderPack(); renderFaceGrid(); refresh(); }
    });
    onEffectImage(() => {
        if (isOpen() && view.tab === 'frames') drawFrameTiles(performance.now());
    });

    // Effects put away or handed back from outside (a camera take ending or track switch).
    player.container?.addEventListener('effectschange', () => {
        view.userCaption = deco.caption;
        renderFaceStatus();
        refresh();
    });

    if (timeline) {
        let syncRaf = 0;
        const scheduleSync = () => {
            if (syncRaf) return;
            syncRaf = requestAnimationFrame(() => {
                syncRaf = 0;
                syncPlayerFilterSliders(player);
                refresh();
            });
        };
        timeline.onChange = scheduleSync;
    }

    // Keep live indicators and active highlights in step with video playback and scrubbing.
    const onClockMove = () => {
        if (!isOpen()) return;
        if (timeline?.hasEntries()) {
            timelineView.updateActiveHighlights();
        }
    };
    player.on?.('timeupdate', onClockMove);
    player.on?.('seeked', () => {
        timeline?.applyAt(player.currentTime || 0, { force: true });
        if (isOpen()) {
            syncPlayerFilterSliders(player);
            refresh();
        }
    });
    player.on?.('filterschange', () => {
        if (isOpen()) timelineView.refresh();
    });

    showTab('rain');
    refresh();
    return { refresh };
}
