/**
 * Tests saving on the desktop app: saves that overlap, from different parts
 * of the page, keep an edited copy whole and the newest playlist; and changes
 * to jellyjump.json that overlap are all kept.
 *
 *   node scripts/desktop-storage-test.mjs
 */
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { createCopies } = require('../desktop/copies.js');
const { createConfigFile } = require('../desktop/config-file.js');

let pass = 0, fail = 0;
const check = (ok, label) => {
    if (ok) { pass++; console.log(`  PASS  ${label}`); }
    else { fail++; console.log(`  FAIL  ${label}`); }
};

const root = mkdtempSync(join(tmpdir(), 'jj-desktop-storage-'));
try {
    console.log('\nsaves that overlap');
    const copies = createCopies({ dir: join(root, 'copies') });
    const configPath = join(root, 'jellyjump.json');
    const config = createConfigFile(configPath);
    const readConfig = () => { try { return JSON.parse(readFileSync(configPath, 'utf8')); } catch { return null; } };
    // Each step goes to another process and back, which is where they met.
    const trip = async (run) => {
        await new Promise(r => setTimeout(r, Math.random() * 3));
        try { return { success: true, value: await run() }; } catch (error) { return { success: false, error: error.message }; }
    };
    const store = new Map();
    globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
    globalThis.window = {
        electronAPI: {
            isElectron: true,
            readConfig: async () => readConfig(),
            writeConfig: (data) => { const sent = structuredClone(data); return trip(() => config.update(old => ({ ...old, ...sent }))); },
            copyBegin: (id, name) => trip(() => copies.begin(id, name)),
            copyWrite: (id, chunk) => trip(() => copies.write(id, chunk)),
            copyFinish: (id) => trip(() => copies.finish(id)),
            copyAbort: (id) => trip(() => copies.abort(id)),
            copyPath: (id) => trip(() => copies.find(id)),
        },
    };
    const { DesktopStorageService } = await import('../assets/js/shared/services/DesktopStorageService.js');
    const bytes = new Uint8Array(200000).fill(7);
    const sizes = [];
    const items = [];
    for (let round = 0; round < 25; round++) {
        const id = `0f8e7d6c-1234-4abc-9def-${String(round).padStart(12, '0')}`;
        items.push({ id, title: `edit${round}.webm`, isLocal: true, madeByTool: true, file: new File([bytes], 'edit.webm') });
        await Promise.all([
            new DesktopStorageService().savePlaylist([...items]),
            new DesktopStorageService().savePlaybackState({ activeId: id }),
            new DesktopStorageService().savePlaylist([...items]),
        ]);
        const name = readdirSync(join(root, 'copies')).find(n => n.startsWith(id));
        sizes.push(name ? readFileSync(join(root, 'copies', name)).length : -1);
    }
    check(sizes.every(s => s === bytes.length), `an edited copy is whole (${sizes.filter(s => s !== bytes.length).length} of ${sizes.length} were not)`);
    check(readConfig().playlist.length === items.length, `and every item is in the saved playlist (${readConfig().playlist.length})`);
    check(readConfig().playlist.every(i => i.localPath), 'with where its copy is');

    console.log('\njellyjump.json');
    await Promise.all([
        config.update(data => ({ ...data, shareToken: 'kept' })),
        ...Array.from({ length: 20 }, (_, i) => config.update(data => ({ ...data, [`k${i}`]: i }))),
    ]);
    const all = readConfig();
    check(all.shareToken === 'kept' && all.k0 === 0 && all.k19 === 19 && all.playlist.length === items.length, 'changes made at once are all kept');
    const failed = await config.update(() => { throw new Error('no'); }).then(() => false, () => true);
    await config.update(data => ({ ...data, after: true }));
    check(failed && readConfig().after && readConfig().shareToken === 'kept', 'one that fails is told, and does not stop the next');
} finally {
    rmSync(root, { recursive: true, force: true });
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
