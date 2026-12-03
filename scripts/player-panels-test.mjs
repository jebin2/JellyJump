/**
 * The player's pop-up panels: the equaliser keeps what is set before anything
 * has played, and Escape closes whichever panel is open.
 *
 *   node scripts/player-panels-test.mjs
 */
import { AudioEqualizer } from '../assets/js/core/audio/AudioEqualizer.js';

let pass = 0, fail = 0;
const check = (ok, label) => {
    if (ok) { pass++; console.log(`  PASS  ${label}`); }
    else { fail++; console.log(`  FAIL  ${label}`); }
};

const context = () => ({
    createBiquadFilter: () => ({ frequency: {}, Q: {}, gain: {}, connect() {} }),
});

console.log('\nthe equaliser');
const eq = new AudioEqualizer();
eq.setBass(6);
check(eq.getState().bass === 6 && eq.isActive(), 'can be set before there is any sound');
const first = context();
const input = eq.init(first);
check(input.gain.value === 6, 'and is heard once there is');
check(eq.init(first) === input, 'is built once for a context');
check(eq.init(context()) !== input && eq.getInputNode().gain.value === 6, 'and again, as set, for a new one');
eq.applyPreset('voice');
check(eq.getInputNode().gain.value === -4, 'a preset reaches the new one');

console.log('\nEscape');
const element = () => {
    const el = { style: { display: 'none' }, focused: false, contains: (x) => x === el, focus: () => { el.focused = true; } };
    return el;
};
globalThis.document = /** @type {any} */ ({ activeElement: null, dialog: null, querySelector: () => document.dialog });
const { handlePlayerPanelKey } = await import('../assets/js/ui/player/PlayerPanels.js');
const ui = { ccBtn: element(), ccPanel: element(), speedBtn: element(), speedPanel: element() };
const press = (key = 'Escape') => {
    const e = { key, defaultPrevented: false, preventDefault() { e.defaultPrevented = true; } };
    handlePlayerPanelKey({ ui }, e);
    return e.defaultPrevented;
};

check(press() === false, 'is left alone when no panel is open');
ui.speedPanel.style.display = 'block';
check(press('a') === false && ui.speedPanel.style.display === 'block', 'another key closes nothing');
document.dialog = {};
check(press() === false && ui.speedPanel.style.display === 'block', 'belongs to a dialog over the page first');
document.dialog = null;
document.activeElement = ui.speedPanel;
check(press() === true && ui.speedPanel.style.display === 'none', 'closes the open panel');
check(ui.speedBtn.focused && !ui.ccBtn.focused, 'and gives the focus back to its button');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
