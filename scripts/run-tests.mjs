/**
 * Every test script, run in parallel across CPU cores, with one summary at the end.
 *
 * Quick, pure-logic suites run first (up to CPU count in parallel) so a plain
 * mistake shows in seconds; the browser suites come after (up to `--jobs` in
 * parallel, longest first), sharing a single Vite dev server for the suites
 * that import source modules. `bench-test` runs alone so CPU load from sibling
 * browsers cannot skew its latency budgets.
 *
 * A browser suite that fails is run once more on its own (ARCHITECTURE_PLAN.md K5).
 * If it passes then, the run passes but the suite is reported as flaky: in
 * the summary, as a warning on the CI run, and in the job summary. Quick suites
 * are not retried: pure logic that fails once is broken. JJ_NO_RETRY=1 turns
 * retries off. JJ_NO_COVERAGE=1 skips V8 coverage collection for faster local runs.
 *
 *   npm test
 *   node scripts/run-tests.mjs                      (after npm run build)
 *   node scripts/run-tests.mjs --quick              (pure-logic Node suites only)
 *   node scripts/run-tests.mjs --jobs=4             (set parallel browser workers)
 *   node scripts/run-tests.mjs smoke-test edit-panel-test   (only these; no coverage report)
 *   node scripts/run-tests.mjs --shard=2/4          (one of four even parts; no coverage report)
 */
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { availableParallelism, homedir } from 'node:os';
import { join } from 'node:path';
import { acquireViteServer } from './lib/vite-server.mjs';

const ROOT = join(import.meta.dirname, '..');

const QUICK = [
    'audio-track-label-test', 'playlist-kind-test', 'local-folder-sync-test', 'now-playing-test', 'background-advance-test', 'subtitle-scan-test', 'subtitle-vtt-test',
    'css-token-test', 'signal-codec-test', 'connection-report-test', 'viewer-view-test',
    'live-schedule-test', 'linklist-test', 'linklist-scan-test', 'youtube-url-test', 'youtube-embed-test',
    'html-escape-test', 'camera-effects-test', 'sticker-test', 'decoration-test', 'face-test', 'effects-timeline-test', 'emoji-images-test', 'recording-clock-test',
    'cli-test', 'library-server-test', 'remote-library-test', 'remote-library-load-test',
    'rs-selftest', 'shard-pipeline-test', 'playback-clock-test', 'errors-test', 'settings-test', 'override-test',
    'net-test', 'csp-test', 'read-grants-test', 'template-test', 'desktop-copies-test', 'desktop-storage-test',
    'crypto-vectors-test', 'update-check-test', 'diagnostics-test', 'release-test', 'player-events-test',
    'player-api-test', 'playlist-api-test', 'buffering-guard-test', 'piece-store-test', 'social-meta-test',
    'backward-plan-test', 'video-decoder-fallback-test', 'media-utils-test', 'player-panels-test', 'm3u-test',
    'audio-presets-test', 'video-presets-test', 'slideshow-test',
];
const BROWSER = [
    'encrypt-test', 'storage-test', 'ingest-test', 'processing-test', 'source-failure-test',
    'smoke-test', 'edit-panel-test', 'watch-panel-test', 'watch-party-test', 'bench-test', 'offline-test',
    'stall-test', 'piece-store-opfs-test', 'stream-buffer-test', 'reverse-test', 'remote-library-offline-test',
];
/** Needs Electron, installed with the desktop app's own dependencies. */
const ELECTRON = ['share-host-test'];
/** Browser suites that import source modules from Vite instead of serving dist/. */
const VITE_SUITES = new Set(['encrypt-test', 'storage-test', 'ingest-test', 'processing-test', 'piece-store-opfs-test']);
/** Suites sensitive to CPU contention that run alone rather than alongside sibling browsers. */
const ISOLATED = new Set(['bench-test']);

/**
 * Roughly how long a suite takes, in seconds, used to balance CI shards and
 * schedule longest suites first locally so the tail stays short.
 */
const SECONDS = {
    'stall-test': 56, 'stream-buffer-test': 47, 'processing-test': 45, 'smoke-test': 41,
    'edit-panel-test': 38, 'watch-party-test': 34, 'watch-panel-test': 31, 'encrypt-test': 30,
    'piece-store-opfs-test': 22, 'source-failure-test': 19, 'share-host-test': 16,
    'reverse-test': 16, 'remote-library-offline-test': 16, 'storage-test': 12,
    'bench-test': 10, 'shard-pipeline-test': 10, 'ingest-test': 9, 'rs-selftest': 9,
    'offline-test': 6, 'piece-store-test': 3, 'crypto-vectors-test': 3, 'remote-library-test': 2,
};

/**
 * The suites in part `index` of `count`: longest first, each to the part with
 * the least so far. The same lists every time, so a part can be rerun alone.
 * @param {string[]} names @param {number} index 1-based @param {number} count
 */
function shardOf(names, index, count) {
    const load = Array(count).fill(0);
    const part = new Map();
    const byLength = [...names].sort((a, b) => (SECONDS[b] ?? 1) - (SECONDS[a] ?? 1) || a.localeCompare(b));
    for (const name of byLength) {
        const lightest = load.indexOf(Math.min(...load));
        load[lightest] += SECONDS[name] ?? 1;
        part.set(name, lightest + 1);
    }
    return names.filter(name => part.get(name) === index);
}

const rawArgs = process.argv.slice(2);
const quickOnly = rawArgs.includes('--quick');
const shardArg = rawArgs.find(arg => arg.startsWith('--shard='));
const jobsArg = rawArgs.find(arg => arg.startsWith('--jobs='));
const positional = rawArgs.filter(arg => !arg.startsWith('--'));

const shard = shardArg && /^--shard=(\d+)\/(\d+)$/.exec(shardArg);
if (shardArg && (!shard || +shard[1] < 1 || +shard[1] > +shard[2])) {
    console.error(`--shard takes a part and a count, like --shard=2/4 (got ${shardArg})`);
    process.exit(2);
}

const cpus = availableParallelism();
const parsedJobs = jobsArg ? Number(jobsArg.slice('--jobs='.length)) : Number(process.env.JJ_JOBS || 0);
if (jobsArg && (!Number.isInteger(parsedJobs) || parsedJobs < 1)) {
    console.error(`--jobs takes a positive integer (got ${jobsArg})`);
    process.exit(2);
}
const browserJobs = parsedJobs || Math.min(4, Math.max(2, Math.floor(cpus / 2)));
const quickJobs = parsedJobs || Math.min(8, Math.max(2, cpus));

const ALL = [...QUICK, ...BROWSER, ...ELECTRON];
const only = quickOnly
    ? QUICK
    : shard
        ? shardOf(ALL, +shard[1], +shard[2])
        : positional;
if (shard) console.log(`Part ${shard[1]} of ${shard[2]}: ${only.join(', ')}\n`);

const unknown = only.filter(name => !ALL.includes(name));
if (unknown.length) {
    console.error(`Not a suite in run-tests.mjs: ${unknown.join(', ')}`);
    process.exit(2);
}

const selected = ALL.filter(n => !only.length || only.includes(n));
const electronInstalled = existsSync(join(ROOT, 'desktop/node_modules/electron'));
const collectCoverage = !process.env.JJ_NO_COVERAGE;
const COVERAGE_DIR = join(ROOT, '.coverage');
if (collectCoverage) rmSync(COVERAGE_DIR, { recursive: true, force: true });

// If no system Chromium/Chrome is configured or installed, fall back to
// Playwright's bundled Chromium (matching CI in .github/workflows/test.yml).
async function resolveChromiumEnv() {
    const systemCandidates = [
        process.env.CHROMIUM_PATH, process.env.CHROME_PATH,
        '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ].filter(Boolean);
    if (systemCandidates.some(p => existsSync(p))) return {};
    try {
        const { chromium } = await import('playwright-core');
        const pwPath = chromium.executablePath();
        if (pwPath && existsSync(pwPath)) return { CHROMIUM_PATH: pwPath };
    } catch { /* playwright-core not installed; suites will report */ }
    // Fallback to any installed Playwright chromium-* revision in the user cache.
    const cacheDir = join(homedir(), '.cache', 'ms-playwright');
    if (existsSync(cacheDir)) {
        const dirs = readdirSync(cacheDir)
            .filter(d => /^chromium-\d+$/.test(d))
            .sort((a, b) => Number(b.slice(9)) - Number(a.slice(9)));
        for (const dir of dirs) {
            for (const rel of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
                const candidate = join(cacheDir, dir, rel);
                if (existsSync(candidate)) return { CHROMIUM_PATH: candidate };
            }
        }
    }
    return {};
}

const SUITE_TIMEOUT_MS = 10 * 60 * 1000;
const activeChildren = new Set();

/** @param {string} name @param {Record<string, string>} extraEnv */
function runSuite(name, extraEnv = {}) {
    const started = Date.now();
    return new Promise((resolve) => {
        const env = {
            ...process.env,
            ...(collectCoverage ? { NODE_V8_COVERAGE: COVERAGE_DIR, JJ_COVERAGE_DIR: COVERAGE_DIR } : {}),
            ...extraEnv,
        };
        const child = spawn(process.execPath, [join(ROOT, 'scripts', `${name}.mjs`)], {
            cwd: ROOT,
            env,
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        activeChildren.add(child);
        let output = '';
        child.stdout.on('data', (chunk) => { output += chunk; });
        child.stderr.on('data', (chunk) => { output += chunk; });

        let timedOut = false;
        const timer = setTimeout(() => {
            timedOut = true;
            child.kill('SIGTERM');
            setTimeout(() => child.kill('SIGKILL'), 5000).unref();
        }, SUITE_TIMEOUT_MS);

        child.on('close', (code) => {
            clearTimeout(timer);
            activeChildren.delete(child);
            if (timedOut) output += `\nTimed out after ${SUITE_TIMEOUT_MS / 1000}s\n`;
            const summary = output.trim().split('\n').reverse()
                .find(line => /\d+\s*(passed|checks)|\d+\/\d+ passed/.test(line))?.trim() ?? '';
            resolve({ passed: !timedOut && code === 0, output, summary, seconds: (Date.now() - started) / 1000 });
        });
    });
}

/** @param {string} output */
function tail(output) {
    return output.trim().split('\n').slice(-40).join('\n');
}

/**
 * Run a list of suites through a bounded worker pool, longest first.
 * @param {string[]} names
 * @param {number} concurrency
 * @param {Record<string, string>} extraEnv
 */
async function runPool(names, concurrency, extraEnv = {}) {
    const queue = [...names].sort((a, b) => (SECONDS[b] ?? 1) - (SECONDS[a] ?? 1) || a.localeCompare(b));
    const outcomes = new Map();
    const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
        while (queue.length) {
            const name = queue.shift();
            const run = await runSuite(name, extraEnv);
            outcomes.set(name, run);
            const tag = run.passed ? 'ok  ' : 'FAIL';
            console.log(`  [${tag}] ${name.padEnd(28)} ${run.seconds.toFixed(1).padStart(5)}s  ${run.summary}`);
        }
    });
    await Promise.all(workers);
    return outcomes;
}

const startedAll = Date.now();
const needsVite = selected.some(name => VITE_SUITES.has(name));
// Boot the shared Vite dev server while the Node quick suites run.
const vitePromise = needsVite ? acquireViteServer() : Promise.resolve(null);
let sharedVite = null;

const cleanup = () => {
    for (const child of activeChildren) {
        try { child.kill('SIGTERM'); } catch { /* already exited */ }
    }
    sharedVite?.stop();
};
process.on('SIGINT', () => { cleanup(); process.exit(130); });
process.on('SIGTERM', () => { cleanup(); process.exit(143); });

const resultsByName = new Map();

try {
    const quickSuites = selected.filter(name => QUICK.includes(name));
    const browserParallel = selected.filter(name =>
        (BROWSER.includes(name) || (ELECTRON.includes(name) && electronInstalled)) && !ISOLATED.has(name));
    const isolatedSuites = selected.filter(name => ISOLATED.has(name));
    const skippedSuites = selected.filter(name => ELECTRON.includes(name) && !electronInstalled);

    for (const name of skippedSuites) {
        resultsByName.set(name, {
            name, status: 'skipped', note: 'needs desktop/node_modules (npm install in desktop/)',
        });
    }

    if (quickSuites.length) {
        console.log(`Running ${quickSuites.length} quick suite(s) (concurrency ${Math.min(quickJobs, quickSuites.length)})...`);
        const quickOutcomes = await runPool(quickSuites, quickJobs);
        for (const [name, run] of quickOutcomes) {
            resultsByName.set(name, {
                name, status: run.passed ? 'passed' : 'FAILED', note: run.summary, seconds: run.seconds, output: run.output,
            });
        }
    }

    sharedVite = await vitePromise;
    const browserEnv = {
        ...(await resolveChromiumEnv()),
        ...(sharedVite ? { JJ_VITE_ORIGIN: sharedVite.origin } : {}),
    };

    const retryCandidates = [];

    if (browserParallel.length) {
        console.log(`\nRunning ${browserParallel.length} browser suite(s) (concurrency ${Math.min(browserJobs, browserParallel.length)})...`);
        const browserOutcomes = await runPool(browserParallel, browserJobs, browserEnv);
        for (const [name, run] of browserOutcomes) {
            if (!run.passed && BROWSER.includes(name) && !process.env.JJ_NO_RETRY) {
                retryCandidates.push({ name, first: run });
            } else {
                resultsByName.set(name, {
                    name, status: run.passed ? 'passed' : 'FAILED', note: run.summary, seconds: run.seconds, output: run.output,
                });
            }
        }
    }

    // Run latency-sensitive benchmarks alone so sibling browsers do not skew timings.
    for (const name of isolatedSuites) {
        console.log(`\nRunning isolated suite ${name}...`);
        const first = await runSuite(name, browserEnv);
        const tag = first.passed ? 'ok  ' : 'FAIL';
        console.log(`  [${tag}] ${name.padEnd(28)} ${first.seconds.toFixed(1).padStart(5)}s  ${first.summary}`);
        if (!first.passed && !process.env.JJ_NO_RETRY) {
            retryCandidates.push({ name, first });
        } else {
            resultsByName.set(name, {
                name, status: first.passed ? 'passed' : 'FAILED', note: first.summary, seconds: first.seconds, output: first.output,
            });
        }
    }

    // Retry failed browser suites one at a time with zero contention.
    for (const { name, first } of retryCandidates) {
        console.log(`\n----- ${name} failed; running it once more -----\n${tail(first.output)}\n`);
        const second = await runSuite(name, browserEnv);
        const status = second.passed ? 'flaky' : 'FAILED';
        resultsByName.set(name, {
            name, status, note: second.summary, seconds: first.seconds + second.seconds, output: second.output,
        });
    }
} finally {
    sharedVite?.stop();
}

const results = selected.map(name => resultsByName.get(name));
for (const r of results) {
    if (r.status === 'FAILED') {
        console.log(`\n----- ${r.name} -----\n${tail(r.output)}\n`);
    }
}

console.log('');
for (const r of results) {
    const time = r.seconds === undefined ? '' : `${r.seconds.toFixed(0)}s`.padStart(5);
    console.log(`${r.status.padEnd(8)} ${r.name.padEnd(28)} ${time}  ${r.note}`);
}
const failed = results.filter(r => r.status === 'FAILED');
const flaky = results.filter(r => r.status === 'flaky');
const ran = results.filter(r => r.status !== 'skipped').length;
const wallSeconds = ((Date.now() - startedAll) / 1000).toFixed(1);
console.log(`\n${ran - failed.length}/${ran} suites passed in ${wallSeconds}s${flaky.length ? ` (${flaky.length} only on a second run)` : ''}${results.length > ran ? `, ${results.length - ran} skipped` : ''}`);
reportFlaky(flaky);
if (failed.length) process.exit(1);
if (only.length || !collectCoverage) process.exit(0);

const coverage = spawnSync(process.execPath, [join(ROOT, 'scripts/coverage-report.mjs'), COVERAGE_DIR], { cwd: ROOT, stdio: 'inherit' });
process.exit(coverage.status ?? 1);

/**
 * Make a flaky suite hard to miss on CI: a warning on the run and a line in
 * the job summary. Locally, the summary line above says it.
 * @param {Array<{name: string}>} flaky
 */
function reportFlaky(flaky) {
    if (!flaky.length) return;
    for (const { name } of flaky) {
        console.log(`::warning title=Flaky test suite::${name} failed, then passed when run again. Fix it before new work (CONTRIBUTING.md).`);
    }
    const summaryFile = process.env.GITHUB_STEP_SUMMARY;
    if (summaryFile) {
        appendFileSync(summaryFile, `### Flaky suites\n\n${flaky.map(({ name }) => `- \`${name}\` failed, then passed on a second run`).join('\n')}\n`);
    }
}
