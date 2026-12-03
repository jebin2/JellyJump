/**
 * Changing jellyjump.json, which the window's playlist and the main process's
 * own state (the share token) both live in.
 *
 * One change at a time: each reads the file, changes it and writes it back,
 * and two at once lost one of them. And into place whole: a reader meeting a
 * half-written file took it for an empty one, and the next write kept that.
 */
const fs = require('fs');

/** @param {string} file */
function createConfigFile(file) {
    let last = Promise.resolve();

    /** @param {(data: Record<string, any>) => Record<string, any>} change */
    async function apply(change) {
        let data = {};
        try {
            data = JSON.parse(await fs.promises.readFile(file, 'utf8'));
        } catch {
            // No config yet, or unreadable; this write creates it.
        }
        const temp = `${file}.part`;
        await fs.promises.writeFile(temp, JSON.stringify(change(data), null, 2), 'utf8');
        await fs.promises.rename(temp, file);
    }

    return {
        /** @param {(data: Record<string, any>) => Record<string, any>} change */
        update(change) {
            const mine = last.then(() => apply(change));
            last = mine.catch(() => {});
            return mine;
        },
    };
}

module.exports = { createConfigFile };
