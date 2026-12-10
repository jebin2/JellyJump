import { updatePlayerVolumeUI } from './PlayerUIUpdates.js';

/** The player's pop-up panels that are open, each with its button. */
function openPanels(player) {
    const { ui } = player;
    const hide = (panel) => () => { panel.style.display = 'none'; };
    const shown = (panel) => !!panel && panel.style.display !== 'none';
    return [
        { button: ui.ccBtn, panel: ui.ccPanel, open: shown(ui.ccPanel), close: hide(ui.ccPanel) },
        { button: ui.audioBtn, panel: ui.audioMenu, open: !!ui.audioMenu?.classList.contains('visible'),
            close: () => ui.audioMenu.classList.remove('visible') },
        { button: ui.speedBtn, panel: ui.speedPanel, open: shown(ui.speedPanel), close: hide(ui.speedPanel) },
        { button: ui.audioSettingsBtn, panel: ui.audioPanel, open: shown(ui.audioPanel), close: hide(ui.audioPanel) },
        { button: ui.loopBtn, panel: ui.loopPanel, open: shown(ui.loopPanel), close: hide(ui.loopPanel) },
    ].filter(({ button, panel, open }) => button && panel && open);
}

/**
 * A click anywhere else closes a panel -- except the effects panel, which is
 * for working on the picture: tapping a sticker on the video is a click
 * outside it, and closing then would be the opposite of what was asked.
 * It closes with its own button, its close button, or Escape.
 */
export function handlePlayerDocumentClick(player, e) {
    for (const { button, panel, close } of openPanels(player)) {
        if (!button.contains(e.target) && !panel.contains(e.target)) close();
    }
    player.restoreAutoplayAudio('User interaction');
}

/**
 * Escape closes an open panel, and gives the focus back to its button if it
 * was in there.
 */
export function handlePlayerPanelKey(player, e) {
    if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
    // A dialog over the page owns the key.
    if (document.querySelector('.mb-modal-overlay')) return;
    const fx = player.ui.filterPanel;
    if (fx && fx.style.display !== 'none') {
        const held = fx.contains(document.activeElement);
        setPlayerFilterPanelOpen(player, false);
        if (held && !fx.classList.contains('docked')) player.ui.filtersBtn?.focus();
        e.preventDefault();
        return;
    }
    for (const { button, panel, close } of openPanels(player)) {
        const held = panel.contains(document.activeElement);
        close();
        if (held) button.focus();
        e.preventDefault();
    }
}

export function updatePlayerSpeedMenu(player) {
    if (!player.ui.speedBtn) return;

    player.ui.speedBtn.textContent = player.playbackRate === 1 ? '1x' : `${player.playbackRate}x`;
    if (player.playbackRate !== 1) {
        player.ui.speedBtn.style.color = 'var(--accent-primary)';
    } else {
        player.ui.speedBtn.style.color = '';
    }

    if (player.ui.speedSlider) {
        player.ui.speedSlider.value = player.playbackRate;
    }
    if (player.ui.speedValue) {
        player.ui.speedValue.textContent = `${player.playbackRate.toFixed(2)}x`;
    }
}

/**
 * The one place the filter panel opens and closes.
 *
 * Sticker outlines follow it. They are placement furniture, so they belong on
 * screen exactly while the panel that places them is open -- not over a video
 * you are only watching, and not gone while you are arranging one.
 */
export function setPlayerFilterPanelOpen(player, open) {
    if (!player.ui.filterPanel) return;
    // With a sidebar, the effects open there (EffectsPanel) -- except under
    // Export FX, when the sidebar is the editor and they pop up over the
    // picture as before.
    const host = player.effectsHost;
    if (host && !player.container?.classList.contains('jj-export-fx')) {
        if (open) host.open(); else host.close();
        return;
    }
    player.ui.filterPanel.style.display = open ? 'block' : 'none';
    player.stickers?.setEditing(open);
    if (open) syncPlayerFilterSliders(player);
}

export function togglePlayerFilterPanel(player) {
    if (!player.ui.filterPanel) return;
    const host = player.effectsHost;
    if (host && !player.container?.classList.contains('jj-export-fx')) { host.toggle(); return; }
    setPlayerFilterPanelOpen(player, player.ui.filterPanel.style.display === 'none');
}

export function togglePlayerSpeedPanel(player) {
    if (!player.ui.speedPanel) return;
    const isVisible = player.ui.speedPanel.style.display !== 'none';
    player.ui.speedPanel.style.display = isVisible ? 'none' : 'block';
    if (!isVisible) {
        player.ui.speedSlider.value = player.playbackRate;
        player.ui.speedValue.textContent = `${player.playbackRate.toFixed(2)}x`;
    }
}

export function togglePlayerSubtitlePanel(player) {
    if (!player.ui.ccPanel) return;
    const isVisible = player.ui.ccPanel.style.display !== 'none';
    player.ui.ccPanel.style.display = isVisible ? 'none' : 'block';
    if (!isVisible) {
        player.subtitles.renderSubtitleMenu();
    }
}

export function syncPlayerFilterSliders(player) {
    if (!player.videoFilters) return;
    const state = player.videoFilters.getState();

    if (player.ui.brightnessSlider) {
        player.ui.brightnessSlider.value = state.brightness;
        player.ui.brightnessValue.textContent = `${state.brightness}%`;
    }
    if (player.ui.contrastSlider) {
        player.ui.contrastSlider.value = state.contrast;
        player.ui.contrastValue.textContent = `${state.contrast}%`;
    }
    if (player.ui.saturationSlider) {
        player.ui.saturationSlider.value = state.saturation;
        player.ui.saturationValue.textContent = `${state.saturation}%`;
    }
    if (player.ui.blurSlider) {
        player.ui.blurSlider.value = state.blur;
        player.ui.blurValue.textContent = `${state.blur}px`;
    }
    if (player.ui.invertSlider) {
        player.ui.invertSlider.value = state.invert;
        player.ui.invertValue.textContent = `${state.invert}%`;
    }
    const tempSlider = player.ui.filterPanel?.querySelector('#mb-filter-temperature');
    const tempValue = player.ui.filterPanel?.querySelector('#mb-temperature-value');
    if (tempSlider && tempValue) {
        tempSlider.value = state.temperature ?? 0;
        const t = Math.round(state.temperature ?? 0);
        tempValue.textContent = Math.abs(t) < 3 ? 'neutral' : `${t > 0 ? 'warm +' : 'cool '}${t}`;
    }
}

export function updatePlayerFiltersButtonState(player) {
    if (!player.ui.filtersBtn || !player.videoFilters) return;

    // Rain, a frame or a sticker count too: the button is how you find out
    // something is still switched on.
    const active = player.videoFilters.isActive() || !!player.decorations?.isActive?.()
        || (player.stickers?.stickers?.length || 0) > 0 || !!player.faces?.isActive?.();
    player.effectsHost?.button?.classList.toggle('has-effects', active);
    if (active) {
        player.ui.filtersBtn.style.color = 'var(--accent-primary)';
        player.ui.filtersBtn.setAttribute('aria-label', 'Video Filters (Active)');
    } else {
        player.ui.filtersBtn.style.color = '';
        player.ui.filtersBtn.setAttribute('aria-label', 'Video Filters');
    }
}

export function togglePlayerAudioPanel(player) {
    if (!player.ui.audioPanel) return;
    const isVisible = player.ui.audioPanel.style.display !== 'none';
    player.ui.audioPanel.style.display = isVisible ? 'none' : 'block';
    if (!isVisible) {
        syncPlayerEqSliders(player);
        updatePlayerVolumeUI(player);
    }
}

export function syncPlayerEqSliders(player) {
    if (!player.audioEqualizer) return;
    const state = player.audioEqualizer.getState();

    if (player.ui.eqBassSlider) {
        player.ui.eqBassSlider.value = state.bass;
        player.ui.eqBassValue.textContent = state.bass;
    }
    if (player.ui.eqMidSlider) {
        player.ui.eqMidSlider.value = state.mid;
        player.ui.eqMidValue.textContent = state.mid;
    }
    if (player.ui.eqTrebleSlider) {
        player.ui.eqTrebleSlider.value = state.treble;
        player.ui.eqTrebleValue.textContent = state.treble;
    }
}

export function updatePlayerAudioButtonState(player) {
    if (!player.ui.audioSettingsBtn) return;

    const iconUse = player.ui.audioSettingsBtn.querySelector('use');
    if (!iconUse) return;

    if (player.isMuted || player.volume === 0) {
        iconUse.setAttribute('href', 'assets/icons/sprite.svg#icon-volume-mute');
        player.ui.audioSettingsBtn.setAttribute('aria-label', 'Audio Settings (Muted)');
        player.ui.audioSettingsBtn.style.color = '';
    } else {
        iconUse.setAttribute('href', 'assets/icons/sprite.svg#icon-volume-high');
        player.ui.audioSettingsBtn.setAttribute('aria-label', 'Audio Settings');

        if (player.audioEqualizer && player.audioEqualizer.isActive()) {
            player.ui.audioSettingsBtn.style.color = 'var(--accent-primary)';
        } else {
            player.ui.audioSettingsBtn.style.color = '';
        }
    }
}
