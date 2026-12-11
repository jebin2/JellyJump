import { AppError } from '../../../shared/errors/AppError.js';
import { Logger } from "../../../shared/utils/Logger.js";
import { openToolSurface } from '../core/MenuFactory.js';
import { MediaProcessor } from '../../../processing/MediaProcessor.js';
import { MediaMetadata } from '../../../shared/utils/MediaMetadata.js';
import { CustomDropdown } from '../../../shared/utils/CustomDropdown.js';
import { runMenuJob } from '../core/MenuJob.js';
import { html } from '../../../shared/utils/html.js';
import { Toast } from '../../../shared/utils/Toast.js';
import { installTemplates } from '../core/Templates.js';
import tracksTemplates from '../templates/tracks.html?raw';
import {
    AUDIO_PRESETS, DEFAULT_AUDIO_PRESET, audioPreset, planAudioExtraction, estimateAudioBytes, formatAudioSize,
} from '../../../processing/tracks/AudioPresets.js';
import {
    VIDEO_PRESETS, DEFAULT_VIDEO_PRESET, videoPreset, planVideo, estimateVideoBitrate, estimateVideoBytes,
} from '../../../processing/tracks/VideoPresets.js';

installTemplates(tracksTemplates);

/**
 * Track Manager Menu Handler
 * Handles video/audio track extraction and management
 */
export class TrackManagerMenu {
    /**
     * Initialize and open Track Manager modal
     * @param {Object} item - Playlist item
     * @param {Playlist} playlist - Playlist instance
     */
    static async init(item, playlist) {
        const template = document.getElementById('track-management-content-template');
        const footerTemplate = document.getElementById('track-management-footer-template');
        if (!template || !footerTemplate) return;

        const modal = openToolSurface({ maxWidth: '700px' });
        modal.setTitle('Video & Audio Tracks');
        modal.setBody(template.content.cloneNode(true));
        modal.setFooter(footerTemplate.content.cloneNode(true));

        const modalContent = modal.modal;

        // Populate Source Info
        const sourceFilename = modalContent.querySelector('.source-filename');
        sourceFilename.textContent = `Source: ${item.title}`;

        // Close button in footer. The panel has its own way back.
        const closeBtn = modal.querySelector('.mb-modal-close-btn');
        if (closeBtn && modal.isPanel) closeBtn.remove();
        else if (closeBtn) closeBtn.addEventListener('click', () => modal.close());

        modal.open();

        // Fetch Tracks
        try {
            // Ensure metadata (including tracks) is loaded/cached
            await playlist.ensureMetadata(item);

            // Hide loading, show content
            modalContent.querySelector('.tracks-loading').classList.add('hidden');
            modalContent.querySelector('.tracks-content').classList.remove('hidden');

            // Use cached tracks
            const tracks = {
                video: item.videoTracks || [],
                audio: item.audioTracks || []
            };

            this.renderTracks(tracks, item, modalContent, playlist, modal);
        } catch (e) {
            Logger.error('Failed to load tracks:', e);

            // Check if this is a "no source" error (file missing from IndexedDB and no URL)
            if (AppError.from(e).code === 'FILE_MISSING') {
                modal.close();

                // Show user-friendly popup
                Toast.show(`"${item.title}" is no longer available (the browser's storage may have been cleared), so it was removed from the playlist.`, 6000, true);

                // Remove the item from playlist
                const itemIndex = playlist.items.indexOf(item);
                if (itemIndex !== -1) {
                    playlist.removeItem(itemIndex);
                    Logger.log(`[TrackManagerMenu] Removed unavailable item: ${item.title}`);
                }
                return;
            }

            modalContent.querySelector('.tracks-loading').classList.add('hidden');
            modalContent.querySelector('.mb-modal-body').insertAdjacentHTML('beforeend', String(html`<div class="p-md text-danger">Failed to load tracks: ${e.message}</div>`));
        }
    }

    /**
     * Render tracks in the modal
     * @param {Object} tracks 
     * @param {Object} item 
     * @param {HTMLElement} modalContent 
     * @param {Playlist} playlist
     * @param {Modal} modalInstance
     * @private
     */
    static renderTracks(tracks, item, modalContent, playlist, modalInstance) {
        const videoList = modalContent.querySelector('.video-track-list');
        const audioList = modalContent.querySelector('.audio-track-list');
        const videoCount = modalContent.querySelector('.video-tracks-section .track-count');
        const audioCount = modalContent.querySelector('.audio-tracks-section .track-count');
        const noVideoMsg = modalContent.querySelector('.video-tracks-section .no-tracks-message');
        const noAudioMsg = modalContent.querySelector('.audio-tracks-section .no-tracks-message');

        videoCount.textContent = tracks.video.length;
        audioCount.textContent = tracks.audio.length;

        if (tracks.video.length === 0) noVideoMsg.classList.remove('hidden');
        if (tracks.audio.length === 0) noAudioMsg.classList.remove('hidden');

        const cardTemplate = document.getElementById('track-card-template');
        const dropdowns = [];

        const renderList = (list, trackList, type) => {
            list.forEach((track, i) => {
                const card = cardTemplate.content.cloneNode(true);
                const el = card.querySelector('.track-card');

                el.querySelector('.track-index').textContent = i + 1;
                el.querySelector('.meta-codec').textContent = track.codecString || track.codec || 'Unknown';
                el.querySelector('.meta-language').textContent = track.language || 'und';

                let details = '';
                if (type === 'video') {
                    details = `${track.width}x${track.height}`;
                } else {
                    details = `${track.channels}ch, ${track.sampleRate}Hz`;
                }
                el.querySelector('.meta-details').textContent = details;

                // Events
                const downloadBtn = el.querySelector('.download-track-btn');
                const addToPlaylistBtn = el.querySelector('.add-to-playlist-btn');

                // Speed dropdown (using custom dropdown utility)
                const speedBtn = el.querySelector('[data-speed-btn]');
                const speedMenu = el.querySelector('[data-speed-menu]');
                const speedDropdown = CustomDropdown.init({
                    button: speedBtn,
                    menu: speedMenu,
                    initialValue: '1'
                });
                dropdowns.push(speedDropdown);

                // What to save it as, Best picked to begin with.
                const pickAudio = type === 'audio' ? this.renderAudioPresets(el, track) : null;
                const pickVideo = type === 'video' ? this.renderVideoPresets(el, track, item, tracks.audio) : null;

                const extract = async (addToPlaylist) => {
                    const speed = parseFloat(speedDropdown.getValue());
                    const videoPresetId = pickVideo?.();
                    if (videoPresetId && videoPresetId !== 'raw') {
                        if (speed !== 1) {
                            Toast.show('Speed changes work with Raw. Pick Raw, or set the speed back to 1x.', 5000, true);
                            return;
                        }
                        await this.extractVideoWithPreset({ item, trackIndex: i, presetId: videoPresetId, addToPlaylist, modalInstance, playlist });
                        return;
                    }
                    const { format, bitrate } = pickAudio ? pickAudio() : { format: 'mp4', bitrate: null };
                    if (addToPlaylist) {
                        const newFilename = this.outputFilename({ item, trackType: type, trackIndex: i, format, speed, bitrate });
                        if (playlist.items.some(it => it.title === newFilename)) {
                            Toast.show(`"${newFilename}" is already in the playlist.`, 4000, true);
                            return;
                        }
                    }
                    this.extractTrack({
                        index: playlist.items.indexOf(item),
                        trackIndex: i,
                        trackType: type,
                        format,
                        bitrate,
                        addToPlaylist,
                        speed,
                        modalInstance,
                        playlist
                    });
                };

                downloadBtn.addEventListener('click', () => extract(false));
                addToPlaylistBtn.addEventListener('click', () => extract(true));

                trackList.appendChild(el);
            });
        };

        renderList(tracks.video, videoList, 'video');
        renderList(tracks.audio, audioList, 'audio');

        // Register dropdown cleanup on modal close
        modalInstance.onCleanup(() => {
            dropdowns.forEach(d => d.destroy());
        });
    }

    /**
     * A row of Save-as buttons on a card, one picked at a time, and the line
     * under it saying what the picked one makes.
     * @param {HTMLElement} card
     * @param {ReadonlyArray<{ id: string, label: string, hint: string }>} presets
     * @param {string} initial
     * @param {(id: string) => string} describe - the line under the buttons
     * @returns {() => string} the id picked now
     * @private
     */
    static renderPresetRow(card, presets, initial, describe) {
        const box = card.querySelector('.track-preset');
        const options = card.querySelector('.track-preset-options');
        const hint = card.querySelector('.track-preset-hint');
        let picked = initial;

        const buttons = presets.map((preset) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'track-preset-btn';
            btn.setAttribute('role', 'radio');
            btn.dataset.preset = preset.id;
            btn.textContent = preset.label;
            btn.title = preset.hint;
            btn.addEventListener('click', () => pick(preset.id));
            options.appendChild(btn);
            return btn;
        });

        /** @param {string} id */
        const pick = (id) => {
            picked = presets.some(p => p.id === id) ? id : initial;
            for (const btn of buttons) {
                const on = btn.dataset.preset === picked;
                btn.setAttribute('aria-checked', String(on));
                btn.tabIndex = on ? 0 : -1;
            }
            hint.textContent = describe(picked);
        };

        // Arrow keys move along the group, as in any radio group.
        options.addEventListener('keydown', (e) => {
            const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
            if (!step) return;
            e.preventDefault();
            const at = presets.findIndex(p => p.id === picked);
            const next = presets[(at + step + presets.length) % presets.length];
            pick(next.id);
            buttons.find(b => b.dataset.preset === next.id)?.focus();
        });

        pick(picked);
        box.classList.remove('hidden');
        return () => picked;
    }

    /**
     * The Save-as buttons on an audio track's card.
     * @param {HTMLElement} card
     * @param {Object} track - from the playlist item's audioTracks
     * @returns {() => import('../../../processing/tracks/AudioPresets.js').AudioPlan} what the one picked now does
     * @private
     */
    static renderAudioPresets(card, track) {
        const picked = this.renderPresetRow(card, AUDIO_PRESETS, DEFAULT_AUDIO_PRESET, (id) => {
            const preset = audioPreset(id);
            const plan = planAudioExtraction(id, track);
            if (preset.id === 'raw') {
                const codec = track.codecString || track.codec || 'unknown';
                return `${preset.hint}: ${codec}, ${track.channels}ch · .${plan.format}`;
            }
            const size = formatAudioSize(estimateAudioBytes(plan.bitrate, track.duration));
            return [plan.note || preset.hint, '.m4a', size].filter(Boolean).join(' · ');
        });
        return () => planAudioExtraction(picked(), track);
    }

    /**
     * The Save-as buttons on a video track's card. The plan shown is the
     * playlist's view of the file; the job measures the file itself and may
     * decide a little differently (a copy where this guessed an encode).
     * @param {HTMLElement} card
     * @param {Object} track - from the playlist item's videoTracks
     * @param {Object} item - the playlist item
     * @param {Object[]} audioTracks
     * @returns {() => string} the preset picked now
     * @private
     */
    static renderVideoPresets(card, track, item, audioTracks) {
        const info = item.videoInfo || {};
        const duration = track.duration || item.duration;
        const sourceBitrate = estimateVideoBitrate(item.fileSize, duration, audioTracks) || info.bitrate || 0;
        const src = {
            codec: track.codec, codecString: track.codecString,
            width: track.width || info.width, height: track.height || info.height,
            fps: info.fps, bitrate: sourceBitrate, decodable: info.decodable,
        };
        const audio = audioTracks[0] ?? null;
        return this.renderPresetRow(card, VIDEO_PRESETS, DEFAULT_VIDEO_PRESET, (id) => {
            const preset = videoPreset(id);
            const plan = planVideo(id, src);
            if (plan.mode === 'raw') return `${preset.hint} · .mp4`;
            const what = plan.mode === 'encode'
                ? `H.264 ${plan.height}p ~${((plan.bitrate ?? 0) / 1e6).toFixed(1)} Mbps + AAC`
                : plan.note;
            const size = formatAudioSize(estimateVideoBytes(plan, sourceBitrate, duration, audio));
            return [what, audio ? `audio: track ${audioTracks.indexOf(audio) + 1}${audio.language && audio.language !== 'und' ? ` (${audio.language})` : ''}` : 'no audio', '.mp4', size]
                .filter(Boolean).join(' · ');
        });
    }

    /**
     * Save a video track by a preset: video and one audio track as one .mp4.
     *
     * Downloaded, it is written straight to a file the user picks where the
     * browser can (the desktop app, Chrome, Edge), so a film never has to fit
     * in memory. Added to the playlist, it is made in memory like every tool's.
     * @param {{ item: any, trackIndex: number, presetId: string, addToPlaylist: boolean, modalInstance: any, playlist: any }} options
     * @private
     */
    static async extractVideoWithPreset({ item, trackIndex, presetId, addToPlaylist, modalInstance, playlist }) {
        const preset = videoPreset(presetId);
        const filename = `${item.title.replace(/\.[^/.]+$/, '')} (${preset.id[0].toUpperCase()}${preset.id.slice(1)}).mp4`;

        if (addToPlaylist && playlist.items.some((/** @type {any} */ it) => it.title === filename)) {
            Toast.show(`"${filename}" is already in the playlist.`, 4000, true);
            return;
        }

        // The picker needs this click, so it is asked for before the job is queued.
        let fileHandle = null;
        if (!addToPlaylist && typeof window !== 'undefined' && 'showSaveFilePicker' in window) {
            try {
                fileHandle = await /** @type {any} */ (window).showSaveFilePicker({
                    suggestedName: filename,
                    types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }],
                });
            } catch (e) {
                if (/** @type {any} */ (e)?.name !== 'AbortError') Logger.error('Save picker failed:', e);
                return;
            }
        }

        await runMenuJob({
            name: `${preset.label.replace('★ ', '')} video`,
            subject: item.title,
            background: true,
            keepOpen: true,
            modal: modalInstance,
            work: async ({ signal, onProgress }) => {
                const source = await MediaMetadata.getSourceBlob(item, () => playlist.save());
                const writable = fileHandle ? await fileHandle.createWritable() : null;
                return MediaProcessor.extractVideoPreset({ source, trackIndex, presetId, writable, onProgress, signal });
            },
            done: ({ blob, plan }) => {
                const how = plan.mode === 'copy' ? 'video kept as is, audio made small' : `H.264 ${plan.height}p`;
                if (!blob) {
                    Toast.show(`Saved "${fileHandle?.name ?? filename}" (${how}).`, 5000);
                    return;
                }
                if (addToPlaylist) {
                    playlist.insertProcessedItem(item, blob, filename, { mediaType: 'video' });
                    Toast.show(`Added "${filename}" (${how}).`, 4000);
                } else {
                    this.downloadBlob(blob, filename);
                }
            },
        });
    }

    /**
     * @param {Blob} blob @param {string} filename
     * @private
     */
    static downloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        // After the click has been handled: revoking at once can cancel it.
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }

    /**
     * The name of what a track is saved as: "<title>-audio-track1[-192k][-1.5x].m4a".
     * The bitrate is in it so the same track saved two ways makes two files.
     * @param {{ item: any, trackType: string, trackIndex: number, format: string, speed: number, bitrate?: number|null }} options
     * @private
     */
    static outputFilename({ item, trackType, trackIndex, format, speed, bitrate = null }) {
        const bitrateSuffix = bitrate ? `-${Math.round(bitrate / 1000)}k` : '';
        const speedSuffix = speed !== 1 ? `-${speed}x` : '';
        return `${item.title.replace(/\.[^/.]+$/, "")}-${trackType}-track${trackIndex + 1}${bitrateSuffix}${speedSuffix}.${format}`;
    }

    /**
     * Extract track
     * @param {Object} options
     * @private
     */
    static async extractTrack({ index, trackIndex, trackType, format, bitrate = null, addToPlaylist, speed, modalInstance, playlist }) {
        const item = playlist.items[index];
        const modal = modalInstance.modal;

        // In the background like every tool's job, but the dialog stays open:
        // it lists every track, and taking more than one is the usual case.
        await runMenuJob({
            name: bitrate
                ? `Encode audio track ${trackIndex + 1} (${Math.round(bitrate / 1000)} kbps)`
                : `Extract ${trackType} track ${trackIndex + 1}`,
            subject: item.title,
            background: true,
            keepOpen: true,
            modal: modalInstance,
            work: async ({ signal, onProgress }) => {
                const source = await MediaMetadata.getSourceBlob(item, () => playlist.save());
                return MediaProcessor.extractTrack({ source, trackIndex, trackType, format, speed, bitrate, onProgress, signal });
            },
            done: (blob) => this.handleExtractionSuccess({
                blob, originalItem: item, trackType, trackIndex, format, bitrate, addToPlaylist, speed, playlist, modal,
            }),
        });
    }

    /**
     * Handle extraction success
     * @param {Object} options
     * @private
     */
    static handleExtractionSuccess({ blob, originalItem, trackType, trackIndex, format, bitrate = null, addToPlaylist, speed, playlist, modal }) {
        const newFilename = this.outputFilename({ item: originalItem, trackType, trackIndex, format, speed, bitrate });

        const progressSection = modal.querySelector('.progress-section');
        const successMessage = modal.querySelector('.success-message');

        if (addToPlaylist) {
            const customPath = (originalItem.path || originalItem.title).includes('/')
                ? (originalItem.path.split('/').slice(0, -1).join('/') + '/' + newFilename)
                : (originalItem.title + '/' + newFilename);

            const index = playlist.items.indexOf(originalItem);
            playlist.insertProcessedItem(originalItem, blob, newFilename, {
                mediaType: trackType === 'video' ? 'video' : 'audio',
                extra: {
                    path: customPath,
                    isAudioOnly: trackType === 'audio',
                },
            });

            // Success feedback
            successMessage.classList.remove('hidden');
            progressSection.classList.add('hidden');

            // Scroll to new item
            setTimeout(() => {
                const newEl = playlist.container.querySelector(`[data-index="${index + 1}"]`);
                if (newEl) newEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }, 100);
        } else {
            // Trigger Download
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = newFilename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);

            // Hide progress
            progressSection.classList.add('hidden');
        }
    }
}
