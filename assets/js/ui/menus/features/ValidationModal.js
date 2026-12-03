import { Modal } from '../../Modal.js';

/**
 * Checking which channels of a list can be played: the dialog with its
 * progress. Closing it (Stop, the X, Escape) stops the check and keeps what
 * was found so far.
 */
export class ValidationModal {
    /**
     * @param {Object} context
     * @param {Array} context.items - the channels to check
     * @param {Object} context.processor - does it (PlaylistProcessor)
     * @param {() => void} [context.onComplete] - called once closed, with the items marked
     * @param {(message: string) => void} [context.onToast]
     */
    static async show({ items, processor, onComplete, onToast }) {
        if (items.length === 0) {
            onToast?.('No channels found to check');
            return;
        }

        const stop = new AbortController();
        const modal = new Modal({
            maxWidth: '400px',
            onClose: () => {
                stop.abort();
                onComplete?.();
            },
        });
        modal.setTitle('Check Channels');
        const body = document.createElement('div');
        body.className = 'validation-modal-content';
        body.innerHTML = `
            <div class="validation-progress-bar"><div class="validation-progress-fill"></div></div>
            <div class="validation-status" role="status">Starting…</div>
            <div class="validation-counts">
                <span class="count-working">Working: <b>0</b></span>
                <span class="count-broken">Not available: <b>0</b></span>
            </div>
            <div class="validation-current-item"></div>
        `;
        modal.setBody(body);
        const button = document.createElement('button');
        button.className = 'btn jellyjump-btn-small ml-auto';
        button.textContent = 'Stop';
        button.addEventListener('click', () => modal.close());
        modal.setFooter(button);
        modal.open();

        const fill = body.querySelector('.validation-progress-fill');
        const status = body.querySelector('.validation-status');
        const current = body.querySelector('.validation-current-item');
        const working = body.querySelector('.count-working b');
        const broken = body.querySelector('.count-broken b');
        const total = items.length.toLocaleString();
        let found = 0;

        await processor.validateStreams(items, (done, item, isBroken) => {
            if (isBroken) broken.textContent = (done - found).toLocaleString();
            else working.textContent = (++found).toLocaleString();
            fill.style.width = `${(done / items.length) * 100}%`;
            status.textContent = `${done.toLocaleString()} of ${total} checked`;
            current.textContent = item.title;
        }, stop.signal);
        if (stop.signal.aborted) return;

        status.textContent = `Done: ${found.toLocaleString()} of ${total} can be played. The others are crossed out in the playlist.`;
        current.textContent = '';
        button.textContent = 'Close';
    }
}
