import { updatePlayerNavigationButtons } from './PlayerUIUpdates.js';

/**
 * Playlist Navigation Helper
 * Handles playlist traversal (next/prev) and position syncing.
 */
export class PlaylistNavigation {
    /**
     * @param {Playlist} playlist - The playlist instance
     */
    constructor(playlist) {
        this.playlist = playlist;
    }

    /**
     * Whether the playlist is set to loop as a whole.
     *
     * 'one' is not this: that repeats the current file and is handled in the
     * render loop, which seeks back to zero without ever ending the item.
     * @private
     */
    _isLoopingPlaylist() {
        return this.playlist.player?.loopMode === 'playlist' && this.playlist.items.length > 0;
    }

    /**
     * Play next item in playlist.
     *
     * Wraps in playlist-loop mode. Without this that mode did nothing at all:
     * the end of the last item fell through to the same stop as 'off', so the
     * setting was indistinguishable from having it off.
     * @returns {boolean} true if a next item was started
     */
    playNext() {
        const p = this.playlist;
        if (p.activeIndex < 0) return false;

        if (p.activeIndex < p.items.length - 1) {
            p.selectItem(p.activeIndex + 1, true);
            return true;
        }
        if (this._isLoopingPlaylist()) {
            p.selectItem(0, true);
            return true;
        }
        return false;
    }

    /**
     * Play previous item in playlist. Wraps to the last in playlist-loop mode,
     * so the ends join up in both directions rather than only forwards.
     * @returns {boolean} true if a previous item was started
     */
    playPrevious() {
        const p = this.playlist;
        if (p.activeIndex < 0) return false;

        if (p.activeIndex > 0) {
            p.selectItem(p.activeIndex - 1, true);
            return true;
        }
        if (this._isLoopingPlaylist()) {
            p.selectItem(p.items.length - 1, true);
            return true;
        }
        return false;
    }

    /**
     * Scroll the playlist to show the currently playing item
     */
    async scrollToPlaying() {
        const p = this.playlist;
        const index = p.activeIndex;
        if (index === -1) return;

        const item = p.items[index];
        if (!item) return;

        // 1. Open the folders it is in
        const folders = (item.path || '').split('/').slice(0, -1);
        const paths = folders.map((_, i) => folders.slice(0, i + 1).join('/'));
        const closed = paths.filter(path => !p.state.expandedFolders.has(path));
        if (closed.length > 0) {
            for (const path of closed) p.state.expandedFolders.add(path);
            p.render();
        }

        // 2. Wait for DOM to catch up
        await new Promise(r => requestAnimationFrame(r));

        // 3. Its row may be further down than the list has been drawn yet
        const itemEl = p.renderer.drawItem(item.id, paths);
        if (!itemEl) return;
        // Smooth over a short way only: over a long one the list grows as it
        // passes, and it came to rest somewhere before the row.
        const away = Math.abs(itemEl.getBoundingClientRect().top - p.container.getBoundingClientRect().top);
        itemEl.scrollIntoView({ behavior: away < p.container.clientHeight * 2 ? 'smooth' : 'auto', block: 'center' });
    }

    /**
     * Update player's native navigation button states
     */
    updatePlayerNavigationState() {
        const player = this.playlist.player;
        if (player?.ui) {
            updatePlayerNavigationButtons(player, this._canGoPrevious(), this._canGoNext());
        }
        player?.nowPlaying?.setNavigation(this._canGoPrevious(), this._canGoNext());
    }

    /**
     * Check if previous exists. In playlist-loop mode the first item has one:
     * the last. The buttons would otherwise sit greyed out while auto-advance
     * wrapped anyway, which reads as the control being broken.
     * @private
     */
    _canGoPrevious() {
        const p = this.playlist;
        if (p.activeIndex < 0) return false;
        return p.activeIndex > 0 || this._isLoopingPlaylist();
    }

    /**
     * Check if next exists
     * @private
     */
    _canGoNext() {
        const p = this.playlist;
        if (p.activeIndex < 0) return false;
        return p.activeIndex < p.items.length - 1 || this._isLoopingPlaylist();
    }
}
