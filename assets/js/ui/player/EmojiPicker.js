/**
 * EmojiPicker - every emoji, by category or by search, for the sticker, rain
 * and frame tabs of the effects panel.
 *
 * The data (~1,900 emoji with search words) is a dynamic import, fetched the
 * first time any picker is shown: nobody who never opens the panel pays for
 * it, and after the first time it is cached like any other module.
 *
 * One category is rendered at a time, and a search shows at most a few
 * hundred results, so the grid never holds more buttons than a phone scrolls
 * comfortably.
 */

import { html } from '../../shared/utils/html.js';
import { Settings } from '../../shared/settings/Settings.js';
import {
    EMOJI_STYLES, emojiImageUrl, getEmojiStyle, isEmojiStyleReady, onEmojiImage, prepareEmojiStyle, setEmojiStyle,
} from '../../shared/utils/EmojiImages.js';

const MAX_RECENT = 32;
const MAX_RESULTS = 240;

/** Shown under "recent" before someone has picked anything. */
const STARTER = [
    '❤️', '💖', '💕', '😍', '🥰', '😘', '💋', '🌹', '🌸', '✨', '💫', '⭐',
    '🦋', '🌈', '🔥', '👑', '💍', '🎀', '🧸', '🍓', '🍫', '🥂', '🎉', '🫶',
];

/** @type {Promise<{id: string, label: string, icon: string, items: string[]}[]>|null} */
let dataPromise = null;
function loadData() {
    dataPromise ??= import('./EmojiData.js').then(m => m.EMOJI_GROUPS).catch((error) => {
        dataPromise = null;   // let the next open try again
        throw error;
    });
    return dataPromise;
}

function readRecent() {
    const list = Settings.get('emojiRecent', []);
    return Array.isArray(list) ? list.filter(e => typeof e === 'string') : [];
}

function pushRecent(emoji) {
    const list = [emoji, ...readRecent().filter(e => e !== emoji)].slice(0, MAX_RECENT);
    Settings.set('emojiRecent', list);
}

/**
 * An emoji in the chosen look, for a button: a picture, or the glyph itself
 * on the device look. A picture that fails to load falls back to the glyph
 * (EmojiPicker's error listener, and FilterPanel's).
 * @param {string} emoji
 * @param {number} [px] - shown size in CSS pixels
 */
export function emojiHtml(emoji, px = 28) {
    const url = emojiImageUrl(emoji, px * 2);
    return url
        ? html`<img class="emoji-img" alt="${emoji}" src="${url}" loading="lazy" decoding="async" draggable="false">`
        : html`${emoji}`;
}

/**
 * Put the glyph back where a picture failed to load. Listens in the capture
 * phase: an image's error does not bubble.
 * @param {HTMLElement} root
 */
export function fallBackToGlyphs(root) {
    root.addEventListener('error', (e) => {
        const img = /** @type {HTMLElement} */ (e.target);
        if (img instanceof HTMLImageElement && img.classList.contains('emoji-img')) img.replaceWith(img.alt);
    }, true);
}

export class EmojiPicker {
    /**
     * @param {HTMLElement} mount
     * @param {{onPick: (emoji: string) => void, isSelected?: (emoji: string) => boolean, placeholder?: string}} options
     */
    constructor(mount, { onPick, isSelected, placeholder }) {
        this.mount = mount;
        this.onPick = onPick;
        this.isSelected = isSelected || (() => false);
        this.category = 'recent';
        this.query = '';
        /** @type {{id: string, label: string, icon: string, items: string[]}[]|null} */
        this.groups = null;

        mount.innerHTML = html`
            <div class="emoji-picker">
                <input type="search" class="emoji-search" autocomplete="off" spellcheck="false"
                    placeholder="${placeholder || 'Search every emoji… love, rose, cat'}"
                    aria-label="Search emoji">
                <div class="emoji-looks" role="radiogroup" aria-label="How emoji look">${
    Object.entries(EMOJI_STYLES).map(([id, s]) =>
        html`<button type="button" class="emoji-look" data-look="${id}" title="${s.title}" role="radio">${s.label}</button>`)
}</div>
                <div class="emoji-cats" role="tablist"><button type="button" class="emoji-cat active"
                    data-cat="recent" title="Recent" aria-label="Recent">🕘</button></div>
                <div class="emoji-grid" role="listbox" aria-label="Emoji"></div>
            </div>`;
        this.search = /** @type {HTMLInputElement} */ (mount.querySelector('.emoji-search'));
        this.cats = /** @type {HTMLElement} */ (mount.querySelector('.emoji-cats'));
        this.grid = /** @type {HTMLElement} */ (mount.querySelector('.emoji-grid'));

        this.looks = /** @type {HTMLElement} */ (mount.querySelector('.emoji-looks'));
        /** The look the grid was last drawn in, to redraw it when that changes. */
        this.drawnLook = '';
        this.looks.addEventListener('click', (e) => {
            const btn = /** @type {HTMLElement} */ (e.target).closest('[data-look]');
            const look = /** @type {HTMLElement|null} */ (btn)?.dataset.look;
            if (!look) return;
            Settings.set('emojiStyle', look);
            setEmojiStyle(look);   // every picker, and the video, follow on the next frame
        });
        // Another picker switched the look, or Fluent's map arrived.
        onEmojiImage(() => {
            if (this.mount.isConnected && this.drawnLook !== this._lookKey()) this.render();
        });
        fallBackToGlyphs(this.grid);

        this.search.addEventListener('input', () => {
            this.query = this.search.value.trim().toLowerCase();
            this.render();
        });
        // Typing in the search must not reach the player's shortcuts (space
        // would pause, arrows would seek).
        this.search.addEventListener('keydown', e => e.stopPropagation());

        this.cats.addEventListener('click', (e) => {
            const btn = /** @type {HTMLElement} */ (e.target).closest('[data-cat]');
            if (!btn) return;
            this.category = /** @type {HTMLElement} */ (btn).dataset.cat || 'recent';
            this.query = '';
            this.search.value = '';
            this.render();
            this.grid.scrollTop = 0;
        });

        this.grid.addEventListener('click', (e) => {
            const btn = /** @type {HTMLElement} */ (e.target).closest('[data-emoji]');
            if (!btn) return;
            const emoji = /** @type {HTMLElement} */ (btn).dataset.emoji;
            if (!emoji) return;
            pushRecent(emoji);
            this.onPick(emoji);
            this.refreshSelection();
        });

        this.render();
        loadData().then((groups) => {
            this.groups = groups;
            this.cats.insertAdjacentHTML('beforeend', groups.map(g =>
                html`<button type="button" class="emoji-cat" data-cat="${g.id}" title="${g.label}"
                    aria-label="${g.label}">${g.icon}</button>`).join(''));
            this.render();
        }).catch(() => {
            this.grid.insertAdjacentHTML('beforeend',
                '<p class="emoji-note">The full emoji set could not load — the favourites above still work.</p>');
        });
    }

    /** @private @returns {[string, string][]} [emoji, name] pairs */
    _items() {
        if (this.query) {
            if (!this.groups) return [];
            const words = this.query.split(/\s+/).filter(Boolean);
            /** @type {[string, string][]} */
            const hits = [];
            for (const g of this.groups) {
                for (const item of g.items) {
                    const space = item.indexOf(' ');
                    const names = item.slice(space + 1);
                    const tokens = names.split(' ');
                    if (words.every(w => tokens.some(t => t.startsWith(w)))) {
                        hits.push([item.slice(0, space), names]);
                        if (hits.length >= MAX_RESULTS) return hits;
                    }
                }
            }
            return hits;
        }
        if (this.category === 'recent') {
            const recent = readRecent();
            const list = recent.length ? [...recent, ...STARTER.filter(e => !recent.includes(e))] : STARTER;
            return list.slice(0, 48).map(e => [e, '']);
        }
        const group = this.groups?.find(g => g.id === this.category);
        return (group?.items || []).map((item) => {
            const space = item.indexOf(' ');
            return /** @type {[string, string]} */ ([item.slice(0, space), item.slice(space + 1)]);
        });
    }

    /** @private The look, and whether it is fully ready (Fluent's map). */
    _lookKey() { return `${getEmojiStyle()}${isEmojiStyleReady() ? '' : '…'}`; }

    render() {
        this.drawnLook = this._lookKey();
        if (!isEmojiStyleReady()) prepareEmojiStyle();
        for (const btn of this.looks.querySelectorAll('[data-look]')) {
            const on = /** @type {HTMLElement} */ (btn).dataset.look === getEmojiStyle();
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-checked', String(on));
        }
        for (const btn of this.cats.querySelectorAll('[data-cat]')) {
            btn.classList.toggle('active', !this.query && /** @type {HTMLElement} */ (btn).dataset.cat === this.category);
        }
        const items = this._items();
        if (!items.length) {
            this.grid.innerHTML = html`<p class="emoji-note">${this.query
                ? (this.groups ? 'No emoji match that.' : 'Loading every emoji…') : 'Loading…'}</p>`;
            return;
        }
        this.grid.innerHTML = items.map(([e, name]) =>
            html`<button type="button" class="emoji-cell${this.isSelected(e) ? ' selected' : ''}" data-emoji="${e}"
                title="${name.split(' ').slice(0, 4).join(' ') || e}">${emojiHtml(e)}</button>`).join('');
    }

    /** Re-mark which cells are chosen, without rebuilding the grid. */
    refreshSelection() {
        for (const btn of this.grid.querySelectorAll('[data-emoji]')) {
            btn.classList.toggle('selected', this.isSelected(/** @type {HTMLElement} */ (btn).dataset.emoji || ''));
        }
    }
}
