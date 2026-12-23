'use client';
import { AlertCircle, CheckCircle2, Clock3, Download, Film, Inbox, Loader2, Music, RotateCw, Settings2, X, type LucideIcon } from 'lucide-react';
import type { DownloadItem } from '@/lib/types';
import { api } from '@/lib/api';
import { formatBytes, formatEta, formatSpeed } from '@/lib/format';
import { Button, Card, IconButton, ProgressBar, cn } from './ui';

type Phase = 'queued' | 'preparing' | 'downloading' | 'processing' | 'completed' | 'failed';

/** Map backend status (plus how far it has got) to what the user sees. */
function phaseOf(item: DownloadItem): Phase {
    switch (item.status) {
        case 'Pending':
            return 'queued';
        case 'Downloading':
            // No bytes or speed reported yet: yt-dlp is still resolving streams.
            return !item.speed && !item.progress && !item.startTime && !item.endTime ? 'preparing' : 'downloading';
        case 'Processing':
            return 'processing';
        case 'Completed':
            return 'completed';
        default:
            return 'failed';
    }
}

const PHASES: Record<Phase, { label: string; icon: LucideIcon; className: string; spin?: boolean }> = {
    queued: { label: 'Queued', icon: Clock3, className: 'text-fg-3' },
    preparing: { label: 'Preparing', icon: Loader2, className: 'text-fg-2', spin: true },
    downloading: { label: 'Downloading', icon: Download, className: 'text-accent' },
    processing: { label: 'Processing', icon: Settings2, className: 'text-warning' },
    completed: { label: 'Completed', icon: CheckCircle2, className: 'text-success' },
    failed: { label: 'Failed', icon: AlertCircle, className: 'text-danger' },
};

export function DownloadQueue({
    items,
    onRetry,
    onRemove,
    onSave,
    onClearCompleted,
}: {
    items: DownloadItem[];
    onRetry: (item: DownloadItem) => void;
    onRemove: (item: DownloadItem) => void;
    onSave: (item: DownloadItem) => void;
    onClearCompleted: () => void;
}) {
    const active = items.filter((i) => ['Pending', 'Downloading', 'Processing'].includes(i.status)).length;
    const completed = items.filter((i) => i.status === 'Completed').length;

    return (
        <Card className="flex flex-col lg:max-h-[calc(100vh-6rem)]">
            <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border px-4">
                <h2 className="flex items-center gap-2 text-[13px] font-semibold tracking-tight">
                    Downloads
                    {items.length > 0 && (
                        <span className="rounded-md bg-elevated px-1.5 py-0.5 font-mono text-[11px] font-medium text-fg-2">
                            {active ? `${active} active` : items.length}
                        </span>
                    )}
                </h2>
                {completed > 0 && (
                    <Button variant="ghost" size="sm" onClick={onClearCompleted}>
                        Clear completed
                    </Button>
                )}
            </div>

            {items.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                    <span className="mb-3 flex size-10 items-center justify-center rounded-xl border border-border bg-elevated">
                        <Inbox className="size-5 text-fg-3" aria-hidden />
                    </span>
                    <p className="text-[13px] text-fg-2">Your downloads will appear here.</p>
                    <p className="mt-1 text-xs text-fg-3">Several downloads can run at the same time.</p>
                </div>
            ) : (
                <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto" aria-live="polite">
                    {[...items].reverse().map((item) => (
                        <QueueRow key={item.id} item={item} onRetry={onRetry} onRemove={onRemove} onSave={onSave} />
                    ))}
                </ul>
            )}
        </Card>
    );
}

function QueueRow({
    item,
    onRetry,
    onRemove,
    onSave,
}: {
    item: DownloadItem;
    onRetry: (item: DownloadItem) => void;
    onRemove: (item: DownloadItem) => void;
    onSave: (item: DownloadItem) => void;
}) {
    const phase = phaseOf(item);
    const meta = PHASES[phase];
    const StatusIcon = meta.icon;
    const running = phase === 'downloading' || phase === 'processing' || phase === 'preparing' || phase === 'queued';
    const isClip = Boolean(item.startTime || item.endTime);

    // Progress is real: null means the backend can't measure it (clips, merging).
    const progress = phase === 'queued' || phase === 'preparing' ? null : item.progress;
    const showPercent = progress !== null && (phase === 'downloading' || (phase === 'processing' && item.stage));

    const statusLabel =
        phase === 'processing'
            ? item.stage || 'Merging streams'
            : phase === 'completed' && item.saved
              ? 'Saved'
              : phase === 'completed' && item.serverRemoved === 'expired'
                ? 'Expired'
                : meta.label;

    const stats = [
        statusLabel,
        phase === 'completed' && item.saved
            ? item.serverRemoved
                ? 'removed from server'
                : 'server copy removed shortly'
            : null,
        phase === 'completed' && item.serverRemoved === 'expired' ? 'not saved in time, removed from server' : null,
        phase === 'completed' && item.serverRemoved === 'lost' && !item.saved
            ? 'no longer on the server (it was restarted)'
            : null,
        showPercent ? `${Math.floor(progress ?? 0)}%` : null,
        phase === 'downloading' ? formatSpeed(item.speed) : null,
        phase === 'downloading' ? formatEta(item.eta) : null,
        phase === 'downloading' && isClip && progress === null ? 'Cutting clip' : null,
    ].filter(Boolean);

    const size = item.fileSize ?? item.totalBytes ?? item.estimatedSize;

    return (
        <li className="animate-fade-up px-4 py-3.5">
            <div className="flex gap-3">
                <div className="relative h-11 w-[72px] shrink-0 overflow-hidden rounded-md border border-border bg-elevated">
                    {item.thumbnail ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={item.thumbnail} alt="" className="size-full object-cover" />
                    ) : (
                        <span className="flex size-full items-center justify-center text-fg-3">
                            {item.kind === 'audio' ? <Music className="size-4" /> : <Film className="size-4" />}
                        </span>
                    )}
                </div>

                <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-2">
                        <p className="line-clamp-2 flex-1 text-[13px] leading-snug font-medium" title={item.title}>
                            {item.title}
                        </p>
                        <IconButton
                            icon={X}
                            label={running ? 'Hide from list' : 'Remove'}
                            tone="danger"
                            onClick={() => onRemove(item)}
                            className="-mt-1 -mr-2 size-7"
                        />
                    </div>
                    <p className="mt-0.5 flex flex-wrap gap-x-1.5 text-xs text-fg-3">
                        <span>{item.qualitySummary}</span>
                        <span>·</span>
                        <span>{item.formatSummary}</span>
                        {isClip && (
                            <>
                                <span>·</span>
                                <span className="font-mono">
                                    {item.startTime || '0:00'}–{item.endTime || 'end'}
                                </span>
                            </>
                        )}
                        {size ? (
                            <>
                                <span>·</span>
                                <span className="font-mono">{formatBytes(size, !item.fileSize)}</span>
                            </>
                        ) : null}
                    </p>
                </div>
            </div>

            {running && (
                <div className="mt-3">
                    <ProgressBar value={progress} />
                </div>
            )}

            <div className="mt-2 flex items-center gap-2">
                <p className={cn('flex min-w-0 flex-1 items-center gap-1.5 text-xs', meta.className)}>
                    <StatusIcon className={cn('size-3.5 shrink-0', meta.spin && 'animate-spin')} aria-hidden />
                    <span className="truncate">
                        {stats.map((s, i) => (
                            <span key={i} className={i === 0 ? '' : 'text-fg-2'}>
                                {i > 0 && <span className="text-fg-3"> · </span>}
                                {s}
                            </span>
                        ))}
                    </span>
                </p>
                {phase === 'completed' && !item.serverRemoved && (
                    <a
                        href={api.fileUrl(item.taskId)}
                        onClick={() => onSave(item)}
                        className="inline-flex h-7 items-center gap-1.5 rounded-md bg-success/12 px-2.5 text-xs font-medium text-success ring-1 ring-success/25 ring-inset transition-colors hover:bg-success/20"
                    >
                        <Download className="size-3.5" aria-hidden />
                        {item.saved ? 'Save again' : 'Save file'}
                    </a>
                )}
                {phase === 'failed' && (
                    <Button variant="secondary" size="sm" icon={RotateCw} onClick={() => onRetry(item)} className="h-7">
                        Retry
                    </Button>
                )}
            </div>

            {item.error && <p className="mt-1.5 text-xs leading-relaxed break-words text-danger/90">{item.error}</p>}
            {phase === 'completed' && !item.serverRemoved && !item.saved && (
                <p className="mt-1 text-[11px] text-fg-3">The server deletes its copy once you&apos;ve saved it.</p>
            )}
            {phase === 'completed' && item.filename && (
                <p className="mt-1 truncate font-mono text-[11px] text-fg-3" title={item.filename}>
                    {item.filename}
                </p>
            )}
        </li>
    );
}
