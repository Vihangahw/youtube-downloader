export const TIME_RE = /^(\d+(\.\d+)?|\d+:[0-5]?\d(\.\d+)?|\d+:[0-5]?\d:[0-5]?\d(\.\d+)?)$/;

export function parseTime(value: string): number | null {
    if (!value.trim()) return null;
    return value
        .trim()
        .split(':')
        .reduce((acc, part) => acc * 60 + parseFloat(part), 0);
}

export function formatDuration(seconds: number | null | undefined): string {
    if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return '';
    const s = Math.max(0, Math.floor(seconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return h
        ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
        : `${m}:${String(sec).padStart(2, '0')}`;
}

export function formatBytes(bytes: number | null | undefined, approx = false): string {
    if (!bytes) return '—';
    const prefix = approx ? '~' : '';
    if (bytes >= 1024 ** 3) return `${prefix}${(bytes / 1024 ** 3).toFixed(1)} GB`;
    if (bytes >= 1024 ** 2) return `${prefix}${Math.round(bytes / 1024 ** 2)} MB`;
    return `${prefix}${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function formatSpeed(bytesPerSecond: number | null | undefined): string {
    if (!bytesPerSecond) return '';
    if (bytesPerSecond >= 1024 ** 2) return `${(bytesPerSecond / 1024 ** 2).toFixed(1)} MB/s`;
    return `${Math.round(bytesPerSecond / 1024)} KB/s`;
}

export function formatEta(seconds: number | null | undefined): string {
    if (seconds === null || seconds === undefined) return '';
    if (seconds < 60) return `${Math.max(1, Math.round(seconds))}s left`;
    return `${formatDuration(seconds)} left`;
}

export function isValidUrl(value: string): boolean {
    try {
        const url = new URL(value.trim());
        return (url.protocol === 'http:' || url.protocol === 'https:') && Boolean(url.hostname.includes('.'));
    } catch {
        return false;
    }
}

/** How widely a source codec plays, used for the compatibility column. */
export function codecCompatibility(codec?: string): { label: string; tone: 'good' | 'ok' | 'limited' } {
    switch (codec) {
        case 'H.264':
            return { label: 'Plays everywhere', tone: 'good' };
        case 'H.265':
            return { label: 'Modern devices', tone: 'ok' };
        case 'VP9':
            return { label: 'Browsers, Android', tone: 'ok' };
        case 'AV1':
            return { label: 'Newer devices only', tone: 'limited' };
        default:
            return { label: 'Varies', tone: 'ok' };
    }
}

export function shortResolution(resolution?: string): string {
    return resolution ? resolution.replace(/\s*\(.*\)/, '') : '';
}
