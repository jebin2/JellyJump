import { Modal } from '../Modal.js';

/**
 * Show a GIF from the playlist. It is a picture, not a video: the player has
 * no decoder for it and marked the GIF tool's own results as broken.
 * @param {Object} item - playlist item, with its blob_url
 */
export function showGif(item) {
    const modal = new Modal({ maxWidth: '760px' });
    modal.setTitle(item.title);

    const image = document.createElement('img');
    image.className = 'gif-view';
    image.src = item.blob_url;
    image.alt = item.title;
    modal.setBody(image);

    const download = document.createElement('a');
    download.className = 'btn jellyjump-btn-small';
    download.href = item.blob_url;
    download.download = item.title;
    download.textContent = 'Download';
    modal.setFooter(download);

    modal.open();
}
