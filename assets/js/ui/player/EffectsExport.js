// @ts-check
/**
 * EffectsExport - immediately exports the currently playing video with every
 * timed effect from Magic Studio (and any loaded subtitle tracks) baked in.
 *
 * Replaces the old standalone Export FX tool in the Edit menu so users export
 * straight from the Effects panel's fixed bottom bar without switching panels.
 */
import { MediaProcessor } from '../../processing/MediaProcessor.js';
import { MediaMetadata } from '../../shared/utils/MediaMetadata.js';
import { JobQueue } from '../../shared/services/JobQueue.js';
import { Toast } from '../../shared/utils/Toast.js';
import { formatTime, parseTime } from '../../shared/utils/mediaUtils.js';

/**
 * Whether the current player + playlist state can generate an effects export.
 * @param {any} player
 * @returns {{canExport: boolean, reason: string, item: any, playlist: any, hasEffects: boolean, subtitleTracks: any[]}}
 */
export function getEffectsExportState(player) {
    const playlist = player?.effectsHost?.playlist ?? null;
    const item = playlist && playlist.activeIndex >= 0 ? playlist.items?.[playlist.activeIndex] : null;
    const timeline = player?.effectsTimeline;
    const hasTimeline = !!timeline?.hasEntries?.();
    const hasLive = !!(
        player?.videoFilters?.isActive?.()
        || player?.decorations?.isActive?.()
        || player?.faces?.isActive?.()
        || (player?.stickers?.stickers?.length || 0) > 0
    );
    const hasEffects = hasTimeline || hasLive;
    const subtitleTracks = (player?.subtitles?.tracks ?? []).filter((/** @type {any} */ t) => t.cues?.length);

    if (player?.isStreamMode || item?.isStream || item?.isLive) {
        return { canExport: false, reason: 'Live streams and camera feeds are recorded live instead.', item, playlist, hasEffects, subtitleTracks };
    }
    if (!playlist || !item) {
        return { canExport: false, reason: 'Load a video in the playlist to generate an exported copy.', item, playlist, hasEffects, subtitleTracks };
    }
    if (item.isYouTube) {
        return { canExport: false, reason: 'YouTube videos cannot be exported.', item, playlist, hasEffects, subtitleTracks };
    }
    if (!hasEffects && !subtitleTracks.length) {
        return { canExport: false, reason: 'Add at least one effect before generating.', item, playlist, hasEffects, subtitleTracks };
    }
    return { canExport: true, reason: '', item, playlist, hasEffects, subtitleTracks };
}

/**
 * Start baking the active video's timed effects immediately via JobQueue.
 * @param {any} player
 * @returns {{ok: boolean, job?: any, finished?: Promise<any>}}
 */
export function generateEffectsVideo(player) {
    const state = getEffectsExportState(player);
    if (!state.canExport) {
        if (state.reason) Toast.show(state.reason, 3000);
        return { ok: false };
    }

    const { item, playlist, subtitleTracks } = state;
    const overlays = player.effectsTimeline
        ? player.effectsTimeline.createExportOverlays()
        : {
            filters: player.videoFilters
                ? Object.assign(Object.create(Object.getPrototypeOf(player.videoFilters)), player.videoFilters)
                : null,
            stickers: player.stickers?.createExportDrawer?.() ?? player.stickers ?? null,
            decorations: player.decorations ?? null,
            faces: player.faces ?? null,
        };

    const subtitlesPayload = subtitleTracks.length
        ? subtitleTracks.map((/** @type {any} */ t) => ({ name: t.name, cues: t.cues }))
        : null;

    const durationSec = Number.isFinite(player.duration) && player.duration > 0
        ? player.duration
        : (typeof item.duration === 'string' && item.duration !== '--:--' ? (parseTime(item.duration) ?? 0) : 0);

    const { job, finished } = JobQueue.add({
        name: 'Export FX',
        subject: item.title,
        failureText: (err) => err?.message || 'Export failed.',
        work: async ({ signal, onProgress }) => {
            await playlist.ensureMetadata?.(item);
            const source = await MediaMetadata.getSourceBlob(item, () => playlist.save());
            const blob = await MediaProcessor.process({
                source,
                format: 'mp4',
                quality: 100,
                overlays,
                subtitles: subtitlesPayload,
                onProgress,
                signal,
            });
            return { blob };
        },
        done: ({ blob }) => {
            const base = item.title.replace(/\.[^/.]+$/, '');
            const filename = `${base} - effects.mp4`;
            playlist.insertProcessedItem(item, blob, filename, {
                type: 'video/mp4',
                ...(durationSec > 0 ? { duration: formatTime(durationSec) } : {}),
            });
        },
    });

    Toast.show('Generating video with effects…', 2500);
    return { ok: true, job, finished };
}
