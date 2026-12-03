import { Modal } from '../../Modal.js';
import { MediaProcessor } from '../../../processing/MediaProcessor.js';
import { MediaMetadata } from '../../../shared/utils/MediaMetadata.js';
import { runMenuJob } from '../core/MenuJob.js';
import { installTemplates } from '../core/Templates.js';
import { isAudioItem } from '../../player/PlaylistItemKind.js';
import combineAvTemplates from '../templates/combine-av.html?raw';

installTemplates(combineAvTemplates);

/**
 * Combine Audio/Video Menu Handler
 * Muxes the video track of one playlist item with the audio track of another,
 * without re-encoding either stream (Mediabunny composable conversions).
 */
export class CombineAVMenu {
    /**
     * Initialize and open Combine Audio/Video modal
     * @param {Playlist} playlist - Playlist instance
     */
    static async init(playlist) {
        const contentTemplate = document.getElementById('combine-av-modal-content-template');
        const footerTemplate = document.getElementById('combine-av-modal-footer-template');

        if (!contentTemplate || !footerTemplate) return;

        const modal = new Modal({ maxWidth: '520px' });
        modal.setTitle('Combine Audio/Video');
        modal.setBody(contentTemplate.content.cloneNode(true));
        modal.setFooter(footerTemplate.content.cloneNode(true));

        const modalContent = modal.modal;
        const videoSelect = modalContent.querySelector('.combine-video-select');
        const audioSelect = modalContent.querySelector('.combine-audio-select');
        const formatSelect = modalContent.querySelector('.combine-format-select');
        const combineBtn = modalContent.querySelector('.combine-btn');
        const errorMessage = modalContent.querySelector('.error-message');
        const emptyState = modalContent.querySelector('.combine-empty-state');

        const isFile = (item) => {
            if (item.isStream || item.isLive || item.isYouTube) return false;
            if (/\.gif$/i.test(item.title || '')) return false;
            if (item.url && (item.url.includes('.m3u8') || item.url.includes('/hls/'))) return false;
            return true;
        };

        const isValidVideo = (item) => {
            if (!isFile(item)) return false;
            if (isAudioItem(item)) return false;
            const itemType = item.type || item.mimeType || item.fileType || '';
            if (itemType.startsWith('audio')) return false;
            return true;
        };

        const playableItems = playlist.items.filter(isFile);
        const videoItems = playlist.items.filter(isValidVideo);

        const ready = playableItems.length >= 2 && videoItems.length > 0;
        emptyState.classList.toggle('hidden', ready);
        combineBtn.disabled = !ready;

        const populateSelect = (select, items) => {
            select.innerHTML = '';
            items.forEach((item, idx) => {
                const option = document.createElement('option');
                option.value = String(idx);
                option.textContent = item.path || item.title;
                select.appendChild(option);
            });
        };

        populateSelect(videoSelect, videoItems);
        populateSelect(audioSelect, playableItems);
        // Start from a pair that makes sense: the video being played, and the
        // sound of some other file, an audio file if there is one.
        const playing = videoItems.indexOf(playlist.items[playlist.activeIndex]);
        if (playing >= 0) videoSelect.value = String(playing);
        const video = videoItems[parseInt(videoSelect.value, 10)];
        const audio = playableItems.find(i => i !== video && !videoItems.includes(i)) ?? playableItems.find(i => i !== video);
        if (audio) audioSelect.value = String(playableItems.indexOf(audio));

        modal.open();

        combineBtn.addEventListener('click', async () => {
            const videoItem = videoItems[parseInt(videoSelect.value, 10)];
            const audioItem = playableItems[parseInt(audioSelect.value, 10)];
            if (!videoItem || !audioItem) return;
            if (videoItem === audioItem) {
                errorMessage.textContent = 'Choose two different files.';
                errorMessage.classList.remove('hidden');
                return;
            }

            const format = formatSelect.value;

            // The button stays locked after a success, so the same pair is
            // not combined twice.
            combineBtn.disabled = true;
            combineBtn.innerHTML = '<span class="spinner-sm border-2 border-current border-t-transparent rounded-full w-4 h-4 animate-spin mr-xs"></span> Combining...';

            const outcome = await runMenuJob({
                name: 'Combine A/V',
                subject: videoItem.title,
                background: true,
                modal,
                work: async ({ signal, onProgress }) => {
                    const videoBlob = await MediaMetadata.getSourceBlob(videoItem, () => playlist.save());
                    const audioBlob = await MediaMetadata.getSourceBlob(audioItem, () => playlist.save());
                    return MediaProcessor.combineAudioVideo({
                        videoSource: videoBlob,
                        audioSource: audioBlob,
                        format,
                        onProgress,
                        signal,
                    });
                },
                done: async (combinedBlob) => {
                    // The dialog is closed by now (a background job); the
                    // result goes in after the video, and the job tray
                    // offers it (download, edit).
                    const anchor = videoItem;
                    const filename = `combined-${new Date().toISOString().replace(/[:.]/g, '-')}.${format}`;
                    const basePath = anchor?.path || anchor?.title || '';
                    const parentPath = basePath.includes('/') ? basePath.substring(0, basePath.lastIndexOf('/')) : '';
                    const { item: newItem } = playlist.insertProcessedItem(anchor, combinedBlob, filename, {
                        type: `video/${format}`,
                        duration: null,
                        extra: { path: parentPath ? `${parentPath}/${filename}` : filename },
                    });
                    await playlist.ensureMetadata(newItem);
                },
            });
            if (!outcome.ok) {
                combineBtn.disabled = false;
                combineBtn.innerHTML = '<span class="mr-xs">Combine</span><svg width="16" height="16" fill="currentColor"><use href="assets/icons/sprite.svg#icon-audio"></use></svg>';
            }
        });
    }
}
