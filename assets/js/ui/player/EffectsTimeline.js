// @ts-check
/**
 * EffectsTimeline - timed effect segments for file playback and export.
 *
 * When a user adds an effect in Magic Studio at video time `t`, it runs from
 * `t` until the end of the video (`endTime = null`). Turning it off or
 * switching to another effect of the same kind at a later time `t2 > t` sets
 * its `endTime = t2`, leaving the earlier segment intact so users can layer
 * multiple timed effects across a video and preview or bake them identically.
 *
 * In stream/camera mode there is no timeline, so callers talk to the layers
 * directly and this timeline stays empty. When `entries` is empty, `applyAt`
 * is a no-op so programmatic API calls to `videoFilters` / `decorations` /
 * `faces` / `stickers` continue to work undisturbed.
 */
import { VideoFilters, GRADES, SIGNATURE_LOOKS } from './VideoFilters.js';
import { DecorationLayer, RAIN_PRESETS, SPRINKLE_VIBES, BORDER_PRESETS, FINISHES, glyphName } from './DecorationLayer.js';
import { FaceLayer } from './FaceLayer.js';
import { FACE_PROPS, FACE_PRESETS } from './FaceArt.js';
import { STICKER_MOTIONS } from './StickerLayer.js';
import { resolveArt } from './DecorationArt.js';
import { splitEmoji } from '../../shared/utils/EmojiImages.js';

/** Time tolerance (seconds) below which toggling off removes instead of creating a 0s clip. */
const SAME_MOMENT_EPS = 0.08;

/** Default neutral colour adjustments matching VideoFilters.reset(). */
const NEUTRAL_ADJUSTMENTS = Object.freeze({
    brightness: 100,
    contrast: 100,
    saturation: 100,
    temperature: 0,
    sepia: 0,
    grayscale: 0,
    hueRotate: 0,
    blur: 0,
    invert: 0,
});

/**
 * @typedef {'rain'|'look'|'grade'|'effect'|'finish'|'adjustments'|'face'|'border'|'caption'|'sticker'} EffectKind
 * @typedef {{
 *   id: number,
 *   kind: EffectKind,
 *   lane: string,
 *   label: string,
 *   startTime: number,
 *   endTime: number|null,
 *   data: Record<string, any>,
 *   stickerId?: number,
 * }} EffectEntry
 */

let nextEntryId = 1;

/**
 * Clamp and round a timestamp in seconds to millisecond precision.
 * @param {number} t
 * @returns {number}
 */
function cleanTime(t) {
    if (!Number.isFinite(t) || t < 0) return 0;
    return Math.round(t * 1000) / 1000;
}

/**
 * Whether an entry is active at video timestamp `timeSec`.
 * Half-open `[startTime, endTime)` so back-to-back segments (`0→5`, `5→10`)
 * never overlap at the boundary; inclusive of `endTime` only when parked at
 * the very end of the video so seeking to the end still previews full-length
 * effects.
 * @param {{startTime: number, endTime: number|null}} entry
 * @param {number} timeSec
 * @param {number} [duration]
 * @returns {boolean}
 */
export function isEntryActiveAt(entry, timeSec, duration = 0) {
    const t = Number.isFinite(timeSec) ? timeSec : 0;
    if (t + 0.0005 < entry.startTime) return false;
    if (entry.endTime === null || entry.endTime === undefined) return true;
    if (t < entry.endTime - 0.0005) return true;
    return duration > 0 && entry.endTime >= duration - 0.05 && t >= duration - 0.05;
}

/**
 * Whether all numeric adjustments are back at their neutral defaults.
 * @param {Record<string, number>} adj
 * @returns {boolean}
 */
export function isNeutralAdjustments(adj) {
    return (adj.brightness ?? 100) === 100
        && (adj.contrast ?? 100) === 100
        && (adj.saturation ?? 100) === 100
        && (adj.temperature ?? 0) === 0
        && (adj.sepia ?? 0) === 0
        && (adj.grayscale ?? 0) === 0
        && (adj.hueRotate ?? 0) === 0
        && (adj.blur ?? 0) === 0
        && (adj.invert ?? 0) === 0;
}

/**
 * Build a human-readable label for a sticker object.
 * @param {any} sticker
 * @returns {string}
 */
export function describeSticker(sticker) {
    if (!sticker) return 'Sticker';
    let base = 'Image sticker';
    if (sticker.kind === 'emoji') {
        base = `${splitEmoji(sticker.value).char} Sticker`;
    } else if (sticker.kind === 'art') {
        base = resolveArt(sticker.value)?.label || 'Art sticker';
    } else if (sticker.value) {
        base = String(sticker.value).replace(/\.[^/.]+$/, '').slice(0, 24) || 'Image sticker';
    }
    const motion = sticker.motion ? STICKER_MOTIONS[sticker.motion]?.label : null;
    return motion ? `${base} (${motion})` : base;
}

/**
 * Pure resolution: given a list of timed entries and a timestamp `timeSec`,
 * compute the exact state for VideoFilters, DecorationLayer, FaceLayer, and
 * the active entry IDs.
 *
 * When multiple entries in the same exclusive lane overlap at `timeSec`, the
 * one that started most recently (tie-broken by highest id) wins.
 *
 * @param {EffectEntry[]} entries
 * @param {number} timeSec
 * @param {number} [duration]
 */
export function resolveTimelineAt(entries, timeSec, duration = 0) {
    /** @type {EffectEntry[]} */
    const active = entries.filter((e) => isEntryActiveAt(e, timeSec, duration));
    // Sort so later startTime (and later id) overrides earlier ones in the same lane.
    active.sort((a, b) => (a.startTime - b.startTime) || (a.id - b.id));

    /** @type {Record<string, any>} */
    const filters = {
        ...NEUTRAL_ADJUSTMENTS,
        effect: null,
        pixelateSize: 14,
        grade: null,
        gradeIntensity: 100,
    };
    /** @type {Record<string, any>} */
    const decorations = {
        rain: null,
        customRain: [],
        rainStyle: null,
        density: 60,
        rainSpeed: 1,
        rainSize: 1,
        wind: 0,
        border: null,
        customBorder: [],
        caption: '',
        captionStyle: 'script',
        finishes: [],
    };
    /** @type {{head: string|null, eyes: string|null, face: string|null}} */
    const faces = { head: null, eyes: null, face: null };

    /** @type {Set<string>} */
    const finishSet = new Set();
    /** @type {string|null} */
    let activeLook = null;
    /** @type {string|null} */
    let activeVibe = null;

    // Signature looks apply first as a recipe base; individual grade/effect/finish
    // entries layered after them override specific facets cleanly.
    for (const entry of active) {
        if (entry.kind !== 'look') continue;
        const d = entry.data;
        activeLook = d.key || null;
        filters.grade = d.grade ?? null;
        filters.gradeIntensity = d.gradeIntensity ?? 100;
        filters.effect = d.effect ?? null;
        if (d.pixelateSize !== undefined) filters.pixelateSize = d.pixelateSize;
        finishSet.clear();
        for (const f of d.finishes || []) finishSet.add(f);
    }

    for (const entry of active) {
        const d = entry.data;
        switch (entry.kind) {
            case 'rain':
                decorations.rain = d.rain ?? null;
                decorations.customRain = [...(d.customRain || [])];
                decorations.rainStyle = d.rainStyle ?? null;
                decorations.density = d.density ?? 60;
                decorations.rainSpeed = d.rainSpeed ?? 1;
                decorations.rainSize = d.rainSize ?? 1;
                decorations.wind = d.wind ?? 0;
                activeVibe = d.vibe || null;
                break;
            case 'grade':
                filters.grade = d.grade ?? null;
                filters.gradeIntensity = d.gradeIntensity ?? 100;
                activeLook = null;
                break;
            case 'effect':
                filters.effect = d.effect ?? null;
                if (d.pixelateSize !== undefined) filters.pixelateSize = d.pixelateSize;
                activeLook = null;
                break;
            case 'finish':
                if (d.key) finishSet.add(d.key);
                break;
            case 'adjustments':
                for (const k of Object.keys(NEUTRAL_ADJUSTMENTS)) {
                    if (d[k] !== undefined) filters[k] = d[k];
                }
                break;
            case 'face':
                if (d.slot === 'head' || d.slot === 'eyes' || d.slot === 'face') {
                    faces[d.slot] = d.prop ?? null;
                }
                break;
            case 'border':
                decorations.border = d.border ?? null;
                decorations.customBorder = [...(d.customBorder || [])];
                break;
            case 'caption':
                decorations.caption = d.caption ?? '';
                decorations.captionStyle = d.captionStyle ?? 'script';
                break;
            default:
                break;
        }
    }

    decorations.finishes = [...finishSet];

    return {
        filters,
        decorations,
        faces,
        activeLook,
        activeVibe,
        activeIds: active.map((e) => e.id),
    };
}

/**
 * Shallow-clone an entry's data for immutable export snapshots.
 * @param {EffectEntry} entry
 * @returns {EffectEntry}
 */
function cloneEntry(entry) {
    const data = { ...entry.data };
    if (Array.isArray(data.customRain)) data.customRain = [...data.customRain];
    if (Array.isArray(data.customBorder)) data.customBorder = [...data.customBorder];
    if (Array.isArray(data.finishes)) data.finishes = [...data.finishes];
    return { ...entry, data };
}

export class EffectsTimeline {
    /** @param {any} player */
    constructor(player) {
        this.player = player;
        /** @type {EffectEntry[]} */
        this.entries = [];
        /** Incremented on every mutation so `applyAt` knows when to re-apply. */
        this._revision = 0;
        /** Cached key of last applied state to skip redundant per-frame updates. */
        this._lastAppliedKey = '';
        /** True while EditPanel overrides/hides effects. */
        this._suspended = false;
        /** Last resolved activeLook/activeVibe at the current playhead. */
        this.activeLook = null;
        this.activeVibe = null;
        /** Notified whenever entries or active-at-playhead state change. @type {(() => void)|null} */
        this.onChange = null;
    }

    /** Current video time in seconds. */
    now() {
        return cleanTime(this.player?.currentTime || 0);
    }

    /** Current video duration in seconds (0 if unknown or stream). */
    duration() {
        const d = this.player?.duration;
        return Number.isFinite(d) && d > 0 ? d : 0;
    }

    /** True when timeline recording should be used (files with timelines, not live camera/streams). */
    isEnabled() {
        return !this.player?.isStreamMode;
    }

    hasEntries() {
        return this.entries.length > 0;
    }

    /** Entries sorted chronologically by startTime, then creation order. */
    getEntries() {
        return [...this.entries].sort((a, b) => (a.startTime - b.startTime) || (a.id - b.id));
    }

    /** @param {EffectEntry} entry @param {number} [timeSec] */
    isActiveAt(entry, timeSec = this.now()) {
        return isEntryActiveAt(entry, timeSec, this.duration());
    }

    /**
     * Find the currently active entry in a given lane at `timeSec`.
     * @param {string} lane
     * @param {number} [timeSec]
     * @returns {EffectEntry|null}
     */
    activeInLane(lane, timeSec = this.now()) {
        const matches = this.entries.filter((e) => e.lane === lane && this.isActiveAt(e, timeSec));
        if (!matches.length) return null;
        matches.sort((a, b) => (a.startTime - b.startTime) || (a.id - b.id));
        return matches[matches.length - 1];
    }

    /**
     * Start or replace an exclusive lane at `timeSec`.
     * - If an entry is active in `lane` and started at essentially the same moment,
     *   update it in place (prevents 0s clutter while browsing effects paused).
     * - If an entry is active and started earlier, cap its endTime to `timeSec`
     *   and start the new entry from `timeSec` onward.
     * - If no entry is active at `timeSec`, run the new entry until the start of
     *   the next scheduled entry in the same lane (or `null` = end of video).
     *
     * @param {{kind: EffectKind, lane: string, label: string, data: Record<string, any>}} spec
     * @param {number} [timeSec]
     * @returns {EffectEntry}
     */
    setLane({ kind, lane, label, data }, timeSec = this.now()) {
        const t = cleanTime(timeSec);
        const current = this.activeInLane(lane, t);

        if (current) {
            if (t - current.startTime <= SAME_MOMENT_EPS) {
                current.kind = kind;
                current.label = label;
                current.data = { ...data };
                this._commit(t);
                return current;
            }
            const inheritedEnd = current.endTime;
            current.endTime = t;
            const entry = this._createEntry({ kind, lane, label, startTime: t, endTime: inheritedEnd, data });
            this._commit(t);
            return entry;
        }

        // If another segment in this lane starts later, stop right where it begins.
        const nextLater = this.entries
            .filter((e) => e.lane === lane && e.startTime > t + 0.0005)
            .sort((a, b) => a.startTime - b.startTime)[0];
        const endTime = nextLater ? nextLater.startTime : null;
        const entry = this._createEntry({ kind, lane, label, startTime: t, endTime, data });
        this._commit(t);
        return entry;
    }

    /**
     * End the active entry in `lane` at `timeSec` (or remove it if toggled off
     * at the same timestamp it was added).
     * @param {string} lane
     * @param {number} [timeSec]
     * @returns {'ended'|'removed'|'none'}
     */
    endLane(lane, timeSec = this.now()) {
        const t = cleanTime(timeSec);
        const current = this.activeInLane(lane, t);
        if (!current) return 'none';

        if (t - current.startTime <= SAME_MOMENT_EPS) {
            this.entries = this.entries.filter((e) => e.id !== current.id);
            this._commit(t);
            return 'removed';
        }

        current.endTime = t;
        this._commit(t);
        return 'ended';
    }

    // --- High-level lane helpers used by FilterPanel ------------------------

    /**
     * Set or update the Sprinkle (rain) effect at `timeSec`.
     * @param {Record<string, any>} data
     * @param {number} [timeSec]
     * @param {{updateInPlace?: boolean}} [options]
     */
    setRain(data, timeSec = this.now(), { updateInPlace = false } = {}) {
        const t = cleanTime(timeSec);
        const label = rainLabel(data);
        if (updateInPlace) {
            const cur = this.activeInLane('rain', t);
            if (cur) {
                cur.label = label;
                cur.data = { ...cur.data, ...data };
                this._commit(t);
                return cur;
            }
        }
        return this.setLane({ kind: 'rain', lane: 'rain', label, data }, t);
    }

    endRain(timeSec = this.now()) {
        return this.endLane('rain', timeSec);
    }

    /**
     * Apply a 1-tap Signature Look recipe at `timeSec`.
     * @param {string} key
     * @param {number} [timeSec]
     */
    setLook(key, timeSec = this.now()) {
        const look = SIGNATURE_LOOKS[/** @type {keyof typeof SIGNATURE_LOOKS} */ (key)];
        if (!look) return null;
        const t = cleanTime(timeSec);
        // End any standalone grade/effect overriding this look from `t` onward so the recipe shows cleanly.
        this._endSilently('grade', t);
        this._endSilently('effect', t);
        return this.setLane({
            kind: 'look',
            lane: 'look',
            label: look.label,
            data: {
                key,
                grade: look.grade ?? null,
                gradeIntensity: look.intensity ?? 100,
                effect: look.effect ?? null,
                finishes: [...(look.finishes || [])],
            },
        }, t);
    }

    endLook(timeSec = this.now()) {
        const t = cleanTime(timeSec);
        this._endSilently('grade', t);
        this._endSilently('effect', t);
        const res = this.endLane('look', t);
        if (res === 'none') this._commit(t);
        return res;
    }

    /**
     * Set or update the Film & Colour Grade at `timeSec`.
     * @param {string} gradeKey
     * @param {number} gradeIntensity
     * @param {number} [timeSec]
     * @param {{updateInPlace?: boolean}} [options]
     */
    setGrade(gradeKey, gradeIntensity = 100, timeSec = this.now(), { updateInPlace = false } = {}) {
        const t = cleanTime(timeSec);
        if (updateInPlace) {
            const cur = this.activeInLane('grade', t);
            if (cur) {
                cur.data.gradeIntensity = gradeIntensity;
                cur.label = gradeLabel(cur.data.grade, gradeIntensity);
                this._commit(t);
                return cur;
            }
            const curLook = this.activeInLane('look', t);
            if (curLook && curLook.data.grade) {
                curLook.data.gradeIntensity = gradeIntensity;
                this._commit(t);
                return curLook;
            }
        }
        return this.setLane({
            kind: 'grade',
            lane: 'grade',
            label: gradeLabel(gradeKey, gradeIntensity),
            data: { grade: gradeKey, gradeIntensity },
        }, t);
    }

    endGrade(timeSec = this.now()) {
        const t = cleanTime(timeSec);
        const cur = this.activeInLane('grade', t);
        if (cur) return this.endLane('grade', t);
        const curLook = this.activeInLane('look', t);
        if (curLook && curLook.data.grade) {
            curLook.data.grade = null;
            if (!curLook.data.effect && !(curLook.data.finishes?.length)) return this.endLane('look', t);
            this._commit(t);
            return 'ended';
        }
        return 'none';
    }

    /**
     * Set or update Creative FX at `timeSec`.
     * @param {string} effectKey
     * @param {number} pixelateSize
     * @param {number} [timeSec]
     * @param {{updateInPlace?: boolean}} [options]
     */
    setCreativeEffect(effectKey, pixelateSize = 14, timeSec = this.now(), { updateInPlace = false } = {}) {
        const t = cleanTime(timeSec);
        if (updateInPlace) {
            const cur = this.activeInLane('effect', t);
            if (cur) {
                cur.data.pixelateSize = pixelateSize;
                this._commit(t);
                return cur;
            }
            const curLook = this.activeInLane('look', t);
            if (curLook && curLook.data.effect) {
                curLook.data.pixelateSize = pixelateSize;
                this._commit(t);
                return curLook;
            }
        }
        const meta = this.player?.videoFilters?.effects?.[effectKey];
        const label = meta ? `${meta.icon ? `${meta.icon} ` : ''}${meta.label}` : effectKey;
        return this.setLane({
            kind: 'effect',
            lane: 'effect',
            label,
            data: { effect: effectKey, pixelateSize },
        }, t);
    }

    endCreativeEffect(timeSec = this.now()) {
        const t = cleanTime(timeSec);
        const cur = this.activeInLane('effect', t);
        if (cur) return this.endLane('effect', t);
        const curLook = this.activeInLane('look', t);
        if (curLook && curLook.data.effect) {
            curLook.data.effect = null;
            if (!curLook.data.grade && !(curLook.data.finishes?.length)) return this.endLane('look', t);
            this._commit(t);
            return 'ended';
        }
        return 'none';
    }

    /**
     * Toggle a stackable Light & Texture finish at `timeSec`.
     * @param {string} finishKey
     * @param {number} [timeSec]
     */
    toggleFinish(finishKey, timeSec = this.now()) {
        const meta = FINISHES[/** @type {keyof typeof FINISHES} */ (finishKey)];
        if (!meta) return;
        const t = cleanTime(timeSec);
        const lane = `finish:${finishKey}`;
        const cur = this.activeInLane(lane, t);
        if (cur) {
            this.endLane(lane, t);
            return;
        }
        // If this finish came from an active Signature Look, remove it from that look.
        const curLook = this.activeInLane('look', t);
        if (curLook && curLook.data.finishes?.includes(finishKey)) {
            curLook.data.finishes = curLook.data.finishes.filter((/** @type {string} */ f) => f !== finishKey);
            if (!curLook.data.grade && !curLook.data.effect && !curLook.data.finishes.length) {
                this.endLane('look', t);
            } else {
                this._commit(t);
            }
            return;
        }
        this.setLane({
            kind: 'finish',
            lane,
            label: meta.label,
            data: { key: finishKey },
        }, t);
    }

    endAllFinishes(timeSec = this.now()) {
        const t = cleanTime(timeSec);
        for (const key of Object.keys(FINISHES)) {
            this._endSilently(`finish:${key}`, t);
        }
        const curLook = this.activeInLane('look', t);
        if (curLook && curLook.data.finishes?.length) {
            curLook.data.finishes = [];
            if (!curLook.data.grade && !curLook.data.effect) this._endSilently('look', t);
        }
        this._commit(t);
    }

    /**
     * Update Fine-tune colour adjustments at `timeSec`.
     * @param {Record<string, number>} partial
     * @param {number} [timeSec]
     */
    setAdjustments(partial, timeSec = this.now()) {
        const t = cleanTime(timeSec);
        const cur = this.activeInLane('adjustments', t);
        const next = { ...NEUTRAL_ADJUSTMENTS, ...(cur?.data || {}), ...partial };
        if (isNeutralAdjustments(next)) {
            return this.endLane('adjustments', t);
        }
        const label = adjustmentsLabel(next);
        if (cur) {
            cur.data = next;
            cur.label = label;
            this._commit(t);
            return cur;
        }
        return this.setLane({
            kind: 'adjustments',
            lane: 'adjustments',
            label,
            data: next,
        }, t);
    }

    /**
     * Set or clear one Face AR prop slot (`head`, `eyes`, `face`) at `timeSec`.
     * @param {'head'|'eyes'|'face'} slot
     * @param {string|null} propKey
     * @param {number} [timeSec]
     */
    setFaceProp(slot, propKey, timeSec = this.now()) {
        const t = cleanTime(timeSec);
        const lane = `face:${slot}`;
        if (!propKey || propKey === 'none') {
            return this.endLane(lane, t);
        }
        const prop = FACE_PROPS[/** @type {keyof typeof FACE_PROPS} */ (propKey)];
        if (!prop || prop.slot !== slot) return this.endLane(lane, t);
        return this.setLane({
            kind: 'face',
            lane,
            label: `Face: ${prop.label}`,
            data: { slot, prop: propKey },
        }, t);
    }

    /**
     * Apply or toggle off a 1-tap Face AR preset across head/eyes/face slots.
     * @param {string} presetKey
     * @param {number} [timeSec]
     */
    toggleFacePreset(presetKey, timeSec = this.now()) {
        const preset = FACE_PRESETS[/** @type {keyof typeof FACE_PRESETS} */ (presetKey)];
        if (!preset) return;
        const t = cleanTime(timeSec);
        const resolved = resolveTimelineAt(this.entries, t, this.duration()).faces;
        const target = {
            head: preset.head || null,
            eyes: preset.eyes || null,
            face: preset.face || null,
        };
        const same = resolved.head === target.head && resolved.eyes === target.eyes && resolved.face === target.face;
        for (const slot of /** @type {const} */ (['head', 'eyes', 'face'])) {
            const want = same ? null : target[slot];
            if (!want) {
                this._endSilently(`face:${slot}`, t);
            } else if (resolved[slot] !== want) {
                const prop = FACE_PROPS[/** @type {keyof typeof FACE_PROPS} */ (want)];
                if (prop) {
                    this._setLaneSilently({
                        kind: 'face',
                        lane: `face:${slot}`,
                        label: `Face: ${prop.label}`,
                        data: { slot, prop: want },
                    }, t);
                }
            }
        }
        this._commit(t);
    }

    /**
     * Set or clear the Frame / Border at `timeSec`.
     * @param {string|null} borderKey
     * @param {string[]} customBorder
     * @param {number} [timeSec]
     * @param {{updateInPlace?: boolean}} [options]
     */
    setBorder(borderKey, customBorder = [], timeSec = this.now(), { updateInPlace = false } = {}) {
        const t = cleanTime(timeSec);
        if (!borderKey || borderKey === 'none') return this.endLane('border', t);
        const label = borderLabel(borderKey, customBorder);
        const data = { border: borderKey, customBorder: [...customBorder] };
        if (updateInPlace) {
            const cur = this.activeInLane('border', t);
            if (cur) {
                cur.label = label;
                cur.data = data;
                this._commit(t);
                return cur;
            }
        }
        return this.setLane({ kind: 'border', lane: 'border', label, data }, t);
    }

    /**
     * Set or update the Caption at `timeSec`.
     * @param {string} text
     * @param {string} style
     * @param {number} [timeSec]
     */
    setCaption(text, style = 'script', timeSec = this.now()) {
        const t = cleanTime(timeSec);
        const trimmed = String(text ?? '').trim();
        if (!trimmed) return this.endLane('caption', t);
        const label = `💬 “${trimmed.slice(0, 26)}${trimmed.length > 26 ? '…' : ''}”`;
        const cur = this.activeInLane('caption', t);
        if (cur) {
            cur.label = label;
            cur.data = { caption: String(text ?? '').slice(0, 80), captionStyle: style };
            this._commit(t);
            return cur;
        }
        return this.setLane({
            kind: 'caption',
            lane: 'caption',
            label,
            data: { caption: String(text ?? '').slice(0, 80), captionStyle: style },
        }, t);
    }

    // --- Stickers -----------------------------------------------------------

    /**
     * Register a newly added StickerLayer sticker as a timed entry from `timeSec` → end.
     * @param {any} sticker
     * @param {number} [timeSec]
     * @returns {EffectEntry|null}
     */
    registerSticker(sticker, timeSec = this.now()) {
        if (!sticker) return null;
        const t = cleanTime(timeSec);
        sticker.startTime = t;
        sticker.endTime = null;
        const existing = this.entries.find((e) => e.kind === 'sticker' && e.stickerId === sticker.id);
        if (existing) {
            existing.startTime = t;
            existing.endTime = null;
            existing.label = describeSticker(sticker);
            this._commit(t);
            return existing;
        }
        const entry = this._createEntry({
            kind: 'sticker',
            lane: `sticker:${sticker.id}`,
            label: describeSticker(sticker),
            startTime: t,
            endTime: null,
            data: { stickerId: sticker.id },
            stickerId: sticker.id,
        });
        this._commit(t);
        return entry;
    }

    /** Keep a sticker entry's label synced after motion changes. @param {any} sticker */
    syncSticker(sticker) {
        if (!sticker) return;
        const entry = this.entries.find((e) => e.kind === 'sticker' && e.stickerId === sticker.id);
        if (!entry) return;
        const nextLabel = describeSticker(sticker);
        if (entry.label !== nextLabel) {
            entry.label = nextLabel;
            this._revision++;
            this.onChange?.();
        }
    }

    /**
     * Called when the user clicks Delete / × on a sticker on the video canvas or Stickers tab.
     * If later than its startTime, ends it at `timeSec` and returns `'ended'` so the caller
     * keeps it in the timeline; otherwise removes it permanently and returns `'removed'`.
     * @param {number} stickerId
     * @param {number} [timeSec]
     * @returns {'ended'|'removed'|'none'}
     */
    endOrRemoveSticker(stickerId, timeSec = this.now()) {
        const entry = this.entries.find((e) => e.kind === 'sticker' && e.stickerId === stickerId);
        const sticker = this.player?.stickers?.stickers?.find((/** @type {any} */ s) => s.id === stickerId);
        if (!entry || !sticker) return 'none';
        const t = cleanTime(timeSec);
        if (t - entry.startTime > SAME_MOMENT_EPS) {
            entry.endTime = t;
            sticker.endTime = t;
            if (this.player?.stickers?.selectedId === stickerId) this.player.stickers.select(null);
            this._commit(t);
            return 'ended';
        }
        this.entries = this.entries.filter((e) => e.id !== entry.id);
        this._revision++;
        this._lastAppliedKey = '';
        this.onChange?.();
        return 'removed';
    }

    /** Remove all sticker entries (when "Remove all stickers" is clicked). */
    removeAllStickers() {
        const before = this.entries.length;
        this.entries = this.entries.filter((e) => e.kind !== 'sticker');
        if (this.entries.length !== before) {
            this._commit(this.now());
        }
    }

    // --- Direct entry management (used by the "Show" view) ------------------

    /**
     * Edit an entry's start and/or end time directly from the Show view.
     * @param {number} entryId
     * @param {{startTime?: number, endTime?: number|null}} timing
     * @returns {{ok: boolean, error?: string}}
     */
    updateTiming(entryId, { startTime, endTime }) {
        const entry = this.entries.find((e) => e.id === entryId);
        if (!entry) return { ok: false, error: 'Effect not found.' };

        const dur = this.duration();
        const nextStart = startTime !== undefined ? cleanTime(startTime) : entry.startTime;
        let nextEnd = endTime !== undefined ? (endTime === null ? null : cleanTime(endTime)) : entry.endTime;
        if (dur > 0 && nextEnd !== null && nextEnd > dur) nextEnd = cleanTime(dur);

        if (nextStart < 0 || (dur > 0 && nextStart >= dur)) {
            return { ok: false, error: 'Start time must be inside the video.' };
        }
        if (nextEnd !== null && !(nextEnd > nextStart)) {
            return { ok: false, error: 'End time must be after start time.' };
        }

        entry.startTime = nextStart;
        entry.endTime = nextEnd;

        if (entry.kind === 'sticker' && entry.stickerId != null) {
            const sticker = this.player?.stickers?.stickers?.find((/** @type {any} */ s) => s.id === entry.stickerId);
            if (sticker) {
                sticker.startTime = nextStart;
                sticker.endTime = nextEnd;
            }
        }

        this._commit(this.now());
        return { ok: true };
    }

    /**
     * Permanently remove an entry from the timeline (from the Show view).
     * @param {number} entryId
     */
    removeEntry(entryId) {
        const idx = this.entries.findIndex((e) => e.id === entryId);
        if (idx === -1) return false;
        const [removed] = this.entries.splice(idx, 1);

        if (removed.kind === 'sticker' && removed.stickerId != null) {
            this.player?.stickers?.removeForce?.(removed.stickerId);
        }

        if (this.entries.length === 0) {
            this._clearLayers();
        }
        this._commit(this.now());
        return true;
    }

    /** Clear every timed entry and reset all player effect layers. */
    clear() {
        this.entries = [];
        this.activeLook = null;
        this.activeVibe = null;
        this._revision++;
        this._lastAppliedKey = '';
        this._clearLayers();
        this.onChange?.();
    }

    /**
     * Suspend or resume timeline application (used when EditPanel hides live effects).
     * @param {boolean} suspended
     */
    setSuspended(suspended) {
        const next = !!suspended;
        if (next === this._suspended) return;
        this._suspended = next;
        this._lastAppliedKey = '';
        if (next) {
            this._clearLayers({ preserveStickers: true });
            this.player?.stickers?.setSuppressed?.(true);
        } else {
            this.player?.stickers?.setSuppressed?.(false);
            if (this.entries.length) {
                this.applyAt(this.now(), { force: true });
            }
        }
    }

    // --- Applying to player layers at a given timestamp ---------------------

    /**
     * Sync VideoFilters, DecorationLayer, FaceLayer, and StickerLayer visibility
     * to the resolved state at `timeSec`.
     *
     * Fast-paths when the active entry set and revision are unchanged, so
     * calling this on every rendered video frame is effectively free.
     *
     * @param {number} timeSec
     * @param {{force?: boolean, fromRender?: boolean}} [options]
     * @returns {boolean} whether layer state changed
     */
    applyAt(timeSec, { force = false, fromRender = false } = {}) {
        if (this._suspended || !this.entries.length) return false;
        const t = Number.isFinite(timeSec) ? timeSec : 0;
        const resolved = resolveTimelineAt(this.entries, t, this.duration());
        const key = `${this._revision}|${resolved.activeIds.join(',')}`;
        if (!force && key === this._lastAppliedKey) return false;

        this._lastAppliedKey = key;
        this.activeLook = resolved.activeLook;
        this.activeVibe = resolved.activeVibe;

        const p = this.player;
        if (p?.videoFilters) {
            p.videoFilters.setState(resolved.filters);
        }
        if (p?.decorations) {
            p.decorations.applyState(resolved.decorations, { silent: true });
        }
        if (p?.faces) {
            p.faces.setProps?.(resolved.faces, { silent: true });
        }
        if (p?.stickers) {
            p.stickers.syncVisibility?.(t);
        }

        if (!fromRender) {
            p?.redraw?.({ overlaysChanged: true });
        }
        this.onChange?.();
        return true;
    }

    // --- Immutable export snapshot ------------------------------------------

    /**
     * Create a detached, immutable overlays bundle for `MediaProcessor.process`
     * so background export renders every timed entry cleanly at each frame's
     * timestamp even if the user keeps editing or resets the player afterwards.
     */
    createExportOverlays() {
        const p = this.player;
        const duration = this.duration();

        // Fallback: if no timeline entries exist, snapshot whatever is currently
        // set directly on the layers (e.g. programmatic API calls or camera mode).
        if (!this.entries.length) {
            const live = p?.videoFilters;
            const filters = live ? Object.assign(Object.create(Object.getPrototypeOf(live)), live) : null;
            return {
                filters,
                stickers: p?.stickers?.createExportDrawer?.() ?? p?.stickers ?? null,
                decorations: p?.decorations ?? null,
                faces: p?.faces ?? null,
            };
        }

        const snapshotEntries = this.entries.map(cloneEntry);
        const stubPlayer = {
            overlayTimeMs: () => 0,
            redraw() {},
            addRenderCallback() {},
            removeRenderCallback() {},
            announce: { filters() {} },
        };

        const filters = new VideoFilters(/** @type {any} */ ({ canvas: null, container: null, announce: { filters() {} } }));
        const decorations = new DecorationLayer(stubPlayer);
        const hasAnyFace = snapshotEntries.some((e) => e.kind === 'face');
        let faces = null;
        if (hasAnyFace) {
            faces = new FaceLayer(stubPlayer);
            if (p?.faces) {
                faces.fitY = p.faces.fitY;
                faces.fitScale = p.faces.fitScale;
                faces.eyeOffsetY = p.faces.eyeOffsetY;
                // Share the already-loaded worker/tracker so export does not re-download it.
                if (p.faces.tracker) {
                    faces.tracker = p.faces.tracker;
                    faces.status = p.faces.status;
                }
            }
        }

        const stickerIds = new Set(snapshotEntries.filter((e) => e.kind === 'sticker').map((e) => e.stickerId));
        const stickers = stickerIds.size > 0 && p?.stickers?.createExportDrawer
            ? p.stickers.createExportDrawer((/** @type {any} */ s) => stickerIds.has(s.id))
            : null;

        let lastKey = '';
        /** @param {number} timeSec */
        const applyAt = (timeSec) => {
            const resolved = resolveTimelineAt(snapshotEntries, timeSec, duration);
            const key = resolved.activeIds.join(',');
            if (key === lastKey) return;
            lastKey = key;
            filters.setState(resolved.filters);
            decorations.applyState(resolved.decorations, { silent: true });
            faces?.setProps?.(resolved.faces, { silent: true });
        };

        // Prime at t=0 so any upfront inspection sees valid state.
        applyAt(0);

        return { filters, stickers, decorations, faces, applyAt };
    }

    // --- internal helpers ---------------------------------------------------

    /**
     * @private
     * @param {{kind: EffectKind, lane: string, label: string, startTime: number, endTime: number|null, data: Record<string, any>, stickerId?: number}} spec
     */
    _createEntry({ kind, lane, label, startTime, endTime, data, stickerId }) {
        /** @type {EffectEntry} */
        const entry = {
            id: nextEntryId++,
            kind,
            lane,
            label,
            startTime,
            endTime,
            data: { ...data },
            ...(stickerId !== undefined ? { stickerId } : {}),
        };
        this.entries.push(entry);
        return entry;
    }

    /** @private */
    _endSilently(lane, timeSec) {
        const current = this.activeInLane(lane, timeSec);
        if (!current) return;
        if (timeSec - current.startTime <= SAME_MOMENT_EPS) {
            this.entries = this.entries.filter((e) => e.id !== current.id);
        } else {
            current.endTime = timeSec;
        }
    }

    /** @private */
    _setLaneSilently({ kind, lane, label, data }, timeSec) {
        const current = this.activeInLane(lane, timeSec);
        if (current) {
            if (timeSec - current.startTime <= SAME_MOMENT_EPS) {
                current.kind = kind;
                current.label = label;
                current.data = { ...data };
                return;
            }
            const inheritedEnd = current.endTime;
            current.endTime = timeSec;
            this._createEntry({ kind, lane, label, startTime: timeSec, endTime: inheritedEnd, data });
            return;
        }
        const nextLater = this.entries
            .filter((e) => e.lane === lane && e.startTime > timeSec + 0.0005)
            .sort((a, b) => a.startTime - b.startTime)[0];
        this._createEntry({ kind, lane, label, startTime: timeSec, endTime: nextLater ? nextLater.startTime : null, data });
    }

    /** @private */
    _clearLayers({ preserveStickers = false } = {}) {
        const p = this.player;
        p?.videoFilters?.reset();
        p?.decorations?.applyState({
            customRain: [],
            customBorder: p.decorations.customBorder,
        }, { silent: true });
        p?.faces?.clear?.({ silent: true });
        if (!preserveStickers) p?.stickers?.clear?.();
        p?.redraw?.({ overlaysChanged: true });
    }

    /** @private */
    _commit(timeSec) {
        this._revision++;
        this._lastAppliedKey = '';
        if (this.entries.length) {
            this.applyAt(timeSec, { force: true });
        } else {
            this.activeLook = null;
            this.activeVibe = null;
            this._clearLayers();
            this.onChange?.();
        }
    }
}

// --- label helpers ----------------------------------------------------------

/** @param {Record<string, any>} data */
function rainLabel(data) {
    if (data.vibe && SPRINKLE_VIBES[/** @type {keyof typeof SPRINKLE_VIBES} */ (data.vibe)]) {
        return SPRINKLE_VIBES[/** @type {keyof typeof SPRINKLE_VIBES} */ (data.vibe)].label;
    }
    if (data.rain === 'custom' && data.customRain?.length) {
        const names = data.customRain.slice(0, 3).map(glyphName).join(', ');
        return `✨ ${names}${data.customRain.length > 3 ? '…' : ''}`;
    }
    if (data.rain && RAIN_PRESETS[/** @type {keyof typeof RAIN_PRESETS} */ (data.rain)]) {
        return RAIN_PRESETS[/** @type {keyof typeof RAIN_PRESETS} */ (data.rain)].label;
    }
    return '✨ Sprinkle';
}

/** @param {string} key @param {number} intensity */
function gradeLabel(key, intensity) {
    const base = GRADES[/** @type {keyof typeof GRADES} */ (key)]?.label || key;
    return intensity < 100 ? `${base} (${intensity}%)` : base;
}

/** @param {string} key @param {string[]} customBorder */
function borderLabel(key, customBorder) {
    if (key === 'custom') {
        const chars = customBorder.slice(0, 4).map((e) => splitEmoji(e).char).join('');
        return `🖼️ Custom (${chars || 'emoji'})`;
    }
    return BORDER_PRESETS[/** @type {keyof typeof BORDER_PRESETS} */ (key)]?.label || `🖼️ ${key}`;
}

/** @param {Record<string, number>} adj */
function adjustmentsLabel(adj) {
    const parts = [];
    if (adj.temperature) parts.push(adj.temperature > 0 ? `Warm +${adj.temperature}` : `Cool ${adj.temperature}`);
    if (adj.brightness !== 100) parts.push(`Bright ${adj.brightness}%`);
    if (adj.contrast !== 100) parts.push(`Contrast ${adj.contrast}%`);
    if (adj.saturation !== 100) parts.push(`Sat ${adj.saturation}%`);
    if (adj.blur > 0) parts.push(`Blur ${adj.blur}px`);
    if (adj.invert > 0) parts.push(`Invert ${adj.invert}%`);
    if (adj.sepia > 0) parts.push(`Sepia ${adj.sepia}%`);
    if (adj.grayscale > 0) parts.push(`Gray ${adj.grayscale}%`);
    if (adj.hueRotate !== 0) parts.push(`Hue ${adj.hueRotate}°`);
    return parts.length ? `🎚️ ${parts.slice(0, 2).join(', ')}${parts.length > 2 ? '…' : ''}` : '🎚️ Colour tune';
}
