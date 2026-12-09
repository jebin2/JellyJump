/**
 * Shared Vite dev server helper for browser suites that import source modules.
 *
 * When scripts/run-tests.mjs runs multiple Vite-based suites, it starts one
 * server and passes its origin in JJ_VITE_ORIGIN so each suite avoids paying
 * a cold Vite boot. Standalone runs start their own server on an ephemeral
 * port (or PORT if set).
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');
const VITE_BIN = join(ROOT, 'node_modules', '.bin', 'vite');

/** Pick a free localhost port so parallel standalone runs never collide. */
function findFreePort() {
    return new Promise((resolvePort, reject) => {
        const srv = createServer();
        srv.unref();
        srv.on('error', reject);
        srv.listen(0, '127.0.0.1', () => {
            const { port } = srv.address();
            srv.close(() => resolvePort(port));
        });
    });
}

/** Poll until Vite serves dashboard.html (100ms interval instead of 1s). */
async function waitForServer(origin, timeoutMs = 60000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        try {
            if ((await fetch(`${origin}/dashboard.html`)).ok) return true;
        } catch { /* server still starting */ }
        await new Promise((r) => setTimeout(r, 100));
    }
    return false;
}

/**
 * Start a Vite dev server on 127.0.0.1, or reuse JJ_VITE_ORIGIN when set.
 * @param {number} [explicitPort] - optional fixed port (defaults to PORT env or ephemeral)
 * @returns {Promise<{origin: string, stop: () => void}>}
 */
export async function acquireViteServer(explicitPort) {
    if (process.env.JJ_VITE_ORIGIN) {
        return { origin: process.env.JJ_VITE_ORIGIN, stop: () => {} };
    }
    const port = explicitPort || Number(process.env.PORT) || await findFreePort();
    const origin = `http://127.0.0.1:${port}`;
    // Bound to 127.0.0.1 explicitly: "localhost" can bind ::1 alone on Linux CI.
    // Its own process group so SIGTERM stops Vite and any child cleanly.
    const vite = spawn(VITE_BIN, ['--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
        cwd: ROOT,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, BROWSER: 'none' },
        detached: true,
    });
    const stop = () => {
        try { process.kill(-vite.pid, 'SIGTERM'); } catch {
            try { vite.kill('SIGTERM'); } catch { /* already exited */ }
        }
    };
    let output = '';
    vite.stdout.on('data', (d) => { output += d; });
    vite.stderr.on('data', (d) => { output += d; });

    if (!await waitForServer(origin)) {
        stop();
        throw new Error(`vite did not come up on :${port}\n${output.trim()}`);
    }
    return { origin, stop };
}
