// @ts-check
/**
 * Common Utility Functions
 * Shared helpers for formatting, parsing, and generating IDs
 */

/**
 * Format seconds to time string with millisecond precision
 * @param {number} seconds
 * @returns {string} e.g. "0:00", "1:05.500", "1:02:03.123"
 */
export function formatTime(seconds) {
    if (seconds === null || seconds === undefined || isNaN(seconds)) return '--:--';
    // Rounded before it is split: 5.9996 is 6.000, not 5.1000.
    const total = Math.round(seconds * 1000);
    const h = Math.floor(total / 3600000);
    const m = Math.floor((total % 3600000) / 60000);
    const s = Math.floor((total % 60000) / 1000);
    const ms = total % 1000;
    const msStr = `.${ms.toString().padStart(3, '0')}`;
    if (h > 0) {
        return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}${msStr}`;
    }
    return `${m}:${s.toString().padStart(2, '0')}${msStr}`;
}

/**
 * Parse time string to seconds
 * @param {string} timeStr - Format: HH:MM:SS.mmm or MM:SS.mmm or SS.mmm
 * @returns {number|null} null when it is not a time
 */
export function parseTime(timeStr) {
    if (typeof timeStr === 'number') return timeStr;
    const parts = timeStr.trim().replace(',', '.').split(':');
    if (parts.length > 3 || !parts.every(p => /^\s*(\d+\.?\d*|\.\d+)\s*$/.test(p))) return null;
    return parts.reduce((total, part) => total * 60 + parseFloat(part), 0);
}

/**
 * What is left of a video once some stretches are cut out of it. The cuts may
 * overlap, lie inside one another and come in any order.
 * @param {{start: number, end: number}[]} cuts
 * @param {number} duration
 * @returns {{start: number, end: number}[]}
 */
export function keptSegments(cuts, duration) {
    const kept = [];
    let from = 0;
    for (const cut of [...cuts].sort((a, b) => a.start - b.start)) {
        if (cut.start > from) kept.push({ start: from, end: Math.min(cut.start, duration) });
        from = Math.max(from, cut.end);
    }
    if (from < duration) kept.push({ start: from, end: duration });
    return kept;
}

/**
 * Format file size in bytes to human readable
 * @param {number} bytes
 * @returns {string}
 */
export function formatFileSize(bytes) {
    const units = ['B', 'KB', 'MB', 'GB'];
    let size = bytes;
    let unitIndex = 0;
    while (size >= 1024 && unitIndex < units.length - 1) {
        size /= 1024;
        unitIndex++;
    }
    return `${size.toFixed(1)} ${units[unitIndex]}`;
}

/**
 * Generate a unique ID
 * @returns {string}
 */
export function generateId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        return crypto.randomUUID();
    }
    return 'id-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
}

/**
 * Sanitize filename for download
 * @param {string} filename - Original filename
 * @returns {string} Sanitized filename
 */
export function sanitizeFilename(filename) {
    if (!filename) return 'video.mp4';
    
    // Remove invalid filename characters
    let sanitized = filename.replace(/[<>:"/\\|?*]/g, '_');

    // Ensure we have a file extension
    if (!sanitized.match(/\.\w+$/)) {
        sanitized += '.mp4';
    }

    return sanitized;
}

/** How far a pixel's colour has to move, of 0 to 1, to count as changed: past compression noise. */
const PIXEL_CHANGE = 0.08;

/**
 * The share of the pixels that differ between two frames. A share rather than
 * the average difference: with a still camera one person crossing the picture
 * is a small average, and went unnoticed.
 * @param {Uint8ClampedArray} a - RGBA
 * @param {Uint8ClampedArray} b - RGBA, as long
 * @returns {number} 0 to 1; 1 for frames of different sizes
 */
export function changedShare(a, b) {
    if (a.length !== b.length) return 1;
    if (a.length === 0) return 0;
    let changed = 0;
    for (let i = 0; i < a.length; i += 4) {
        const diff = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
        if (diff > PIXEL_CHANGE * 765) changed++;
    }
    return changed / (a.length / 4);
}
