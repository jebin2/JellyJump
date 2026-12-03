import { Logger } from "../shared/utils/Logger.js";
/**
 * Reusable Modal Component
 * Uses the 'modal-shell-template' to create consistent modals.
 */
export class Modal {
    /**
     * Open modals, oldest first. Escape closes only the last one, so a dialog
     * opened from another closes back to it rather than taking both down.
     * @type {Modal[]}
     */
    static _open = [];
    static _escapeBound = false;

    /**
     * Escape closes the top modal. It goes through close(), so a menu that
     * swaps close() out while a job runs (Speed, Slideshow) stays open here
     * just as it does for its X button.
     * @param {KeyboardEvent} e
     */
    static _onKeydown(e) {
        if (e.key === 'Tab') {
            Modal._keepTabInside(e);
            return;
        }
        if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
        const top = Modal._open[Modal._open.length - 1];
        if (!top?.overlay) return;
        // Something drawn over it that is not a Modal -- a confirm dialog, say
        // -- owns the key, and handles it itself.
        const overlays = document.querySelectorAll('.mb-modal-overlay');
        if (overlays[overlays.length - 1] !== top.overlay) return;
        e.preventDefault();
        top.close();
    }

    /**
     * Tab goes round the top modal, not on into the page behind it.
     * @param {KeyboardEvent} e
     */
    static _keepTabInside(e) {
        const top = Modal._open[Modal._open.length - 1];
        const overlays = document.querySelectorAll('.mb-modal-overlay');
        if (!top?.modal || overlays[overlays.length - 1] !== top.overlay) return;
        const stops = [...top.modal.querySelectorAll('a[href], button, input, select, textarea, [tabindex="0"]')]
            .filter(el => !el.disabled && el.getClientRects().length > 0);
        if (!stops.length) return;
        const first = stops[0], last = stops[stops.length - 1];
        const at = document.activeElement;
        const outside = !top.modal.contains(at);
        if (e.shiftKey && (outside || at === first || at === top.modal)) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && (outside || at === last)) {
            e.preventDefault();
            first.focus();
        }
    }

    /**
     * @param {Object} options
     * @param {string} [options.maxWidth] - Custom max-width (e.g. '700px')
     * @param {boolean} [options.splitLayout] - Use split layout (70% video / 30% controls)
     * @param {Function} [options.onClose] - Callback when modal closes
     */
    constructor(options = {}) {
        this.options = options;
        this.overlay = null;
        this.modal = null;
        this.header = null;
        this.title = null;
        this.closeBtn = null;
        this.body = null;
        this.footer = null;
        this._cleanupCallbacks = [];
        this._closed = false;
        /** Where the keyboard was before it opened. */
        this._focusBefore = null;

        this._init();
    }

    _init() {
        const template = document.getElementById('modal-shell-template');
        if (!template) {
            Logger.error('Modal shell template not found');
            return;
        }

        const clone = template.content.cloneNode(true);
        this.overlay = clone.querySelector('.mb-modal-overlay');
        this.modal = clone.querySelector('.mb-modal');
        this.header = clone.querySelector('.mb-modal-header');
        this.title = clone.querySelector('.mb-modal-title');
        this.closeBtn = clone.querySelector('.mb-modal-close');
        this.body = clone.querySelector('.mb-modal-body');
        this.footer = clone.querySelector('.mb-modal-footer');

        if (this.options.maxWidth) {
            this.modal.style.maxWidth = this.options.maxWidth;
        }

        // Split layout for video editing modals
        if (this.options.splitLayout) {
            this.modal.classList.add('mb-modal-split');
        }

        // Close handlers
        this.closeBtn.addEventListener('click', () => this.close());

        // Store handler reference for potential removal by subcomponents
        this.overlay._closeHandler = (e) => {
            if (e.target === this.overlay) this.close();
        };

        // if (this.options.closeOnClickOutside !== false) {
        //     this.overlay.addEventListener('click', this.overlay._closeHandler);
        // }
    }

    /**
     * Set the modal title
     * @param {string} text 
     */
    setTitle(text) {
        if (this.title) this.title.textContent = text;
    }

    /**
     * Set the modal body content
     * @param {HTMLElement|DocumentFragment|string} content 
     */
    setBody(content) {
        if (!this.body) return;
        this.body.innerHTML = '';
        if (typeof content === 'string') {
            this.body.innerHTML = content;
        } else {
            this.body.appendChild(content);
        }
    }

    /**
     * Set the modal footer content
     * @param {HTMLElement|DocumentFragment|string} content 
     */
    setFooter(content) {
        if (!this.footer) return;
        this.footer.innerHTML = '';
        if (content) {
            this.footer.classList.remove('hidden');
            if (typeof content === 'string') {
                this.footer.innerHTML = content;
            } else {
                this.footer.appendChild(content);
            }
        } else {
            this.footer.classList.add('hidden');
        }
    }

    /**
     * Open the modal
     */
    open() {
        if (this.overlay) {
            document.body.appendChild(this.overlay);
            if (!Modal._open.includes(this)) Modal._open.push(this);
            if (!Modal._escapeBound) {
                document.addEventListener('keydown', Modal._onKeydown);
                Modal._escapeBound = true;
            }
            // Focus left on the button that opened this made Enter and Space
            // press it again, behind the modal: a second copy on top.
            if (!this.modal.contains(document.activeElement)) {
                this._focusBefore = document.activeElement;
                this.modal.tabIndex = -1;
                this.modal.focus({ preventScroll: true });
            }
        }
    }

    /**
     * Register a cleanup callback to run when the modal closes.
     * Use this to destroy dropdowns, disconnect observers, remove listeners, etc.
     * @param {Function} callback
     */
    onCleanup(callback) {
        if (typeof callback === 'function') {
            this._cleanupCallbacks.push(callback);
        }
    }

    /**
     * Close the modal
     */
    close() {
        // Closing twice -- Escape and a menu's own key handler both reacting,
        // say -- must not run onClose twice.
        if (this._closed) return;
        this._closed = true;
        Modal._open = Modal._open.filter(m => m !== this);

        // Run registered cleanup callbacks
        for (const cb of this._cleanupCallbacks) {
            try { cb(); } catch (e) { Logger.warn('Modal cleanup error:', e); }
        }
        this._cleanupCallbacks.length = 0;

        const hadFocus = !!this.overlay?.contains(document.activeElement);
        if (this.overlay && this.overlay.parentNode) {
            this.overlay.parentNode.removeChild(this.overlay);
        }
        if (hadFocus && this._focusBefore?.isConnected) this._focusBefore.focus({ preventScroll: true });
        this._focusBefore = null;
        if (this.options.onClose) {
            this.options.onClose();
        }

        // Null out references to help GC
        this.overlay = null;
        this.modal = null;
        this.header = null;
        this.title = null;
        this.closeBtn = null;
        this.body = null;
        this.footer = null;
    }

    /**
     * Find an element inside the modal
     * @param {string} selector 
     * @returns {HTMLElement}
     */
    querySelector(selector) {
        return this.overlay ? this.overlay.querySelector(selector) : null;
    }

    /**
     * Find all elements inside the modal
     * @param {string} selector 
     * @returns {NodeList}
     */
    querySelectorAll(selector) {
        return this.overlay ? this.overlay.querySelectorAll(selector) : [];
    }
}
