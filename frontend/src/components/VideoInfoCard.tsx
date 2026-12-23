'use client';
import { Clock, Layers, Radio, User } from 'lucide-react';
import type { QualityOption, VideoInfo } from '@/lib/types';
import { formatDuration, shortResolution } from '@/lib/format';
import { Badge, Card } from './ui';

export function VideoInfoCard({ info }: { info: VideoInfo }) {
    const video = info.options.filter((o) => o.kind === 'video');
    const heights = video.map((o) => o.height ?? 0).filter(Boolean);
    const best = video.find((o) => o.id === 'best') ?? video[0];
    const lowest = video.reduce<QualityOption | undefined>(
        (min, o) => ((o.height ?? 0) < (min?.height ?? Infinity) ? o : min),
        undefined,
    );
    const codecs = [...new Set(video.map((o) => o.codec).filter(Boolean))];
    const streamCount = new Set(heights).size;

    return (
        <Card className="animate-fade-up overflow-hidden">
            <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-lg border border-border bg-elevated sm:w-48">
                    {info.thumbnail && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={info.thumbnail} alt="" className="size-full object-cover" />
                    )}
                    {info.isLive ? (
                        <span className="absolute right-1.5 bottom-1.5 inline-flex items-center gap-1 rounded bg-accent-strong px-1.5 py-0.5 text-[11px] font-semibold text-white">
                            <Radio className="size-3" aria-hidden /> LIVE
                        </span>
                    ) : (
                        info.duration && (
                            <span className="absolute right-1.5 bottom-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[11px] text-white">
                                {formatDuration(info.duration)}
                            </span>
                        )
                    )}
                </div>

                <div className="min-w-0 flex-1">
                    <h2 className="line-clamp-2 text-[15px] leading-snug font-semibold tracking-tight">{info.title}</h2>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-2">
                        {info.uploader && (
                            <span className="inline-flex items-center gap-1.5">
                                <User className="size-3.5 text-fg-3" aria-hidden />
                                {info.uploader}
                            </span>
                        )}
                        {!info.isLive && info.duration ? (
                            <span className="inline-flex items-center gap-1.5">
                                <Clock className="size-3.5 text-fg-3" aria-hidden />
                                {formatDuration(info.duration)}
                            </span>
                        ) : null}
                        {streamCount > 0 && (
                            <span className="inline-flex items-center gap-1.5">
                                <Layers className="size-3.5 text-fg-3" aria-hidden />
                                {streamCount} resolution{streamCount === 1 ? '' : 's'}
                            </span>
                        )}
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                        {best && (
                            <Badge tone="accent">
                                Up to {shortResolution(best.resolution)}
                                {best.fps && best.fps > 30 ? ` ${best.fps}fps` : ''}
                            </Badge>
                        )}
                        {lowest && lowest !== best && <Badge>From {shortResolution(lowest.resolution)}</Badge>}
                        {best?.hdr && <Badge tone="warning">HDR</Badge>}
                        {codecs.map((codec) => (
                            <Badge key={codec}>{codec}</Badge>
                        ))}
                        {info.options.some((o) => o.kind === 'audio') && <Badge>Audio</Badge>}
                    </div>
                </div>
            </div>
        </Card>
    );
}
