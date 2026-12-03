import { Logger } from "../../../shared/utils/Logger.js";
import { MediaProcessor } from '../../../processing/MediaProcessor.js';
import { MediaMetadata } from '../../../shared/utils/MediaMetadata.js';
import { openProcessMenu, FOOTER_CONFIGS } from '../core/MenuFactory.js';
import { runMenuJob } from '../core/MenuJob.js';
import { installTemplates } from '../core/Templates.js';
import resizeTemplates from '../templates/resize.html?raw';

installTemplates(resizeTemplates);

/**
 * Resize Menu Handler  
 * Handles video resizing with preset options and aspect ratio locking
 */
export class ResizeMenu {
    /**
     * Initialize and open Resize modal
     * @param {Object} item - Playlist item
     * @param {Playlist} playlist - Playlist instance
     */
    static async init(item, playlist) {
        const { modal, content: modalContent } = openProcessMenu('Resize Video', 'resize-content-template', FOOTER_CONFIGS.resize, { maxWidth: '550px' });
        if (!modal) return;

        // Elements
        const resolutionDisplay = modalContent.querySelector('.current-resolution');
        const aspectRatioDisplay = modalContent.querySelector('.current-aspect-ratio');
        const widthInput = modalContent.querySelector('#resize-width');
        const heightInput = modalContent.querySelector('#resize-height');
        const lockBtn = modalContent.querySelector('.aspect-lock-btn');
        const presetBtns = modalContent.querySelectorAll('.preset-btn');
        const resizeBtn = modalContent.querySelector('.resize-btn');
        const downloadBtn = modalContent.querySelector('.download-btn');

        // Footer elements (unified modal pattern)
        const progressStatus = modalContent.querySelector('.progress-status');
        const progressText = modalContent.querySelector('.progress-percentage');
        const errorDisplay = modalContent.querySelector('.error-message');

        // State
        let originalWidth = 0;
        let originalHeight = 0;
        let aspectRatio = 0;
        let isLocked = true;

        // Helper: Calculate Aspect Ratio String
        const getAspectRatioString = (w, h) => {
            const gcd = (a, b) => b ? gcd(b, a % b) : a;
            const divisor = gcd(w, h);
            return `${w / divisor}:${h / divisor}`;
        };

        // Video codecs need even sizes: 480p of a 16:9 video is 853 wide.
        const even = (n) => Math.round(n / 2) * 2;

        // Helper: Update Inputs
        const updateInputs = (w, h, source) => {
            if (source !== 'width') widthInput.value = even(w);
            if (source !== 'height') heightInput.value = even(h);
            errorDisplay.classList.add('hidden');
        };

        // Load Metadata
        try {
            await playlist.ensureMetadata(item);

            if (item.videoInfo && item.videoInfo.width && item.videoInfo.height) {
                originalWidth = item.videoInfo.width;
                originalHeight = item.videoInfo.height;
                aspectRatio = originalWidth / originalHeight;

                resolutionDisplay.textContent = `${originalWidth}x${originalHeight}`;
                aspectRatioDisplay.textContent = getAspectRatioString(originalWidth, originalHeight);

                // Init inputs
                updateInputs(originalWidth, originalHeight);
            } else {
                throw new Error('No video metadata available');
            }
        } catch (e) {
            Logger.error('Failed to load video info:', e);
            resolutionDisplay.textContent = 'Unknown';
            errorDisplay.textContent = 'Failed to load video info. Resizing may not work.';
            errorDisplay.classList.remove('hidden');
        }

        // Event Listeners

        // Aspect Lock Toggle
        lockBtn.addEventListener('click', () => {
            isLocked = !isLocked;
            lockBtn.setAttribute('aria-pressed', isLocked);
            lockBtn.classList.toggle('jellyjump-btn-primary', isLocked);
            lockBtn.classList.toggle('jellyjump-btn-secondary', !isLocked);

            if (isLocked) {
                // Re-sync height to width
                const w = parseInt(widthInput.value) || originalWidth;
                updateInputs(w, w / aspectRatio, 'width');
            }
        });

        // Width Input
        widthInput.addEventListener('input', () => {
            const w = parseInt(widthInput.value);
            if (isLocked && w && aspectRatio) {
                updateInputs(w, w / aspectRatio, 'width');
            }
        });

        // Height Input
        heightInput.addEventListener('input', () => {
            const h = parseInt(heightInput.value);
            if (isLocked && h && aspectRatio) {
                updateInputs(h * aspectRatio, h, 'height');
            }
        });

        // Presets
        presetBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const preset = btn.dataset.preset;
                let targetH;

                switch (preset) {
                    case '1080p': targetH = 1080; break;
                    case '720p': targetH = 720; break;
                    case '480p': targetH = 480; break;
                    case '360p': targetH = 360; break;
                }

                if (targetH) {
                    // Always respect aspect ratio for presets
                    updateInputs(targetH * aspectRatio, targetH);

                    // Highlight active preset
                    presetBtns.forEach(b => b.classList.remove('jellyjump-btn-primary'));
                    presetBtns.forEach(b => b.classList.add('jellyjump-btn-secondary'));
                    btn.classList.remove('jellyjump-btn-secondary');
                    btn.classList.add('jellyjump-btn-primary');
                }
            });
        });

        // Resize Action
        resizeBtn.addEventListener('click', async () => {
            const targetW = even(parseInt(widthInput.value));
            const targetH = even(parseInt(heightInput.value));

            // Validation
            if (!targetW || !targetH || targetW < 128 || targetH < 128) {
                errorDisplay.textContent = 'Dimensions must be at least 128px.';
                errorDisplay.classList.remove('hidden');
                return;
            }

            if (targetW > 7680 || targetH > 7680) {
                errorDisplay.textContent = 'Dimensions must be 7680px or less.';
                errorDisplay.classList.remove('hidden');
                return;
            }
            errorDisplay.classList.add('hidden');
            widthInput.value = targetW;
            heightInput.value = targetH;

            progressStatus.textContent = `Resizing to ${targetW}x${targetH}...`;
            await runMenuJob({
                name: 'Resize',
                subject: item.title,
                background: true,
                modal,
                work: async ({ signal, onProgress }) => {
                    const source = await MediaMetadata.getSourceBlob(item, () => playlist.save());
                    return MediaProcessor.process({
                        source, format: 'mp4', quality: 100,
                        resolution: { width: targetW, height: targetH },
                        onProgress, signal,
                    });
                },
                done: (blob) => {
                    const ext = 'mp4';
                    const filename = item.title.replace(/\.[^/.]+$/, "") + `-${targetW}x${targetH}.${ext}`;
                    // Always add to Playlist
                    const { url } = playlist.insertProcessedItem(item, blob, filename, { type: `video/${ext}` });
                    downloadBtn.href = url;
                    downloadBtn.download = filename;
                    downloadBtn.classList.remove('hidden');
                    // Ready for another resize.
                    resizeBtn.classList.remove('hidden');
                    progressStatus.textContent = 'Processing...';
                    progressText.textContent = '0%';
                },
            });
        });
    }
}
