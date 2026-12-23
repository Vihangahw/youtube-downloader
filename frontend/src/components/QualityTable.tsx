'use client';
import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Check } from 'lucide-react';
import type { QualityOption } from '@/lib/types';
import { codecCompatibility, formatBytes, shortResolution } from '@/lib/format';
import { Badge, Card, SectionTitle, cn } from './ui';

type SortKey = 'resolution' | 'fps' | 'size';
type Sort = { key: SortKey; dir: 'asc' | 'desc' } | null;

const SPECIAL_NAMES: Record<string, string> = {
    best: 'Best available',
    'best-sdr': 'Best SDR',
    compat: 'Most compatible',
};

const sortValue = (o: QualityOption, key: SortKey) =>
    key === 'resolution' ? o.height ?? 0 : key === 'fps' ? o.fps ?? 0 : o.estimatedSize ?? 0;

// Desktop grid: resolution | fps | codec | hdr | size | compatibility | check
const GRID = 'md:grid md:grid-cols-[minmax(0,1.7fr)_64px_72px_56px_88px_minmax(0,1.3fr)_20px] md:items-center md:gap-3';

export function QualityTable({
    options,
    selected,
    onSelect,
    sizeFactor,
}: {
    options: QualityOption[];
    selected: string;
    onSelect: (id: string) => void;
    /** Scales size estimates when only a clip is downloaded. */
    sizeFactor: number;
}) {
    const [sort, setSort] = useState<Sort>(null);
    const [codecFilter, setCodecFilter] = useState('all');

    const codecs = useMemo(() => [...new Set(options.map((o) => o.codec).filter(Boolean))] as string[], [options]);

    const rows = useMemo(() => {
        const filtered = codecFilter === 'all' ? options : options.filter((o) => o.codec === codecFilter);
        if (!sort) return filtered;
        const dir = sort.dir === 'asc' ? 1 : -1;
        return [...filtered].sort((a, b) => (sortValue(a, sort.key) - sortValue(b, sort.key)) * dir);
    }, [options, sort, codecFilter]);

    const toggleSort = (key: SortKey) =>
        setSort((s) => (s?.key !== key ? { key, dir: 'desc' } : s.dir === 'desc' ? { key, dir: 'asc' } : null));

    const SortHeader = ({ k, children, className }: { k: SortKey; children: React.ReactNode; className?: string }) => {
        const active = sort?.key === k;
        const Icon = !active ? ArrowUpDown : sort.dir === 'desc' ? ArrowDown : ArrowUp;
        return (
            <button
                type="button"
                onClick={() => toggleSort(k)}
                aria-pressed={active}
                title={active ? (sort.dir === 'desc' ? 'Sorted high to low' : 'Sorted low to high') : 'Sort'}
                className={cn(
                    'inline-flex items-center gap-1 rounded transition-colors hover:text-fg',
                    active ? 'text-fg' : 'text-fg-3',
                    className,
                )}
            >
                {children}
                <Icon className={cn('size-3', !active && 'opacity-50')} aria-hidden />
            </button>
        );
    };

    return (
        <Card className="animate-fade-up p-4">
            <SectionTitle
                aside={
                    codecs.length > 1 && (
                        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter by codec">
                            {['all', ...codecs].map((c) => (
                                <button
                                    key={c}
                                    type="button"
                                    aria-pressed={codecFilter === c}
                                    onClick={() => setCodecFilter(c)}
                                    className={cn(
                                        'h-6 rounded-md px-2 text-[11px] font-medium transition-colors',
                                        codecFilter === c ? 'bg-elevated text-fg ring-1 ring-border-strong' : 'text-fg-3 hover:text-fg',
                                    )}
                                >
                                    {c === 'all' ? 'All' : c}
                                </button>
                            ))}
                        </div>
                    )
                }
            >
                Quality
            </SectionTitle>

            {/* Mobile sort control (desktop sorts from the column headers) */}
            <div className="mb-2 flex items-center gap-3 text-[11px] md:hidden">
                <span className="text-fg-3">Sort</span>
                <SortHeader k="resolution">Resolution</SortHeader>
                <SortHeader k="fps">FPS</SortHeader>
                <SortHeader k="size">Size</SortHeader>
            </div>

            <div className={cn('hidden border-b border-border px-3 pb-2 text-[11px] font-medium text-fg-3', GRID)}>
                <SortHeader k="resolution">Resolution</SortHeader>
                <SortHeader k="fps">FPS</SortHeader>
                <span>Codec</span>
                <span>HDR</span>
                <SortHeader k="size" className="justify-self-end">
                    Size
                </SortHeader>
                <span>Compatibility</span>
                <span className="sr-only">Selected</span>
            </div>

            <div role="radiogroup" aria-label="Video quality" className="mt-1 grid gap-1.5 md:gap-0.5">
                {rows.length === 0 && <p className="px-3 py-6 text-center text-xs text-fg-3">No streams match this codec.</p>}
                {rows.map((o) => {
                    const isSelected = o.id === selected;
                    const compat = codecCompatibility(o.codec);
                    const size = o.estimatedSize ? o.estimatedSize * sizeFactor : null;
                    const name = SPECIAL_NAMES[o.id];
                    return (
                        <label
                            key={o.id}
                            className={cn(
                                'relative block cursor-pointer rounded-lg border px-3 py-2.5 transition-[background-color,border-color] duration-150 md:py-2',
                                'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/50',
                                GRID,
                                isSelected
                                    ? 'border-accent/45 bg-accent/[0.06]'
                                    : 'border-border md:border-transparent hover:bg-hover',
                                !o.available && 'cursor-not-allowed opacity-45 hover:bg-transparent',
                            )}
                        >
                            <input
                                type="radio"
                                name="video-quality"
                                value={o.id}
                                checked={isSelected}
                                disabled={!o.available}
                                onChange={() => onSelect(o.id)}
                                className="sr-only"
                            />

                            {/* Resolution + name */}
                            <span className="flex min-w-0 items-center gap-2">
                                <span className="font-mono text-[13px] font-medium tabular-nums">{shortResolution(o.resolution)}</span>
                                {name && !o.recommended && <span className="truncate text-xs text-fg-2">{name}</span>}
                                {o.recommended && <Badge tone="accent">Recommended</Badge>}
                                {/* Mobile-only size & check */}
                                <span className="ml-auto flex items-center gap-2 md:hidden">
                                    <span className="font-mono text-xs text-fg-2 tabular-nums">{formatBytes(size, true)}</span>
                                    <Check className={cn('size-4 text-accent transition-opacity', isSelected ? 'opacity-100' : 'opacity-0')} aria-hidden />
                                </span>
                            </span>

                            {/* Mobile meta line */}
                            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-2 md:hidden">
                                {o.fps ? <span>{o.fps} fps</span> : null}
                                <span className="text-fg-3">·</span>
                                <span>{o.codec}</span>
                                {o.hdr && <Badge tone="warning">HDR</Badge>}
                                <span className="text-fg-3">·</span>
                                <CompatLabel {...compat} />
                                {!o.available && <span className="text-danger">needs FFmpeg</span>}
                            </span>

                            {/* Desktop cells */}
                            <span className="hidden font-mono text-xs text-fg-2 tabular-nums md:block">{o.fps ?? '—'}</span>
                            <span className="hidden text-xs text-fg-2 md:block">{o.codec}</span>
                            <span className="hidden md:block">{o.hdr ? <Badge tone="warning">HDR</Badge> : <span className="text-xs text-fg-3">—</span>}</span>
                            <span className="hidden justify-self-end font-mono text-xs text-fg-2 tabular-nums md:block">{formatBytes(size, true)}</span>
                            <span className="hidden min-w-0 md:block">
                                {o.available ? <CompatLabel {...compat} /> : <span className="text-xs text-danger">Needs FFmpeg</span>}
                            </span>
                            <span className="hidden md:flex md:justify-end">
                                <span
                                    className={cn(
                                        'flex size-4 items-center justify-center rounded-full border transition-all duration-150',
                                        isSelected ? 'scale-100 border-accent bg-accent' : 'border-border-strong',
                                    )}
                                    aria-hidden
                                >
                                    <span className={cn('size-1.5 rounded-full bg-white transition-transform', isSelected ? 'scale-100' : 'scale-0')} />
                                </span>
                            </span>
                        </label>
                    );
                })}
            </div>
        </Card>
    );
}

function CompatLabel({ label, tone }: { label: string; tone: 'good' | 'ok' | 'limited' }) {
    return (
        <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-fg-2">
            <span
                className={cn(
                    'size-1.5 shrink-0 rounded-full',
                    tone === 'good' ? 'bg-success' : tone === 'ok' ? 'bg-fg-3' : 'bg-warning',
                )}
                aria-hidden
            />
            <span className="truncate">{label}</span>
        </span>
    );
}
