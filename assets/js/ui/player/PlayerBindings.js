import { parseTime } from '../../shared/utils/mediaUtils.js';
import { Toast } from '../../shared/utils/Toast.js';
import { listenToPlayer } from './PlayerUIListeners.js';
import {
    syncPlayerEqSliders, updatePlayerAudioButtonState,
    togglePlayerFilterPanel, togglePlayerSpeedPanel, togglePlayerSubtitlePanel, togglePlayerAudioPanel,
} from './PlayerPanels.js';
import { togglePlayerFullscreen } from './PlayerShell.js';
import { setupFilterPanel } from './FilterPanel.js';
import { playerScrubStart } from '../../core/playback/PlaybackState.js';

export function attachPlayerBindings(player) {
    if (player.config.controls.playPause && player.ui.playBtn) {
        player.ui.playBtn.addEventListener('click', () => player.togglePlay());
    }
    player.canvas.addEventListener('click', () => {
        if (player.config.controls.playOverlay) player.togglePlay();
    });
    if (player.ui.playOverlay) {
        player.ui.playOverlay.addEventListener('click', () => player.togglePlay());
    }

    if (player.ui.prevBtn) {
        player.ui.prevBtn.addEventListener('click', () => {
            if (!player.ui.prevBtn.disabled && player.onPrevious) {
                player.onPrevious();
            }
        });
    }
    if (player.ui.nextBtn) {
        player.ui.nextBtn.addEventListener('click', () => {
            if (!player.ui.nextBtn.disabled && player.onNext) {
                player.onNext();
            }
        });
    }

    if (player.config.controls.progress && player.ui.progressContainer) {
        player.ui.progressContainer.addEventListener('mousedown', (e) => {
            playerScrubStart(player, e);
        });

        if (player.config.controls.thumbnails) {
            // Pointer events instead of mouse events: on touch devices a tap
            // fires an emulated mousemove (showing the preview) but never a
            // mouseleave, so the popup used to stick on screen. Real mice
            // still get hover previews; touch never opens one, and any
            // lingering popup is closed when the finger lifts.
            player.ui.progressContainer.addEventListener('pointermove', (e) => {
                if (e.pointerType === 'mouse') player.thumbnails?.handleHover(e);
            });
            player.ui.progressContainer.addEventListener('pointerleave', () => player.thumbnails?.handleLeave());
            player.ui.progressContainer.addEventListener('pointerup', (e) => {
                if (e.pointerType !== 'mouse') player.thumbnails?.handleLeave();
            });
            player.ui.progressContainer.addEventListener('pointercancel', () => player.thumbnails?.handleLeave());
        }
    }

    if (player.config.controls.volume && player.ui.volumeSlider) {
        player.ui.volumeSlider.addEventListener('input', (e) => {
            player.setVolume(parseFloat(e.target.value), { bezel: false });
        });
    }

    if (player.config.controls.volume && player.ui.muteBtn) {
        player.ui.muteBtn.addEventListener('click', () => player.toggleMute());
    }

    if (player.config.controls.fullscreen && player.ui.fullscreenBtn) {
        player.ui.fullscreenBtn.addEventListener('click', () => togglePlayerFullscreen(player));
    }

    if (player.config.controls.fullscreen && player.ui.modeToggleBtn) {
        player.ui.modeToggleBtn.addEventListener('click', () => player.toggleControlBarMode());
    }

    if (player.config.controls.fullscreen) {
        player.container.addEventListener('mousemove', (e) => player.controlBar?.handleMouseMove(e));

        const toggleExpand = (add) => {
            const btn = document.querySelector('.sidebar-collapse-btn');
            if (btn) btn.classList.toggle('visible', add);
        };

        player.container.addEventListener('mouseenter', () => {
            if (player.controlBarMode === 'overlay') {
                player.ui.controls.classList.add('visible');
                toggleExpand(true);
                player.controlBar.clearAutoHideTimer();
                if (player.isPlaying) player.controlBar.startAutoHideTimer();
            }
        });

        player.container.addEventListener('mouseleave', () => {
            if (player.controlBarMode === 'overlay' && player.isPlaying) {
                player.controlBar.clearAutoHideTimer();
                player.ui.controls.classList.remove('visible');
                toggleExpand(false);
                player.container.classList.add('hide-cursor');
            }
        });

        player.ui.controls.addEventListener('mouseenter', () => player.controlBar.clearAutoHideTimer());
        player.ui.controls.addEventListener('mouseleave', () => {
            if (player.isPlaying && player.controlBarMode === 'overlay') {
                player.controlBar.startAutoHideTimer();
            }
        });

        document.addEventListener('mouseover', (e) => {
            const btn = e.target.closest('.sidebar-collapse-btn');
            if (!btn || player.controlBarMode !== 'overlay') return;
            player.ui.controls.classList.add('visible');
            btn.classList.add('visible');
            player.controlBar.clearAutoHideTimer();
        });

        document.addEventListener('mouseout', (e) => {
            const btn = e.target.closest('.sidebar-collapse-btn');
            if (!btn || player.controlBarMode !== 'overlay') return;
            if (player.isPlaying) player.controlBar.startAutoHideTimer();
        });
    }

    if (player.config.controls.captions && player.ui.ccBtn && player.ui.ccPanel) {
        player.ui.ccBtn.addEventListener('click', () => togglePlayerSubtitlePanel(player));
        player.ui.closeCcPanelBtn.addEventListener('click', () => togglePlayerSubtitlePanel(player));

        player.ui.subtitleOptions.addEventListener('change', (e) => {
            if (e.target.type === 'radio') {
                const value = e.target.value;
                if (value === 'off') {
                    player.subtitles.disable();
                } else {
                    player.switchSubtitleTrack(value);
                }
            }
        });

        player.ui.ccInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                const url = URL.createObjectURL(file);
                player.loadSubtitle(url);
            }
        });

        if (player.ui.genSubtitleBtn) {
            player.ui.genSubtitleBtn.addEventListener('click', () => player.generateSubtitles());
        }

        player.ui.audioBtn.addEventListener('click', () => {
            player.ui.audioMenu.classList.toggle('visible');
            player.ui.audioBtn.setAttribute('aria-expanded', player.ui.audioMenu.classList.contains('visible'));
        });

        player.ui.audioMenu.addEventListener('click', (e) => {
            const item = e.target.closest('.jellyjump-menu-item');
            if (!item) return;
            // Undecodable codec: selecting it would just mute playback
            if (item.classList.contains('disabled')) return;

            const trackId = parseInt(item.dataset.value);
            player.switchAudioTrack(trackId);
            player.ui.audioMenu.classList.remove('visible');
        });
    }

    if (player.config.controls.speed && player.ui.speedBtn && player.ui.speedPanel) {
        player.ui.speedBtn.addEventListener('click', () => togglePlayerSpeedPanel(player));
        player.ui.closeSpeedPanelBtn.addEventListener('click', () => togglePlayerSpeedPanel(player));

        player.ui.speedSlider.addEventListener('input', (e) => {
            const value = parseFloat(e.target.value);
            player.ui.speedValue.textContent = `${value.toFixed(2)}x`;
        });

        player.ui.speedSlider.addEventListener('change', (e) => {
            const value = parseFloat(e.target.value);
            player.setPlaybackRate(value);
        });

        player.ui.resetSpeedBtn.addEventListener('click', () => {
            player.setPlaybackRate(1);
            player.ui.speedSlider.value = 1;
            player.ui.speedValue.textContent = '1.00x';
        });

        player.ui.speedSlider.value = player.playbackRate;
        player.ui.speedValue.textContent = `${player.playbackRate.toFixed(2)}x`;

    }

    if (player.ui.directionBtn) {
        player.ui.directionBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            player.ui.directionBtn.blur();
            const result = await player.toggleDirection();
            if (result?.reason) Toast.show(result.reason, 3500);
        });
    }

    if (player.config.controls.loop) {
        player.ui.loopBtn.addEventListener('click', () => player.loop.toggleLoopPanel());
        player.ui.closeLoopPanelBtn.addEventListener('click', () => player.loop.toggleLoopPanel());

        player.ui.setABtn.addEventListener('click', () => player.setLoopStart());
        player.ui.setBBtn.addEventListener('click', () => player.setLoopEnd());
        player.ui.clearLoopBtn.addEventListener('click', () => player.clearLoopMarkers());

        player.ui.loopStartInput.addEventListener('change', (e) => {
            const time = parseTime(e.target.value);
            if (time !== null) player.loop.setMarkers(time, player.loopEnd);
            player.loop.renderLoopUI(); // the field shows the time as the player has it
        });

        player.ui.loopEndInput.addEventListener('change', (e) => {
            const time = parseTime(e.target.value);
            if (time !== null) player.loop.setMarkers(player.loopStart, time);
            player.loop.renderLoopUI(); // the field shows the time as the player has it
        });
    }

    if (player.config.controls.filters && player.ui.filtersBtn) {
        player.ui.filtersBtn.addEventListener('click', () => togglePlayerFilterPanel(player));

        if (player.ui.closeFilterPanelBtn) {
            player.ui.closeFilterPanelBtn.addEventListener('click', () => togglePlayerFilterPanel(player));
        }

        const setTune = (prop, setter, value) => {
            if (player.effectsTimeline?.isEnabled()) {
                player.effectsTimeline.setAdjustments({ [prop]: value });
            } else {
                player.videoFilters[setter](value);
            }
        };

        if (player.ui.brightnessSlider) {
            player.ui.brightnessSlider.addEventListener('input', (e) => {
                const value = parseInt(e.target.value);
                setTune('brightness', 'setBrightness', value);
                player.ui.brightnessValue.textContent = `${value}%`;
            });
        }

        if (player.ui.contrastSlider) {
            player.ui.contrastSlider.addEventListener('input', (e) => {
                const value = parseInt(e.target.value);
                setTune('contrast', 'setContrast', value);
                player.ui.contrastValue.textContent = `${value}%`;
            });
        }

        if (player.ui.saturationSlider) {
            player.ui.saturationSlider.addEventListener('input', (e) => {
                const value = parseInt(e.target.value);
                setTune('saturation', 'setSaturation', value);
                player.ui.saturationValue.textContent = `${value}%`;
            });
        }

        if (player.ui.blurSlider) {
            player.ui.blurSlider.addEventListener('input', (e) => {
                const value = parseInt(e.target.value);
                setTune('blur', 'setBlur', value);
                player.ui.blurValue.textContent = `${value}px`;
            });
        }

        if (player.ui.invertSlider) {
            player.ui.invertSlider.addEventListener('input', (e) => {
                const value = parseInt(e.target.value);
                setTune('invert', 'setInvert', value);
                player.ui.invertValue.textContent = `${value}%`;
            });
        }

        // After a mouse drag/click, drop focus so global keyboard shortcuts
        // (space, arrows) keep working — the keydown handler bails on a focused
        // INPUT. Keyboard-only users who Tab in aren't affected (no pointerup).
        player.container.querySelectorAll('.jellyjump-filter-panel input[type="range"]').forEach(slider => {
            slider.addEventListener('pointerup', () => slider.blur());
        });

        // Everything else in the panel -- sets, looks, stickers, rain,
        // frames -- is built and bound in one place.
        setupFilterPanel(player);

        if (player.ui.stickerFileInput) {
            player.ui.stickerFileInput.addEventListener('change', async (e) => {
                const file = e.target.files?.[0];
                // Cleared straight away so the same file can be picked twice.
                e.target.value = '';
                if (!file) return;
                try {
                    const sticker = await player.stickers?.addFile(file);
                    if (sticker && player.effectsTimeline?.isEnabled()) {
                        player.effectsTimeline.registerSticker(sticker);
                    }
                    if (sticker?.media?.opaque) {
                        Toast.show('That clip has no transparency, so it shows as a rectangle. '
                            + 'Remove Background can cut it out first.', 5000);
                    }
                } catch (error) {
                    Toast.show(error.message, 5000, true);
                }
            });
        }

        if (player.ui.stickerUrlAdd && player.ui.stickerUrlInput) {
            const addFromUrl = async () => {
                const value = player.ui.stickerUrlInput.value.trim();
                if (!value) return;
                try {
                    const sticker = await player.stickers?.addFromUrl(value);
                    if (sticker) {
                        if (player.effectsTimeline?.isEnabled()) {
                            player.effectsTimeline.registerSticker(sticker);
                        }
                        player.ui.stickerUrlInput.value = '';
                    }
                } catch (error) {
                    // The message is written for the reader; a link that will
                    // not load is not something to leave in the console.
                    Toast.show(error.message, 5000, true);
                }
            };
            player.ui.stickerUrlAdd.addEventListener('click', addFromUrl);
            player.ui.stickerUrlInput.addEventListener('keydown', (e) => {
                e.stopPropagation();
                if (e.key !== 'Enter') return;
                e.preventDefault();
                addFromUrl();
            });
        }

        if (player.ui.stickerClearBtn) {
            player.ui.stickerClearBtn.addEventListener('click', () => {
                player.stickers?.clear();
                player.effectsTimeline?.removeAllStickers();
            });
        }
    }

    if (player.config.controls.equalizer && player.ui.audioSettingsBtn) {
        player.ui.audioSettingsBtn.addEventListener('click', () => togglePlayerAudioPanel(player));

        if (player.ui.closeAudioPanelBtn) {
            player.ui.closeAudioPanelBtn.addEventListener('click', () => togglePlayerAudioPanel(player));
        }

        if (player.ui.panelMuteBtn) {
            player.ui.panelMuteBtn.addEventListener('click', () => player.toggleMute());
        }

        if (player.ui.panelVolumeSlider) {
            player.ui.panelVolumeSlider.addEventListener('input', (e) => {
                const volume = parseFloat(e.target.value);
                player.setVolume(volume);
            });
        }

        if (player.ui.eqBassSlider) {
            player.ui.eqBassSlider.addEventListener('input', (e) => {
                const value = parseInt(e.target.value);
                if (player.audioEqualizer) {
                    player.audioEqualizer.setBass(value);
                }
                player.ui.eqBassValue.textContent = value;
                updatePlayerAudioButtonState(player);
            });
        }

        if (player.ui.eqMidSlider) {
            player.ui.eqMidSlider.addEventListener('input', (e) => {
                const value = parseInt(e.target.value);
                if (player.audioEqualizer) {
                    player.audioEqualizer.setMid(value);
                }
                player.ui.eqMidValue.textContent = value;
                updatePlayerAudioButtonState(player);
            });
        }

        if (player.ui.eqTrebleSlider) {
            player.ui.eqTrebleSlider.addEventListener('input', (e) => {
                const value = parseInt(e.target.value);
                if (player.audioEqualizer) {
                    player.audioEqualizer.setTreble(value);
                }
                player.ui.eqTrebleValue.textContent = value;
                updatePlayerAudioButtonState(player);
            });
        }

        player.container.querySelectorAll('.eq-preset-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                if (!player.audioEqualizer) return;
                const preset = btn.dataset.preset;
                player.audioEqualizer.applyPreset(preset);
                syncPlayerEqSliders(player);
                updatePlayerAudioButtonState(player);
            });
        });

        if (player.ui.resetEqBtn) {
            player.ui.resetEqBtn.addEventListener('click', () => {
                if (!player.audioEqualizer) return;
                player.audioEqualizer.reset();
                syncPlayerEqSliders(player);
                updatePlayerAudioButtonState(player);
            });
        }
    }

    // The controls follow the player's state from here on (H2).
    listenToPlayer(player);

    // Play pressed while backward is set, and backwards could not start.
    player.on('reversefailed', ({ reason }) => Toast.show(reason, 3500));
}
