import { Logger } from "../../../shared/utils/Logger.js";
import { Modal } from '../../Modal.js';
import { MediaProcessor } from '../../../processing/MediaProcessor.js';
import { MediaMetadata } from '../../../shared/utils/MediaMetadata.js';
import { runMenuJob } from '../core/MenuJob.js';
import { moveButtons } from '../core/MoveButtons.js';
import { Toast } from '../../../shared/utils/Toast.js';
import { installTemplates } from '../core/Templates.js';
import { isAudioItem } from '../../player/PlaylistItemKind.js';
import mergeTemplates from '../templates/merge.html?raw';

installTemplates(mergeTemplates);

/**
 * Merge Menu Handler
 * Handles video merging/concatenation with drag-and-drop ordering
 */
export class MergeMenu {
    /**
     * Initialize and open Merge modal
     * @param {Object} item - Playlist item
     * @param {Playlist} playlist - Playlist instance
     */
    static async init(item, playlist) {
        const contentTemplate = document.getElementById('merge-modal-content-template');
        const footerTemplate = document.getElementById('merge-modal-footer-template');
        const itemTemplate = document.getElementById('merge-item-template');

        if (!contentTemplate || !footerTemplate || !itemTemplate) return;

        const modal = new Modal({ maxWidth: '900px' });
        modal.setTitle('Merge Videos');
        modal.setBody(contentTemplate.content.cloneNode(true));
        modal.setFooter(footerTemplate.content.cloneNode(true));

        const modalContent = modal.modal;
        const availableList = modalContent.querySelector('.available-list');
        const selectedList = modalContent.querySelector('.selected-list');
        const mergeBtn = modalContent.querySelector('.merge-btn');
        const selectionCount = modalContent.querySelector('.selection-count');
        const emptySelectionState = modalContent.querySelector('.empty-selection-state');

        // Resolution controls
        const widthInput = modalContent.querySelector('#merge-width');
        const heightInput = modalContent.querySelector('#merge-height');
        const maxResolutionHint = modalContent.querySelector('.max-resolution-hint');
        const scaleSelect = modalContent.querySelector('.scale-select');
        const bgColorInput = modalContent.querySelector('#merge-bg-color');

        // State
        const selectedVideos = []; // Array of playlist items

        // Helper: Detect Max Resolution
        const detectMaxResolution = async () => {
            if (selectedVideos.length === 0) {
                widthInput.value = '';
                heightInput.value = '';
                maxResolutionHint.textContent = 'Select videos to detect resolution';
                return;
            }

            maxResolutionHint.textContent = 'Detecting resolution...';

            let maxWidth = 0;
            let maxHeight = 0;

            for (const item of selectedVideos) {
                if (!item.videoInfo) {
                    item.duration = 'Loading...';
                    renderSelected();

                    await playlist.ensureMetadata(item);
                    renderSelected();
                } else {
                    await playlist.ensureMetadata(item);
                }

                if (item.videoInfo) {
                    maxWidth = Math.max(maxWidth, item.videoInfo.width);
                    maxHeight = Math.max(maxHeight, item.videoInfo.height);
                }
            }

            if (maxWidth > 0 && maxHeight > 0) {
                // The encoder takes even sizes only.
                widthInput.value = Math.ceil(maxWidth / 2) * 2;
                heightInput.value = Math.ceil(maxHeight / 2) * 2;
                maxResolutionHint.textContent = `Max detected: ${maxWidth}×${maxHeight}`;
            } else {
                maxResolutionHint.textContent = 'Could not detect resolution';
            }
        };

        // Helper: Update UI
        const updateUI = async () => {
            selectionCount.textContent = `${selectedVideos.length} selected`;

            if (selectedVideos.length >= 2) {
                mergeBtn.removeAttribute('disabled');
            } else {
                mergeBtn.setAttribute('disabled', 'true');
            }

            if (selectedVideos.length > 0) {
                emptySelectionState.classList.add('hidden');
            } else {
                emptySelectionState.classList.remove('hidden');
            }

            await detectMaxResolution();
        };

        // Helper: Check if item is a valid video (not a stream/live)
        const isValidVideo = (item) => {
            // Exclude streams and live content
            if (item.isStream || item.isLive) return false;
            if (item.url && (item.url.includes('.m3u8') || item.url.includes('/hls/'))) return false;

            // Exclude audio files
            if (isAudioItem(item)) return false;

            // A GIF made here is listed as a video, but there is no video in it
            if (/\.gif$/i.test(item.title || '')) return false;

            // Check by type/mimeType/fileType properties
            const itemType = item.type || item.mimeType || item.fileType || '';
            if (itemType.startsWith('video')) return true;  // handles 'video' and 'video/mp4'
            if (itemType.startsWith('audio')) return false;

            // Check by file extension
            const filename = item.title || item.path || item.url || '';
            const videoExtensions = /\.(mp4|webm|mov|avi|mkv|m4v|flv|wmv|ogv)$/i;
            const audioExtensions = /\.(mp3|wav|flac|aac|ogg|m4a|opus|wma)$/i;

            if (videoExtensions.test(filename)) return true;
            if (audioExtensions.test(filename)) return false;

            // Check by file object
            if (item.file && item.file.type) {
                if (item.file.type.startsWith('video')) return true;
                if (item.file.type.startsWith('audio')) return false;
            }

            // If no stream/audio markers and no clear audio extension, assume it's a video
            // This catches items without type info like remotely loaded videos
            return true;
        };

        // Helper: Render Available Videos
        const renderAvailable = () => {
            availableList.innerHTML = '';

            // Filter video items only (exclude streams/live)
            const videoItems = playlist.items.filter(isValidVideo);

            if (videoItems.length === 0) {
                availableList.innerHTML = '<div class="empty-state text-center p-md text-muted text-sm italic">No videos available</div>';
                return;
            }

            videoItems.forEach((item, idx) => {
                const el = itemTemplate.content.cloneNode(true).querySelector('.merge-item');
                el.querySelector('.remove-item-btn').remove();

                const titleEl = el.querySelector('.item-title');
                // Show path if item is in a folder, otherwise just title
                const displayPath = item.path || item.title;
                const hasFolder = displayPath && displayPath.includes('/');
                titleEl.textContent = hasFolder ? displayPath : item.title;
                titleEl.title = displayPath || item.title;
                el.querySelector('.item-dur').textContent = item.duration || '--:--';

                const isSelected = selectedVideos.includes(item);
                if (isSelected) {
                    el.classList.add('bg-primary', 'text-white');
                    el.classList.remove('hover:bg-tertiary');
                }

                const add = () => {
                    // Always add to merge list (allowing duplicates)
                    selectedVideos.push(item);
                    renderAvailable();
                    renderSelected();
                    updateUI();
                };
                el.draggable = false;
                el.setAttribute('role', 'button');
                el.setAttribute('aria-label', `Add ${item.title}`);
                el.tabIndex = 0;
                el.addEventListener('click', add);
                el.addEventListener('keydown', (e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return;
                    e.preventDefault();
                    add();
                    availableList.children[idx]?.focus();
                });

                availableList.appendChild(el);
            });
        };

        const moveSelected = (from, to) => {
            selectedVideos.splice(to, 0, ...selectedVideos.splice(from, 1));
            renderSelected();
        };

        // Helper: Render Selected Videos (Draggable)
        const renderSelected = () => {
            selectedList.innerHTML = '';
            if (selectedVideos.length === 0) {
                selectedList.appendChild(emptySelectionState);
                return;
            }

            selectedVideos.forEach((item, idx) => {
                if (!item) {
                    Logger.warn('Undefined item in selectedVideos at index', idx);
                    return;
                }

                const el = itemTemplate.content.cloneNode(true).querySelector('.merge-item');

                const titleEl = el.querySelector('.item-title');
                titleEl.textContent = item.title;
                titleEl.title = item.title;
                el.querySelector('.item-dur').textContent = item.duration || '--:--';

                el.prepend(moveButtons({
                    list: selectedList, index: idx, count: selectedVideos.length, name: item.title, move: moveSelected,
                }));

                // Remove Button
                el.querySelector('.remove-item-btn').addEventListener('click', (e) => {
                    e.stopPropagation();
                    selectedVideos.splice(idx, 1); // Remove only this specific instance
                    renderAvailable();
                    renderSelected();
                    updateUI();
                });

                // Drag Events
                el.addEventListener('dragstart', (e) => {
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', idx);
                    el.classList.add('opacity-50');
                });

                el.addEventListener('dragend', () => {
                    el.classList.remove('opacity-50');
                    selectedList.querySelectorAll('.merge-item').forEach(i => i.classList.remove('border-primary'));
                });

                el.addEventListener('dragover', (e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    el.classList.add('border-primary');
                });

                el.addEventListener('dragleave', () => {
                    el.classList.remove('border-primary');
                });

                el.addEventListener('drop', (e) => {
                    e.preventDefault();
                    const fromIdx = parseInt(e.dataTransfer.getData('text/plain'));
                    const toIdx = idx;

                    if (fromIdx !== toIdx) {
                        moveSelected(fromIdx, toIdx);
                    }
                });

                selectedList.appendChild(el);
            });
        };

        // No default selection - user must select videos manually

        modal.open();
        renderAvailable();
        renderSelected();
        updateUI();

        // Merge Action
        mergeBtn.addEventListener('click', async () => {
            if (selectedVideos.length < 2) return;

            const targetWidth = Math.round(parseFloat(widthInput.value) / 2) * 2;
            const targetHeight = Math.round(parseFloat(heightInput.value) / 2) * 2;
            const scaleMode = scaleSelect.value;
            const backgroundColor = bgColorInput.value;

            // Validate
            if (!targetWidth || !targetHeight || targetWidth < 128 || targetHeight < 128) {
                Toast.show('Enter a resolution of at least 128×128.', 4000, true);
                return;
            }
            if (targetWidth > 7680 || targetHeight > 7680) {
                Toast.show('Enter a resolution of at most 7680×7680.', 4000, true);
                return;
            }

            // The button stays locked after a merge, so the same one is not
            // made twice; the options come back for the next.
            mergeBtn.disabled = true;
            mergeBtn.innerHTML = '<span class="spinner-sm border-2 border-current border-t-transparent rounded-full w-4 h-4 animate-spin mr-xs"></span> Merging...';

            const outcome = await runMenuJob({
                name: 'Merge',
                subject: `${selectedVideos.length} videos`,
                background: true,
                modal,
                work: async ({ signal, onProgress }) => {
                    const inputs = [];
                    for (const item of selectedVideos) {
                        inputs.push(await MediaMetadata.getSourceBlob(item, () => playlist.save()));
                    }
                    return MediaProcessor.merge({
                        inputs,
                        format: 'mp4',
                        resolution: { width: targetWidth, height: targetHeight },
                        scaleMode,
                        backgroundColor,
                        onProgress,
                        signal,
                    });
                },
                done: async (mergedBlob) => {
                    // The dialog is closed by now (a background job); the
                    // result goes in after the last video merged, and the job tray
                    // offers it (download, edit).
                    const anchor = selectedVideos[selectedVideos.length - 1];
                    const filename = `merged-${new Date().toISOString().replace(/[:.]/g, '-')}.mp4`;
                    const basePath = anchor?.path || anchor?.title || '';
                    const parentPath = basePath.includes('/') ? basePath.substring(0, basePath.lastIndexOf('/')) : '';
                    const { item: newItem } = playlist.insertProcessedItem(anchor, mergedBlob, filename, {
                        type: 'video/mp4',
                        duration: null,
                        extra: { path: parentPath ? `${parentPath}/${filename}` : filename },
                    });
                    await playlist.ensureMetadata(newItem);
                },
            });
            if (!outcome.ok) {
                mergeBtn.disabled = false;
                mergeBtn.innerHTML = '<span class="mr-xs">Merge</span><svg width="16" height="16" fill="currentColor"><use href="assets/icons/sprite.svg#icon-copy"></use></svg>';
            }
        });
    }
}
