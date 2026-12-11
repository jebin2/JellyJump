// @ts-check
import { Toast } from '../../shared/utils/Toast.js';
import { html, trusted } from '../../shared/utils/html.js';
import { ITEM_SELECTED_EVENT } from './PlaylistPlayback.js';

/**
 * EffectsPanel - the player's effects (looks, stickers, rain, frames) in the
 * sidebar, in the playlist's place, the way the edit panel is.
 *
 * The effects used to be a pop-up over the picture, and a pop-up closes when
 * you click outside it -- which is exactly what tapping a sticker on the
 * video is. Here the video stays beside the panel, uncovered, and a sticker
 * can be tapped, dragged and given its own motion with the controls in view.
 *
 * It holds no effects of its own. The panel it shows is the player's filter
 * panel (FilterPanel builds and binds it), moved in here while open and back
 * into the player when closed: Export FX in the edit panel still opens it as
 * a pop-up over the picture, because that is when the sidebar is the editor.
 * On a phone the sidebar is the screen below the video, so it docks there
 * the same way.
 */

const ICON = (name, size = 14) =>
    `<svg width="${size}" height="${size}" fill="currentColor" aria-hidden="true"><use href="assets/icons/sprite.svg#${name}"></use></svg>`;

export class EffectsPanel {
    /**
     * @param {any} playlist - Playlist instance
     * @param {HTMLElement} section - the sidebar
     * @param {HTMLElement|null} before - the panel goes in front of this (the job tray)
     */
    constructor(playlist, section, before = null) {
        this.playlist = playlist;
        this.section = section;
        /** Set by PlaylistUI: puts the edit panel away first, or refuses. @type {(() => boolean)|null} */
        this.beforeOpen = null;

        this.el = document.createElement('section');
        this.el.className = 'effects-panel hidden';
        this.el.setAttribute('aria-label', 'Effects');
        this.el.innerHTML = String(html`
            <header class="edit-panel-header effects-panel-header">
                <button class="edit-panel-back" type="button">${trusted(ICON('icon-chevron-left'))}<span>Playlist</span></button>
                <div class="edit-panel-heading">
                    <h2 class="edit-panel-title">Effects</h2>
                    <p class="edit-panel-item"></p>
                </div>
            </header>
            <div class="effects-panel-body"></div>`);
        section.insertBefore(this.el, before);

        this.backBtn = /** @type {HTMLButtonElement} */ (this.el.querySelector('.edit-panel-back'));
        this.itemEl = /** @type {HTMLElement} */ (this.el.querySelector('.edit-panel-item'));
        this.body = /** @type {HTMLElement} */ (this.el.querySelector('.effects-panel-body'));
        this.backBtn.addEventListener('click', () => this.close());
        this.el.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); this.close(); }
        });

        this.button = /** @type {HTMLButtonElement|null} */ (section.querySelector('#mb-effects'));
        this.button?.addEventListener('click', () => this.toggle());

        this._onSelected = (/** @type {CustomEvent} */ e) => {
            const item = e.detail?.item;
            if (item) this.itemEl.textContent = item.title ?? '';
            this.player?.container?.dispatchEvent(new CustomEvent('effectschange'));
        };
        window.addEventListener(ITEM_SELECTED_EVENT, /** @type {EventListener} */ (this._onSelected));

        this._attach();
    }

    get player() { return this.playlist.player; }

    /** The player's filter panel, once the player has made one. */
    get panel() { return /** @type {HTMLElement|null} */ (this.player?.ui?.filterPanel ?? null); }

    get isOpen() { return !this.el.classList.contains('hidden'); }

    /** Whether the panel is docked here now, rather than a pop-up. */
    get docked() { return !!this.panel && this.body.contains(this.panel); }

    /** Tell the player its effects open here from now on. @private */
    _attach() {
        const player = this.player;
        if (!player) return;
        player.effectsHost = this;
        player.container?.classList.add('jj-effects-in-sidebar');
    }

    toggle() {
        const popupOpen = !this.docked && this.panel && this.panel.style.display !== 'none';
        if (this.isOpen || popupOpen) this.close(); else this.open();
    }

    /** @returns {boolean} whether it opened */
    open() {
        const player = this.player;
        const panel = this.panel;
        if (!player || !panel) {
            Toast.show('Effects are not available for this video.', 3000);
            return false;
        }
        if (this.beforeOpen && !this.beforeOpen()) return false;
        this._attach();

        // The sidebar must be showing: open it if it was collapsed, and on a
        // phone put away the drawer if the playlist was opened as one.
        this._closeDrawer();
        if (this.section.classList.contains('collapsed')) {
            /** @type {HTMLElement|null} */ (this.section.querySelector('#sidebar-toggle-btn'))?.click();
        }

        panel.classList.add('docked');
        this.body.appendChild(panel);
        this.section.classList.add('effects-open');
        this.el.classList.remove('hidden');
        this.button?.classList.add('active');
        const item = this.playlist.items?.[this.playlist.activeIndex];
        this.itemEl.textContent = item?.title ?? '';
        this._show(true);
        this.backBtn.focus({ preventScroll: true });
        return true;
    }

    close() {
        const panel = this.panel;
        if (panel && !this.docked) { this._popup(false); return; }
        this._show(false);
        this.el.classList.add('hidden');
        this.section.classList.remove('effects-open');
        this.button?.classList.remove('active');
        // Home again, so Export FX can open it over the picture.
        if (panel && this.player?.container) {
            panel.classList.remove('docked');
            this.player.container.appendChild(panel);
        }
        this.playlist.scrollToPlaying?.();
    }

    /** As a pop-up (a bottom sheet on a phone). @private */
    _popup(open) {
        const panel = this.panel;
        if (!panel) return;
        panel.classList.remove('docked');
        if (panel.parentElement !== this.player.container) this.player.container.appendChild(panel);
        this._show(open);
        this.button?.classList.toggle('active', open);
    }

    /** @private */
    _show(open) {
        const panel = this.panel;
        if (!panel) return;
        panel.style.display = open ? 'block' : 'none';
        this.player.stickers?.setEditing(open);
    }

    /** @private */
    _closeDrawer() {
        if (!this.section.classList.contains('open')) return;
        this.section.classList.remove('open');
        document.getElementById('playlist-overlay')?.classList.remove('visible');
        document.getElementById('playlist-toggle')?.setAttribute('aria-expanded', 'false');
    }

    destroy() {
        window.removeEventListener(ITEM_SELECTED_EVENT, /** @type {EventListener} */ (this._onSelected));
        if (this.isOpen) this.close();
        if (this.player?.effectsHost === this) this.player.effectsHost = null;
        this.el.remove();
    }
}
