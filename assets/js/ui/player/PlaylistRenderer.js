import { nameOf } from '../../shared/services/RemoteLibrary.js';
import { displayTitle, canDownloadItem } from './PlaylistItemKind.js';
import { isRefreshableLocalFolder } from './LocalFolderSync.js';

/** Key for the outer list in the batch-depth map, which is otherwise by path. */
const ROOT_LIST = '\u0000root';

/**
 * Enter and Space on a row that is announced as a button. Only when the row
 * itself has the focus: its own buttons answer for themselves. Kept from the
 * player, whose Space is play/pause.
 * @param {HTMLElement} el
 * @param {() => void} action
 */
function onActivateKey(el, action) {
    el.addEventListener('keydown', (e) => {
        if (e.target !== el || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        e.stopPropagation();
        action();
    });
}

export class PlaylistRenderer {
    constructor(playlist) {
        this.playlist = playlist;
        /** Batch depths captured just before a teardown, replayed during it. */
        this._pendingBatchDepths = null;
        /** The query the DOM on screen belongs to; a different one is a new list. */
        this._renderedQuery = null;
    }

    render() {
        const p = this.playlist;
        const sidebar = p.container.closest('.playlist-section');

        if (p.isLoading) {
            if (sidebar) sidebar.classList.add('hidden');
            return;
        } else {
            if (sidebar) sidebar.classList.remove('hidden');
        }

        if (p.items.length === 0) {
            p.container.innerHTML = '';
            // A library that could not be reached is still the user's: shown
            // as offline, not as an empty playlist.
            if (this.renderOfflineLibraries() === 0) {
                const template = document.getElementById('playlist-empty-template');
                const clone = template.content.cloneNode(true);
                p.container.appendChild(clone);
            }
            return;
        }

        const tree = this.buildTree(p.items);

        // render() is a teardown: innerHTML = '' takes the scroll position and
        // every open drawer's batch progress with it, so any change to the
        // playlist -- a file added, an item removed, metadata arriving -- used
        // to fling the user back to the top of a list they were reading. Both
        // are captured here and put back below.
        const position = this._capturePosition();
        const searchCleared = !!this._renderedQuery && !p.searchQuery;

        p.container.innerHTML = '';
        p.container.style.overflowY = 'auto';
        // Not 'hidden': that silently clipped rows indented past the right edge.
        // Set inline rather than in CSS because the inline value wins, so the
        // stylesheet alone could not fix it.
        // Note this only helps content that reaches this element — each
        // .playlist-children level is its own scroll container and clips first,
        // so very deep trees still need the depth cap to stay reachable.
        p.container.style.overflowX = 'auto';

        if (p.searchQuery) {
            this.renderSearchResults(p.searchQuery);
        } else {
            this.renderOfflineLibraries();
            this.setupInfiniteScroll(p.container, tree, ROOT_LIST);
        }

        this._restorePosition(position);
        // The list was drawn again, not a new item chosen: it stays where the
        // user has it, and a folder they closed stays closed. Coming back from
        // a search, the place to be is what was found and played.
        this.updateUI({ reveal: searchCleared });
    }

    /**
     * What the user's place in the list consists of, read off the DOM that is
     * about to be destroyed.
     *
     * Scroll offset alone is not enough. The list renders in batches of 50, so
     * a rebuild starts 50 rows deep however far down the user was -- restoring
     * a scrollTop of 4000 against 50 rows of content just lands at the bottom
     * of a short list. The batch depths have to come back first, which is why
     * they are collected per drawer and replayed as each one is built.
     * @returns {{scrollTop: number, sameList: boolean}}
     * @private
     */
    _capturePosition() {
        const p = this.playlist;
        const depths = new Map();

        const rootDepth = parseInt(p.container.dataset.renderedCount || '0');
        if (rootDepth > 0) depths.set(ROOT_LIST, rootDepth);

        for (const folder of p.container.querySelectorAll('.playlist-folder[data-path]')) {
            // Direct child only: a nested folder's drawer is its own entry.
            const drawer = folder.querySelector(':scope > .playlist-children');
            const depth = parseInt(drawer?.dataset.renderedCount || '0');
            if (depth > 0) depths.set(folder.dataset.path, depth);
        }

        // Searching replaces the list with a different one, so the place the
        // user held in the old list means nothing in the new one. Same going
        // back the other way, when the query is cleared.
        const sameList = p.searchQuery === this._renderedQuery;
        this._pendingBatchDepths = sameList ? depths : null;

        return { scrollTop: sameList ? p.container.scrollTop : 0, sameList };
    }

    /** @private */
    _restorePosition({ scrollTop }) {
        const p = this.playlist;
        this._pendingBatchDepths = null;
        this._renderedQuery = p.searchQuery;
        // Assigned even when zero: a fresh list belongs at the top, and the
        // container is reused rather than replaced.
        p.container.scrollTop = scrollTop;
    }

    /**
     * Update a still-downloading library's count without rebuilding anything.
     *
     * This is what a render per batch used to do, and the reason it was worth
     * removing: render() drops the DOM and the scroll position with it, so the
     * list could not be used while a library loaded.
     * @param {string} source - the share link the library came from
     * @param {number} count - items received so far
     */
    updateRemoteLibraryProgress(source, count) {
        const p = this.playlist;
        const wrapper = p.container?.querySelector(
            `.playlist-folder[data-remote-source="${CSS.escape(source)}"]`
        );
        const countSpan = wrapper?.querySelector('.folder-count');
        if (countSpan) countSpan.textContent = `(${count.toLocaleString()})`;
    }

    /**
     * Saved shared libraries whose machine could not be reached: a folder row
     * each, marked offline, with a reload button that tries again in place
     * (after connecting a VPN, say), the link's details, and remove, which
     * stops restoring it. Without these the library simply vanished from the
     * list on a refresh while the machine was out of reach, and getting it
     * back meant pasting the link again.
     * @returns {number} how many were shown
     */
    renderOfflineLibraries() {
        const p = this.playlist;
        const offline = p.state.offlineRemoteSources;
        if (!offline?.size) return 0;
        const template = /** @type {HTMLTemplateElement|null} */ (document.getElementById('playlist-folder-header-template'));
        if (!template) return 0;
        let shown = 0;
        for (const [source, reason] of offline) {
            // Coming back: its own folder is streaming in, and says so.
            if (p.items.some(i => i.remoteSource === source)) continue;
            shown++;
            const clone = /** @type {DocumentFragment} */ (template.content.cloneNode(true));
            const header = /** @type {HTMLElement} */ (clone.querySelector('.playlist-folder-header'));
            const toggle = header.querySelector('.playlist-toggle');
            const folderName = /** @type {HTMLElement} */ (header.querySelector('.folder-name'));
            const removeBtn = /** @type {HTMLButtonElement} */ (header.querySelector('.folder-remove-btn'));
            const name = nameOf(source);
            const retrying = p.state.loadingRemoteSources.has(source);

            toggle?.classList.add(retrying ? 'loading' : 'offline');
            if (toggle && !retrying) toggle.textContent = '';
            const nameSpan = document.createElement('span');
            nameSpan.textContent = name;
            nameSpan.className = 'folder-offline-name';
            const status = document.createElement('span');
            status.className = `folder-scan-status${retrying ? ' scanning' : ' failed'}`;
            status.textContent = retrying ? 'connecting…' : 'offline';
            folderName.append(nameSpan, status);
            header.title = retrying ? `Connecting to ${name}` : `Could not reach ${name}: ${reason}. Reload once it is reachable.`;

            const infoBtn = document.createElement('button');
            infoBtn.className = 'playlist-action-btn folder-info-btn';
            infoBtn.title = 'Library details and share link';
            infoBtn.setAttribute('aria-label', `Details for ${name}`);
            infoBtn.innerHTML = '<svg width="14" height="14" fill="currentColor"><use href="assets/icons/sprite.svg#icon-info"></use></svg>';
            infoBtn.onclick = (e) => { e.stopPropagation(); p.remoteLibraries.showInfo(source); };
            header.insertBefore(infoBtn, removeBtn);

            const refreshBtn = document.createElement('button');
            refreshBtn.className = 'playlist-action-btn folder-refresh-btn';
            refreshBtn.title = 'Try again';
            refreshBtn.setAttribute('aria-label', `Try reaching ${name} again`);
            refreshBtn.innerHTML = '<svg width="14" height="14" fill="currentColor"><use href="assets/icons/sprite.svg#icon-loop"></use></svg>';
            if (retrying) refreshBtn.classList.add('spinning');
            refreshBtn.disabled = retrying;
            const retry = (/** @type {Event} */ e) => {
                e.stopPropagation();
                if (p.state.loadingRemoteSources.has(source)) return;
                refreshBtn.classList.add('spinning');
                p.remoteLibraries.retry(source);
            };
            refreshBtn.onclick = retry;
            header.insertBefore(refreshBtn, removeBtn);
            // The whole row tries again too: it has no drawer to open.
            const info = /** @type {HTMLElement|null} */ (header.querySelector('.playlist-folder-info'));
            if (info) {
                info.onclick = retry;
                Object.assign(info.style, { flex: '1', display: 'flex', alignItems: 'center', minWidth: '0', gap: '8px' });
            }
            Object.assign(folderName.style, { display: 'flex', flex: '1', minWidth: '0', alignItems: 'center' });

            removeBtn.title = 'Remove this library';
            removeBtn.setAttribute('aria-label', `Remove library ${name}`);
            removeBtn.onclick = (e) => { e.stopPropagation(); p.remoteLibraries.forget(source); };

            const wrapper = document.createElement('div');
            wrapper.className = 'playlist-folder offline';
            wrapper.dataset.offlineSource = source;
            wrapper.appendChild(header);
            p.container.appendChild(wrapper);
        }
        return shown;
    }

    renderSearchResults(query) {
        const p = this.playlist;
        const filtered = p.items
            .map((item, index) => ({ ...item, originalIndex: index }))
            .filter(item => item.title.toLowerCase().includes(query));

        if (filtered.length === 0) {
            const emptyDiv = document.createElement('div');
            emptyDiv.className = 'playlist-placeholder';
            emptyDiv.textContent = 'No matches found';
            p.container.appendChild(emptyDiv);
            return;
        }

        const resultsNode = { allContent: filtered.map(item => ({ type: 'item', data: item })) };
        this.setupInfiniteScroll(p.container, resultsNode);
    }

    /**
     * Render a node's contents in batches, loading more as the end comes into
     * view.
     *
     * Driven by a sentinel at the end rather than by a scroll event on the
     * container. Only the outer list actually scrolls: a folder drawer grows to
     * fit its contents and never fires a scroll event of its own, whatever its
     * overflow is set to. Keying off that event stranded
     * every folder at its first batch — a folder labelled (293) listed 50 rows
     * and no amount of scrolling produced the rest.
     *
     * An IntersectionObserver asks the question that actually matters — has the
     * end of the list become visible — and answers it correctly whichever
     * ancestor happens to be the scrolling one, since clipping by a scroll
     * container counts as not intersecting.
     */
    setupInfiniteScroll(container, node, restoreKey = null) {
        container.dataset.renderedCount = '0';

        const sentinel = document.createElement('div');
        // Zero-height would sit exactly on the boundary and read as visible in
        // some layouts before the user has scrolled anywhere near it.
        sentinel.style.height = '1px';
        sentinel.setAttribute('aria-hidden', 'true');
        container.appendChild(sentinel);

        // rootMargin pre-loads the next batch just before the end is reached,
        // so scrolling does not stop at a blank edge while a batch builds.
        const observer = new IntersectionObserver((entries) => {
            if (entries.some(e => e.isIntersecting)) this.renderBatch(container, node);
        }, { rootMargin: '200px' });

        // Held on the element so it is collected with it: render() replaces the
        // container's contents wholesale, and a module-level registry would keep
        // observers for detached nodes alive.
        container._batchSentinel = sentinel;
        container._batchObserver = observer;
        container._batchNode = node;

        this.renderBatch(container, node);
        this._replayBatchDepth(container, node, restoreKey);
        observer.observe(sentinel);
    }

    /**
     * Rebuild a list to the depth it had before the teardown.
     *
     * Only ever catches up to what was already on screen, and renderBatch stops
     * itself once the node runs out, so this cannot render more than the list
     * holds. The cost is the cost the browser was already carrying a moment
     * ago -- these are the same rows, built again.
     * @private
     */
    _replayBatchDepth(container, node, restoreKey) {
        if (restoreKey === null) return;
        const target = this._pendingBatchDepths?.get(restoreKey);
        if (!target) return;

        // The observer is nulled by finishBatching, which is the signal that
        // there is nothing further to render -- a shorter list than last time.
        while (container._batchObserver
            && parseInt(container.dataset.renderedCount || '0') < target) {
            const before = container.dataset.renderedCount;
            this.renderBatch(container, node);
            if (container.dataset.renderedCount === before) break;
        }
    }

    /**
     * Draw more of a list until it holds what is looked for.
     * @param {HTMLElement} container
     * @param {string} selector - of a direct child
     * @returns {HTMLElement|null}
     * @private
     */
    _drawUntil(container, selector) {
        const find = () => container.querySelector(`:scope > ${selector}`);
        let found = find();
        while (!found && container._batchObserver) {
            this.renderBatch(container, container._batchNode);
            found = find();
        }
        return found;
    }

    /**
     * An item's row, drawn now if the list has not got that far down.
     * @param {string} id
     * @param {string[]} folders - the paths of the folders it is in, outermost
     *   first; all of them open
     * @returns {HTMLElement|null}
     */
    drawItem(id, folders) {
        let container = this.playlist.container;
        if (!this.playlist.searchQuery) {
            for (const path of folders) {
                const folder = this._drawUntil(container, `.playlist-folder[data-path="${CSS.escape(path)}"]`);
                container = folder?.querySelector(':scope > .playlist-children');
                if (!container) return null;
            }
        }
        return this._drawUntil(container, `.playlist-item[data-id="${CSS.escape(id)}"]`);
    }

    /**
     * Bring a folder just added into view: folders are sorted by name, so it
     * is rarely where the list happens to be.
     * @param {string} path - of a folder at the top of the list
     */
    revealFolder(path) {
        this._drawUntil(this.playlist.container, `.playlist-folder[data-path="${CSS.escape(path)}"]`)
            ?.scrollIntoView({ block: 'start' });
    }

    /** Stop watching for more: everything this container holds is on screen. */
    finishBatching(container) {
        container._batchObserver?.disconnect();
        container._batchSentinel?.remove();
        container._batchObserver = null;
        container._batchSentinel = null;
    }

    renderBatch(container, node) {
        if (!node.allContent) return;

        const BATCH_SIZE = 50;
        const currentCount = parseInt(container.dataset.renderedCount || '0');
        const total = node.allContent.length;

        // Nothing left, including an empty folder that never had anything: tidy
        // up rather than returning and leaving an observer watching a sentinel
        // that will never have a batch to pull in.
        if (currentCount >= total) return this.finishBatching(container);

        const nextBatch = node.allContent.slice(currentCount, currentCount + BATCH_SIZE);

        const fragment = document.createDocumentFragment();
        nextBatch.forEach(entry => {
            if (entry.type === 'folder') {
                fragment.appendChild(this.createFolderElement(entry.data));
            } else {
                fragment.appendChild(this.createPlaylistItemElement(entry.data));
            }
        });

        const sentinel = container._batchSentinel;
        if (sentinel?.parentNode === container) {
            container.insertBefore(fragment, sentinel);
        } else {
            container.appendChild(fragment);
        }

        const rendered = currentCount + nextBatch.length;
        container.dataset.renderedCount = rendered.toString();

        const observer = container._batchObserver;
        if (!observer || !sentinel) return;

        if (rendered >= total) {
            this.finishBatching(container);
        } else {
            // The sentinel may still be on screen — a batch that does not fill
            // the viewport leaves it visible, and an observer only reports
            // changes, so staying visible would report nothing. Re-observing
            // forces a fresh check and pulls the next batch in.
            observer.unobserve(sentinel);
            observer.observe(sentinel);
        }
    }

    buildTree(items) {
        const root = { name: 'root', children: {}, items: [] };

        items.forEach((item, index) => {
            const path = item.path || item.title || 'Unknown';
            const parts = path.split('/');

            if (parts.length === 1) {
                root.items.push({ ...item, originalIndex: index });
                return;
            }

            let current = root;
            for (let i = 0; i < parts.length - 1; i++) {
                const folderName = parts[i];
                if (!current.children[folderName]) {
                    current.children[folderName] = {
                        name: folderName,
                        path: parts.slice(0, i + 1).join('/'),
                        children: {},
                        items: []
                    };
                }
                current = current.children[folderName];
            }
            current.items.push({ ...item, originalIndex: index });
        });

        this.tagCommonSource(root, 'm3uSource');
        this.tagCommonSource(root, 'remoteSource');

        const finalizeNode = (node) => {
            const childrenFolders = Object.values(node.children)
                .sort((a, b) => a.name.localeCompare(b.name));

            childrenFolders.forEach(finalizeNode);

            const folderEntries = childrenFolders.map(f => ({ type: 'folder', data: f }));
            const itemEntries = node.items.map(i => ({ type: 'item', data: i }));

            node.allContent = [...folderEntries, ...itemEntries];
            // What the folder holds, with all its subfolders: a library of
            // 3,593 files is not "(10)" because they are in 10 folders.
            node.totalCount = node.items.length + childrenFolders.reduce((sum, f) => sum + f.totalCount, 0);
        };

        finalizeNode(root);
        return root;
    }

    /**
     * Tag a folder with a source when every item beneath it shares one, so the
     * folder can offer an action for that source. Used for M3U playlists and
     * for shared libraries, which need the same question answered.
     * @param {Object} node
     * @param {string} field - item property holding the source
     */
    tagCommonSource(node, field) {
        let commonSource = undefined;

        for (const item of node.items) {
            if (!item[field]) {
                commonSource = null;
                break;
            }
            if (commonSource === undefined) {
                commonSource = item[field];
            } else if (commonSource !== item[field]) {
                commonSource = null;
                break;
            }
        }

        if (commonSource !== null) {
            for (const child of Object.values(node.children)) {
                const childSource = this.tagCommonSource(child, field);
                if (childSource === null) {
                    commonSource = null;
                } else {
                    if (commonSource === undefined) {
                        commonSource = childSource;
                    } else if (commonSource !== childSource) {
                        commonSource = null;
                    }
                }
            }
        } else {
            for (const child of Object.values(node.children)) {
                this.tagCommonSource(child, field);
            }
        }

        if (commonSource && commonSource !== undefined) {
            node[field] = commonSource;
        }

        return commonSource === undefined ? null : commonSource;
    }

    /**
     * Show scan progress on the Discovered folder header: a status label while
     * a scan is running, plus a cancel button, and a note if it ended early or
     * failed. Nothing here changes what is listed — only what the user is told.
     */
    decorateScanStatus(folderData, header, folderName, removeBtn) {
        const p = this.playlist;
        const state = p.scanState;

        const status = document.createElement('span');
        status.className = 'folder-scan-status';
        if (state.scanning) {
            // Naming the pass explains why results keep arriving after the
            // obvious folders are done, and why the second one takes longer.
            status.textContent = state.phase === 3 ? 'scanning home folder…'
                : state.phase === 2 ? 'scanning drives…'
                : 'scanning media folders…';
            status.classList.add('scanning');
        } else if (state.failed) {
            status.textContent = 'scan failed';
            status.classList.add('failed');
        } else if (state.cancelled) {
            status.textContent = 'stopped';
        } else {
            return; // finished cleanly: the plain count says everything
        }
        folderName.appendChild(status);

        if (!state.scanning) return;

        const cancelBtn = document.createElement('button');
        cancelBtn.className = 'playlist-action-btn folder-scan-cancel-btn';
        cancelBtn.title = 'Stop scanning';
        cancelBtn.setAttribute('aria-label', 'Stop scanning for media');
        cancelBtn.innerHTML = '<svg width="14" height="14" fill="currentColor"><use href="assets/icons/sprite.svg#icon-close"></use></svg>';
        cancelBtn.onclick = (e) => {
            e.stopPropagation();
            p.cancelMediaScan();
        };
        header.insertBefore(cancelBtn, removeBtn);
    }

    createFolderElement(folderData) {
        const p = this.playlist;
        const template = document.getElementById('playlist-folder-header-template');
        const clone = template.content.cloneNode(true);
        const header = clone.querySelector('.playlist-folder-header');

        const toggle = header.querySelector('.playlist-toggle');
        const folderName = header.querySelector('.folder-name');
        const removeBtn = header.querySelector('.folder-remove-btn');

        // Only on the list's own folder: it reloads all of it.
        if (folderData.m3uSource && !folderData.path.includes('/')) {
            const syncBtn = document.createElement('button');
            syncBtn.className = 'playlist-action-btn folder-sync-btn';
            syncBtn.title = 'Reload this channel list';
            syncBtn.setAttribute('aria-label', `Reload ${folderData.name}`);
            syncBtn.innerHTML = '<svg width="14" height="14" fill="currentColor"><use href="assets/icons/sprite.svg#icon-loop"></use></svg>';
            syncBtn.onclick = (e) => {
                e.stopPropagation();
                p._syncM3UPlaylist(folderData.path, folderData.m3uSource);
            };
            header.insertBefore(syncBtn, removeBtn);
        }
        if (folderData.m3uSource) {
            const validateBtn = document.createElement('button');
            validateBtn.className = 'playlist-action-btn folder-validate-btn';
            validateBtn.title = 'Check which channels work';
            validateBtn.setAttribute('aria-label', `Check which channels in ${folderData.name} work`);
            validateBtn.innerHTML = '<svg width="14" height="14" fill="currentColor"><use href="assets/icons/sprite.svg#icon-check"></use></svg>';
            validateBtn.onclick = (e) => {
                e.stopPropagation();
                p._validateStreams(folderData.path);
            };
            header.insertBefore(validateBtn, removeBtn);
        }

        // Only on the library's own folder. Nested folders share the source, so
        // they would all get one, and reloading the whole library from inside a
        // subfolder reads as reloading just that subfolder.
        const isLibraryRoot = folderData.remoteSource && !folderData.path.includes('/');
        // Its listing is still downloading. The row is a progress indicator for
        // now, not something to open: the drawer would fill under the user's
        // hands, and the render that ends the download would reset it anyway.
        const isLoadingLibrary = !!isLibraryRoot
            && !!p.state.loadingRemoteSources?.has(folderData.remoteSource);
        if (isLibraryRoot) {
            // The link is otherwise unrecoverable from here: it went into
            // localStorage when the library was added and nothing shows it
            // again, so getting it back meant walking over to the machine that
            // shared it.
            const infoBtn = document.createElement('button');
            infoBtn.className = 'playlist-action-btn folder-info-btn';
            infoBtn.title = 'Library details and share link';
            infoBtn.setAttribute('aria-label', `Details for ${folderData.name}`);
            infoBtn.innerHTML = '<svg width="14" height="14" fill="currentColor"><use href="assets/icons/sprite.svg#icon-info"></use></svg>';
            infoBtn.onclick = (e) => {
                e.stopPropagation();
                p.remoteLibraries.showInfo(folderData.remoteSource);
            };
            header.insertBefore(infoBtn, removeBtn);

            const refreshBtn = document.createElement('button');
            refreshBtn.className = 'playlist-action-btn folder-refresh-btn';
            refreshBtn.title = 'Reload this library';
            refreshBtn.setAttribute('aria-label', `Reload ${folderData.name}`);
            refreshBtn.innerHTML = '<svg width="14" height="14" fill="currentColor"><use href="assets/icons/sprite.svg#icon-loop"></use></svg>';
            refreshBtn.onclick = (e) => {
                e.stopPropagation();
                refreshBtn.classList.add('spinning');
                p.remoteLibraries.refresh(folderData.remoteSource)
                    .finally(() => refreshBtn.classList.remove('spinning'));
            };
            header.insertBefore(refreshBtn, removeBtn);
        } else if (isRefreshableLocalFolder(folderData, p.discoveredFolderName)) {
            const refreshBtn = document.createElement('button');
            refreshBtn.className = 'playlist-action-btn folder-refresh-btn';
            refreshBtn.dataset.action = 'refresh-local-folder';
            refreshBtn.title = 'Refresh this folder (pick it again to sync changes)';
            refreshBtn.setAttribute('aria-label', `Refresh ${folderData.name}`);
            refreshBtn.innerHTML = '<svg width="14" height="14" fill="currentColor"><use href="assets/icons/sprite.svg#icon-loop"></use></svg>';
            refreshBtn.onclick = (e) => {
                e.stopPropagation();
                p.ui?.openFolderPicker(folderData.path);
            };
            header.insertBefore(refreshBtn, removeBtn);
        }

        const isExpanded = p.expandedFolders.has(folderData.path);
        if (isLoadingLibrary) {
            // Replaced rather than disabled: an arrow that does nothing when
            // clicked is worse than no arrow.
            toggle.classList.add('loading');
        } else if (isExpanded) {
            toggle.classList.add('expanded');
        }

        const count = folderData.totalCount ?? 0;

        folderName.innerHTML = '';

        const nameSpan = document.createElement('span');
        nameSpan.textContent = folderData.name;
        nameSpan.style.overflow = 'hidden';
        nameSpan.style.textOverflow = 'ellipsis';
        nameSpan.style.whiteSpace = 'nowrap';
        folderName.style.display = 'flex';
        folderName.style.flex = '1';
        folderName.style.minWidth = '0';
        folderName.style.alignItems = 'center';
        folderName.appendChild(nameSpan);

        if (count > 0 || isLoadingLibrary) {
            const countSpan = document.createElement('span');
            countSpan.className = 'folder-count';
            countSpan.textContent = `(${count.toLocaleString()})`;
            countSpan.style.opacity = '0.7';
            countSpan.style.fontSize = '0.9em';
            countSpan.style.marginLeft = '6px';
            countSpan.style.whiteSpace = 'nowrap';
            countSpan.style.flexShrink = '0';
            folderName.appendChild(countSpan);
        }

        if (isLoadingLibrary) {
            // Deliberately not the pulsing .scanning treatment used for a disk
            // scan: the spinner on the toggle is already the moving part, and
            // two things animating beside a climbing count reads as noise.
            const status = document.createElement('span');
            status.className = 'folder-scan-status';
            status.textContent = 'loading…';
            folderName.appendChild(status);
        }

        // The scan runs in another process and streams results in, so without
        // this the Discovered folder just silently grows and there is no way to
        // tell a scan from a finished one.
        if (folderData.path === p.discoveredFolderName && p.scanState) {
            this.decorateScanStatus(folderData, header, folderName, removeBtn);
        }

        const info = header.querySelector('.playlist-folder-info');
        info.style.flex = '1';
        info.style.display = 'flex';
        info.style.alignItems = 'center';
        info.style.minWidth = '0';
        info.style.gap = '8px';
        info.setAttribute('aria-expanded', String(isExpanded));

        removeBtn.setAttribute('aria-label', `Remove folder ${folderData.name}`);

        const childrenContainer = document.createElement('div');
        childrenContainer.className = 'playlist-children custom-scroll';
        if (!isExpanded) {
            childrenContainer.classList.add('hidden');
        }

        const wrapper = document.createElement('div');
        wrapper.className = 'playlist-folder';
        wrapper.dataset.path = folderData.path;
        if (isLibraryRoot) wrapper.dataset.remoteSource = folderData.remoteSource;
        wrapper.appendChild(header);
        wrapper.appendChild(childrenContainer);

        const toggleDrawer = () => {
            const hidden = childrenContainer.classList.contains('hidden');
            if (hidden) {
                childrenContainer.classList.remove('hidden');
                toggle.classList.add('expanded');
                p.expandedFolders.add(folderData.path);

                if (!childrenContainer.dataset.renderedCount) {
                    this.setupInfiniteScroll(childrenContainer, folderData);
                }
            } else {
                childrenContainer.classList.add('hidden');
                toggle.classList.remove('expanded');
                p.expandedFolders.delete(folderData.path);
            }
            info.setAttribute('aria-expanded', String(hidden));
        };

        // Guarded rather than left unwired, so a later change here cannot
        // quietly reopen the drawer mid-download.
        header.onclick = (e) => {
            e.stopPropagation();
            if (!isLoadingLibrary) toggleDrawer();
        };

        info.onclick = (e) => {
            e.stopPropagation();
            if (!isLoadingLibrary) toggleDrawer();
        };

        onActivateKey(info, () => { if (!isLoadingLibrary) toggleDrawer(); });

        removeBtn.onclick = (e) => {
            e.stopPropagation();
            p.removeFolder(folderData.path);
        };

        // Filled now, not on a later tick. This used to defer to setTimeout(0)
        // and skip the work if the element had been detached by then — which
        // races with anything that re-renders: land a render between creating
        // this element and the timeout firing, and the folder stays open and
        // empty until something else re-renders it. Rare when a render happened
        // once per playlist change, routine now that a library streams in and
        // re-renders while the user is reading it.
        //
        // Nothing needed the delay: the observer inside can watch a sentinel
        // that is not in the document yet, and this whole subtree is attached
        // in the same tick.
        if (isExpanded) this.setupInfiniteScroll(childrenContainer, folderData, folderData.path);

        return wrapper;
    }

    createPlaylistItemElement(item) {
        const fragment = this.createItemHTML(item, item.originalIndex);
        const itemEl = fragment.querySelector('.playlist-item');

        this.attachItemEvents(itemEl);
        return itemEl;
    }

    attachItemEvents(itemEl) {
        const p = this.playlist;
        const getCurrentIndex = () => {
            const id = itemEl.dataset.id;
            if (id) {
                const index = p.items.findIndex(i => i.id === id);
                if (index !== -1) return index;
            }
            return parseInt(itemEl.dataset.index);
        };

        itemEl.addEventListener('click', (e) => {
            if (e.target.closest('.playlist-remove-btn') || e.target.closest('.playlist-download-btn')) return;
            if (e.target.closest('.playlist-keep-btn')) return;
            p.selectItem(getCurrentIndex());
        });

        onActivateKey(itemEl, () => p.selectItem(getCurrentIndex()));

        const keepBtn = itemEl.querySelector('.playlist-keep-btn');
        if (keepBtn) {
            keepBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                p.keepDiscoveredItem(itemEl.dataset.id);
            });
        }

        const downloadBtn = itemEl.querySelector('.playlist-download-btn');
        if (downloadBtn) {
            downloadBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                p._downloadItem(getCurrentIndex());
            });
        }

        const removeBtn = itemEl.querySelector('.playlist-remove-btn');
        if (removeBtn) {
            removeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                p.removeItem(getCurrentIndex());
            });
        }

        const settingsBtn = itemEl.querySelector('.playlist-settings-btn');
        if (settingsBtn) {
            settingsBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                p._toggleSettingsMenu(getCurrentIndex(), settingsBtn);
            });
        }
    }

    /** @param {HTMLElement} row @private */
    _isInView(row) {
        const list = this.playlist.container.getBoundingClientRect();
        const { top, bottom, height } = row.getBoundingClientRect();
        return height > 0 && bottom > list.top && top < list.bottom;
    }

    /**
     * Mark the row of the item playing.
     * @param {{reveal?: boolean}} [options] - reveal: go to it when its row is
     *   not drawn, opening its folders (a new item was chosen)
     */
    updateUI({ reveal = true } = {}) {
        const p = this.playlist;
        const prevActive = p.container.querySelector('.playlist-item.active');
        const following = reveal && !!prevActive && this._isInView(prevActive);
        if (prevActive) prevActive.classList.remove('active');

        if (p.activeIndex === -1) return;

        let activeEl = p.container.querySelector(`.playlist-item[data-index="${p.activeIndex}"]`);

        if (activeEl) {
            activeEl.classList.add('active');
            // Next keeps the list with it, unless the user was looking elsewhere.
            if (following) activeEl.scrollIntoView({ block: 'nearest' });
        } else if (reveal && !p.searchQuery) {
            p.scrollToPlaying().then(() => {
                activeEl = p.container.querySelector(`.playlist-item[data-index="${p.activeIndex}"]`);
                if (activeEl) {
                    activeEl.classList.add('active');
                }
            });
        }
    }

    /**
     * Update a specific item's UI (thumbnail, duration)
     * @param {Object} item 
     */
    updateItemUI(item) {
        const p = this.playlist;
        const index = p.items.indexOf(item);
        if (index === -1) return;

        const el = p.container.querySelector(`.playlist-item[data-index="${index}"]`);
        if (el) {
            let overlay = el.querySelector('.playlist-thumbnail-overlay');
            if (!overlay) {
                overlay = document.createElement('div');
                overlay.className = 'playlist-thumbnail-overlay';
                const thumbEl = el.querySelector('.playlist-thumbnail');
                if (thumbEl) thumbEl.appendChild(overlay);
            }
            if (overlay) overlay.textContent = item.duration;

            const thumbEl = el.querySelector('.playlist-thumbnail');
            if (thumbEl && item.thumbnail) {
                thumbEl.style.backgroundImage = `url(${item.thumbnail})`;
                thumbEl.style.backgroundSize = 'cover';
                thumbEl.style.backgroundPosition = 'center';

                Array.from(thumbEl.children).forEach(child => {
                    if (!child.classList.contains('playlist-thumbnail-overlay')) {
                        child.style.display = 'none';
                    }
                });
            }
        }
    }

    /**
     * Remove an item from the DOM surgically
     * @param {number} index - Index of the item to remove
     */
    removeItemFromDOM(index) {
        const p = this.playlist;
        const itemEl = p.container.querySelector(`.playlist-item[data-index="${index}"]`);
        
        if (itemEl) {
            // Update Parent Folder Count if it exists
            let folder = itemEl.parentElement?.closest('.playlist-folder');
            itemEl.remove();
            // Every folder around it counts it.
            while (folder) {
                const outer = folder.parentElement?.closest('.playlist-folder');
                const countSpan = folder.querySelector(':scope > .playlist-folder-header .folder-count');
                const left = Number(countSpan?.textContent.replace(/\D/g, '')) - 1;
                if (left > 0) countSpan.textContent = `(${left.toLocaleString()})`;
                else folder.remove();
                folder = outer;
            }
        }

        // Patch remaining visible indices to stay in sync without a full re-render
        const allItems = p.container.querySelectorAll('.playlist-item');
        for (const el of allItems) {
            const curr = parseInt(el.dataset.index);
            if (curr > index) {
                el.dataset.index = (curr - 1).toString();
            }
        }
    }

    /**
     * Remove a folder from the DOM surgically
     * @param {string} folderPath - Path of the folder to remove
     */
    removeFolderFromDOM(folderPath) {
        const folderEl = this.playlist.container.querySelector(`.playlist-folder[data-path="${CSS.escape(folderPath)}"]`);
        if (folderEl) {
            folderEl.remove();
        }
    }

    /**
     * Update UI to reflect recording state
     * @param {boolean} isRecording 
     */
    setRecordingState(isRecording) {
        const activeEl = this.playlist.container.querySelector('.playlist-item.active');
        if (activeEl) {
            activeEl.classList.toggle('recording-item', isRecording);
        }
    }

    /**
     * Mark an item as broken in the DOM, or no longer
     * @param {string} itemId
     * @param {boolean} [isBroken]
     */
    markItemBrokenInDOM(itemId, isBroken = true) {
        const itemEl = this.playlist.container.querySelector(`.playlist-item[data-id="${itemId}"]`);
        if (itemEl) {
            itemEl.classList.toggle('playlist-item--broken', isBroken);
        }
    }

    /**
     * Short label for a codec this browser cannot decode, or null.
     * Video is the blocking case; undecodable audio only costs sound, and the
     * player already tries other audio tracks before giving up.
     */
    unsupportedReason(item) {
        if (item.videoInfo && item.videoInfo.decodable === false) {
            return `${(item.videoInfo.codec || 'video').toUpperCase()} not supported`;
        }
        if (item.audioInfo && item.audioInfo.decodable === false) {
            return `${(item.audioInfo.codec || 'audio').toUpperCase()} audio not supported`;
        }
        return null;
    }

    createItemHTML(item, index) {
        const template = document.getElementById('playlist-item-template');
        const clone = template.content.cloneNode(true);

        const itemEl = clone.querySelector('.playlist-item');
        const thumbnail = itemEl.querySelector('.playlist-thumbnail');
        const title = itemEl.querySelector('.playlist-title');
        const duration = itemEl.querySelector('.playlist-duration');

        itemEl.dataset.index = index;
        itemEl.dataset.id = item.id;
        if (index === this.playlist.activeIndex) itemEl.classList.add('active');
        itemEl.setAttribute('aria-label', `Play ${item.title || 'Unknown Video'}`);

        if (!canDownloadItem(item)) itemEl.querySelector('.playlist-download-btn')?.remove();
        if (item.needsReload) itemEl.classList.add('needs-reload');
        if (item.error) itemEl.classList.add('error');
        if (item.isBroken) {
            itemEl.classList.add('playlist-item--broken');
            if (item.errorMessage) itemEl.title = item.errorMessage;
        }
        if (item.isWebcam) itemEl.classList.add('recording-item');

        // Codecs this browser cannot decode are marked rather than hidden: the
        // file is really there, and on desktop the same library plays it, so a
        // missing row would look like the scan lost it. Only known once metadata
        // has been read — an unprobed item is not claimed to be either way.
        const unsupported = this.unsupportedReason(item);
        if (unsupported) {
            itemEl.classList.add('playlist-item--unsupported');
            const badge = document.createElement('span');
            badge.className = 'playlist-unsupported-badge';
            badge.textContent = unsupported;
            badge.title = `${unsupported} — this browser has no decoder for it`;
            itemEl.querySelector('.playlist-info')?.appendChild(badge);
        }

        // Scan results are not saved, so they need a way to be kept. Added here
        // rather than to the template because every other item would have to
        // hide it, and only discovered items can be promoted.
        if (item.isDiscovered) {
            itemEl.classList.add('discovered-item');
            // The folder path is capped for width, so the full location is only
            // available here.
            if (item.localPath) itemEl.title = item.localPath;
            const actions = itemEl.querySelector('.playlist-actions');
            if (actions) {
                const keepBtn = document.createElement('button');
                keepBtn.className = 'playlist-keep-btn';
                keepBtn.title = 'Keep in playlist';
                keepBtn.setAttribute('aria-label', `Keep ${item.title || 'this video'} in playlist`);
                keepBtn.innerHTML = '<svg width="16" height="16" fill="currentColor"><use href="assets/icons/sprite.svg#icon-plus"></use></svg>';
                actions.insertBefore(keepBtn, actions.firstChild);
            }
        }

        if (item.thumbnail) {
            thumbnail.style.backgroundImage = `url(${item.thumbnail})`;
            // A channel's logo is shown whole, not cropped like a picture.
            thumbnail.style.backgroundSize = item.m3uSource && !item.thumbnail.startsWith('data:') ? 'contain' : 'cover';
            thumbnail.style.backgroundRepeat = 'no-repeat';
            thumbnail.style.backgroundPosition = 'center';
        } else {
            const placeholderTemplate = document.getElementById('video-placeholder-template');
            const placeholderClone = placeholderTemplate.content.cloneNode(true);
            thumbnail.appendChild(placeholderClone);
        }

        const durationOverlay = document.createElement('div');
        durationOverlay.className = 'playlist-thumbnail-overlay';
        durationOverlay.textContent = item.duration || '--:--';
        thumbnail.appendChild(durationOverlay);

        const titleText = displayTitle(item);
        title.textContent = titleText;
        title.setAttribute('title', titleText);

        if (item.needsReload) {
            const statusTemplate = document.getElementById('missing-file-status-template');
            const statusSpan = statusTemplate.content.cloneNode(true);
            title.appendChild(statusSpan);
        }

        if (duration) duration.style.display = 'none';

        return clone;
    }
}
