/**
 * Tests timed effects (EffectsTimeline):
 * - Adding an effect at video time `t` runs from `t` to end of video.
 * - Turning it off at a later time `t2 > t` caps its `endTime = t2` instead of deleting it.
 * - Turning it off at the same moment removes it cleanly (no 0-second ghost).
 * - Multiple timed entries per category resolve cleanly at any timestamp.
 * - Editing times, permanently removing, resetting, and detached export snapshots
 *   work deterministically without interfering with live playback.
 *
 *   node scripts/effects-timeline-test.mjs
 */

let pass = 0, fail = 0;
const check = (ok, label) => {
    if (ok) { pass++; console.log(`  PASS  ${label}`); }
    else { fail++; console.log(`  FAIL  ${label}`); }
};

// Minimal DOM stubs for VideoFilters, DecorationLayer, StickerLayer, FaceLayer
const makeEl = () => {
    const el = {
        style: {}, dataset: {}, children: [], innerHTML: '',
        classList: {
            _s: new Set(),
            add(c) { this._s.add(c); },
            remove(c) { this._s.delete(c); },
            toggle(c, on) { on ? this._s.add(c) : this._s.delete(c); },
            contains(c) { return this._s.has(c); },
        },
        appendChild(c) { el.children.push(c); c.parentElement = el; return c; },
        remove() { const i = el.parentElement?.children.indexOf(el); if (i > -1) el.parentElement.children.splice(i, 1); },
        addEventListener() {}, removeEventListener() {}, setPointerCapture() {},
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 }),
        querySelector: () => null,
        getContext: () => ({
            filter: 'none', globalAlpha: 1, imageSmoothingEnabled: true,
            save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
            clearRect() {}, fillRect() {}, drawImage() {}, fillText() {},
            createLinearGradient: () => ({ addColorStop() {} }),
            createRadialGradient: () => ({ addColorStop() {} }),
            createPattern: () => null,
        }),
    };
    return el;
};

globalThis.document = {
    createElement: makeEl,
    getElementById: () => ({}),
    querySelector: () => null,
    body: makeEl(),
};
globalThis.ResizeObserver = undefined;
globalThis.createImageBitmap = () => Promise.reject(new Error('not in node'));

const { VideoFilters } = await import('../assets/js/ui/player/VideoFilters.js');
const { DecorationLayer } = await import('../assets/js/ui/player/DecorationLayer.js');
const { StickerLayer } = await import('../assets/js/ui/player/StickerLayer.js');
const { FaceLayer } = await import('../assets/js/ui/player/FaceLayer.js');
const { EffectsTimeline, resolveTimelineAt, isEntryActiveAt } = await import('../assets/js/ui/player/EffectsTimeline.js');
const { PlayerOverrides } = await import('../assets/js/core/PlayerOverrides.js');

function makePlayer(duration = 30) {
    const wrapper = makeEl();
    const canvas = makeEl();
    canvas.tagName = 'CANVAS';
    canvas.width = 1280;
    canvas.height = 720;
    const player = {
        canvas,
        currentTime: 0,
        duration,
        isStreamMode: false,
        isPlaying: false,
        afterFrameRenderCallbacks: [],
        frameTaps: [],
        container: { querySelector: (sel) => (sel === '.jellyjump-video-wrapper' ? wrapper : null) },
        addRenderCallback(cb) { this.afterFrameRenderCallbacks.push(cb); },
        removeRenderCallback(cb) {
            const i = this.afterFrameRenderCallbacks.indexOf(cb);
            if (i !== -1) this.afterFrameRenderCallbacks.splice(i, 1);
        },
        overlayTimeMs() { return this.currentTime * 1000; },
        announce: { filters() {} },
        redraw() { this.redrawCount = (this.redrawCount || 0) + 1; },
        redrawCount: 0,
    };
    player.videoFilters = new VideoFilters(player);
    player.decorations = new DecorationLayer(player);
    player.faces = new FaceLayer(player);
    player.stickers = new StickerLayer(player);
    player.effectsTimeline = new EffectsTimeline(player);
    return player;
}

// --- 1. Current time to end unless turned off later -------------------------

console.log('\ncurrent time to end, and turning off later sets end time');
{
    const player = makePlayer(20);
    const tl = player.effectsTimeline;

    player.currentTime = 4.0;
    const entry = tl.setGrade('portra', 100);
    check(entry.startTime === 4.0 && entry.endTime === null, 'new grade starts at currentTime (4.0) and runs to end');
    check(player.videoFilters.grade === 'portra', 'applied immediately at 4.0s');

    // Before 4.0s it is off; at 4.0s and 18.0s it is on.
    tl.applyAt(2.0);
    check(player.videoFilters.grade === null, 'off before startTime (2.0s)');
    tl.applyAt(15.0);
    check(player.videoFilters.grade === 'portra', 'on after startTime (15.0s)');

    // Turning off at 9.5s caps endTime to 9.5s rather than deleting.
    player.currentTime = 9.5;
    const res = tl.endGrade();
    check(res === 'ended', 'turning off later returns "ended"');
    check(tl.entries.length === 1 && tl.entries[0].endTime === 9.5, 'entry kept with endTime = 9.5s');
    check(player.videoFilters.grade === null, 'grade is off at 9.5s');

    tl.applyAt(6.0);
    check(player.videoFilters.grade === 'portra', 'still active inside [4.0, 9.5) at 6.0s');
    tl.applyAt(10.0);
    check(player.videoFilters.grade === null, 'inactive after 9.5s');
}

// --- 2. Toggling off at the exact same moment removes cleanly ---------------

console.log('\ntoggling off at the same moment removes without leaving a 0s clip');
{
    const player = makePlayer(20);
    const tl = player.effectsTimeline;
    player.currentTime = 5.0;
    tl.setCreativeEffect('cartoon', 14);
    check(tl.entries.length === 1, 'entry added at 5.0s');
    const res = tl.endCreativeEffect(5.02);
    check(res === 'removed' && tl.entries.length === 0, 'immediate toggle-off removes entry completely');
    check(player.videoFilters.effect === null, 'effect cleared on player');
}

// --- 3. Multiple timed entries in the same lane -----------------------------

console.log('\nmultiple timed entries across the video');
{
    const player = makePlayer(30);
    const tl = player.effectsTimeline;

    player.currentTime = 2.0;
    tl.setRain({ rain: 'custom', customRain: ['@petal-rose'], vibe: 'roses', density: 48 });
    player.currentTime = 8.0;
    tl.setRain({ rain: 'custom', customRain: ['@snowflake'], vibe: 'snow', density: 75 });
    player.currentTime = 14.0;
    tl.endRain();

    const entries = tl.getEntries();
    check(entries.length === 2, `two rain segments exist (${entries.length})`);
    check(entries[0].startTime === 2.0 && entries[0].endTime === 8.0, 'first rain capped at 8.0s when switched');
    check(entries[1].startTime === 8.0 && entries[1].endTime === 14.0, 'second rain spans 8.0s -> 14.0s');

    const r1 = resolveTimelineAt(entries, 1.0, 30);
    const r2 = resolveTimelineAt(entries, 5.0, 30);
    const r3 = resolveTimelineAt(entries, 10.0, 30);
    const r4 = resolveTimelineAt(entries, 16.0, 30);
    check(r1.decorations.rain === null, 'no rain at 1.0s');
    check(r2.activeVibe === 'roses', 'roses at 5.0s');
    check(r3.activeVibe === 'snow', 'snow at 10.0s');
    check(r4.decorations.rain === null, 'no rain at 16.0s');
}

// --- 4. Stackable finishes & independent face slots -------------------------

console.log('\nstackable finishes and face slots');
{
    const player = makePlayer(25);
    const tl = player.effectsTimeline;

    tl.toggleFinish('grain', 1.0);
    tl.toggleFinish('flare', 3.0);
    tl.toggleFinish('grain', 6.0); // ends grain at 6.0, flare stays on

    const at2 = resolveTimelineAt(tl.entries, 2.0, 25);
    const at4 = resolveTimelineAt(tl.entries, 4.0, 25);
    const at8 = resolveTimelineAt(tl.entries, 8.0, 25);
    check(at2.decorations.finishes.join(',') === 'grain', 'only grain at 2.0s');
    check(at4.decorations.finishes.includes('grain') && at4.decorations.finishes.includes('flare'), 'both grain & flare at 4.0s');
    check(at8.decorations.finishes.join(',') === 'flare', 'only flare at 8.0s after grain ended at 6.0s');

    tl.setFaceProp('head', 'crown', 2.0);
    tl.setFaceProp('eyes', 'shades', 5.0);
    tl.setFaceProp('head', null, 8.0);
    const f3 = resolveTimelineAt(tl.entries, 3.0, 25).faces;
    const f6 = resolveTimelineAt(tl.entries, 6.0, 25).faces;
    const f9 = resolveTimelineAt(tl.entries, 9.0, 25).faces;
    check(f3.head === 'crown' && f3.eyes === null, 'crown only at 3.0s');
    check(f6.head === 'crown' && f6.eyes === 'shades', 'crown + shades at 6.0s');
    check(f9.head === null && f9.eyes === 'shades', 'shades only at 9.0s');
}

// --- 5. Timed stickers + end-on-remove + visibility -------------------------

console.log('\ntimed stickers draw only inside their range and end when removed later');
{
    const player = makePlayer(20);
    const tl = player.effectsTimeline;

    player.currentTime = 3.0;
    const s = player.stickers.addEmoji('🌸');
    tl.registerSticker(s);
    check(s.startTime === 3.0 && s.endTime === null, 'sticker timed from 3.0s -> end');

    // End at 9.0s
    const ended = tl.endOrRemoveSticker(s.id, 9.0);
    check(ended === 'ended' && s.endTime === 9.0, 'deleting at 9.0s sets sticker endTime = 9.0s');
    check(player.stickers.stickers.length === 1, 'sticker stays in layer for its [3.0, 9.0) segment');

    // Verify StickerLayer._draw respects timeMs
    const countDrawsAt = (sec) => {
        let drawn = 0;
        const ctx = {
            globalAlpha: 1, font: '', textAlign: '', textBaseline: '',
            save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
            fillText() { drawn++; },
            drawImage() { drawn++; },
        };
        player.stickers.drawInto(player.canvas, ctx, sec * 1000);
        return drawn;
    };
    check(countDrawsAt(1.0) === 0, 'sticker not drawn at 1.0s');
    check(countDrawsAt(5.0) === 1, 'sticker drawn at 5.0s');
    check(countDrawsAt(10.0) === 0, 'sticker not drawn at 10.0s');
}

// --- 6. Editing timing & removing entries (Show view actions) ---------------

console.log('\nediting timing and removing entries');
{
    const player = makePlayer(20);
    const tl = player.effectsTimeline;

    const e = tl.setBorder('polaroid', [], 2.0);
    const bad = tl.updateTiming(e.id, { startTime: 10.0, endTime: 5.0 });
    check(!bad.ok, 'rejects endTime <= startTime');

    const ok = tl.updateTiming(e.id, { startTime: 4.0, endTime: 12.0 });
    check(ok.ok && e.startTime === 4.0 && e.endTime === 12.0, 'updates start and end times');
    check(isEntryActiveAt(e, 8.0, 20) && !isEntryActiveAt(e, 13.0, 20), 'updated window respected');

    tl.removeEntry(e.id);
    check(tl.entries.length === 0 && player.decorations.border === null, 'removeEntry deletes permanently and clears layer');
}

// --- 7. Detached export snapshot stays isolated from later player edits -----

console.log('\ndetached export overlays stay isolated after player reset');
{
    const player = makePlayer(20);
    const tl = player.effectsTimeline;

    tl.setGrade('portra', 100, 1.0);
    tl.setGrade('cinematic', 80, 5.0);
    tl.setBorder('polaroid', [], 3.0);

    const exportOverlays = tl.createExportOverlays();
    // Now reset the live player completely while export would be running.
    tl.clear();
    check(player.videoFilters.grade === null && tl.entries.length === 0, 'live player is reset');

    exportOverlays.applyAt(0.5);
    check(exportOverlays.filters.grade === null && exportOverlays.decorations.border === null, 'export at 0.5s: clean');
    exportOverlays.applyAt(2.0);
    check(exportOverlays.filters.grade === 'portra' && exportOverlays.decorations.border === null, 'export at 2.0s: portra');
    exportOverlays.applyAt(4.0);
    check(exportOverlays.filters.grade === 'portra' && exportOverlays.decorations.border === 'polaroid', 'export at 4.0s: portra + polaroid');
    exportOverlays.applyAt(6.0);
    check(exportOverlays.filters.grade === 'cinematic' && exportOverlays.filters.gradeIntensity === 80, 'export at 6.0s: cinematic (80%)');
}

// --- 8. PlayerOverrides suspend & resume cleanly ----------------------------

console.log('\nPlayerOverrides releases timeline suspension even when base had no timeline entries');
{
    const player = makePlayer(20);
    const overrides = new PlayerOverrides(player);
    const tl = player.effectsTimeline;

    // Simulate opening EditPanel when timeline is empty (with or without base brightness),
    // then closing EditPanel and adding timed effects afterwards.
    player.videoFilters.setBrightness(140);
    const release = overrides.push({ filters: null });
    check(tl._suspended === true, 'suspended while filters override is active');
    release();
    check(tl._suspended === false, 'unsuspended after filters override is released');

    tl.setGrade('portra', 100, 1.0);
    check(player.videoFilters.grade === 'portra', 'adding a timed grade after override release applies immediately');
    const res = tl.endGrade(3.0);
    check(res === 'ended' && player.videoFilters.grade === null, 'toggling off at 3.0s ends cleanly');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
