'use client';
import { useState } from 'react';
import { AlertTriangle, ChevronDown, Clock, HardDrive, MonitorSmartphone, Radio, Sparkles, Sun, type LucideIcon } from 'lucide-react';
import { cn } from './ui';

type Tone = 'info' | 'warning' | 'neutral';

/** Give each backend suggestion an icon and tone based on what it is about. */
function classify(text: string): { icon: LucideIcon; tone: Tone; title: string } {
    if (/^Highest quality/i.test(text)) return { icon: Sparkles, tone: 'neutral', title: 'Best available' };
    if (/ffmpeg/i.test(text)) return { icon: AlertTriangle, tone: 'warning', title: 'Limited formats' };
    if (/HDR/.test(text)) return { icon: Sun, tone: 'warning', title: 'HDR video' };
    if (/can't play|compatible/i.test(text)) return { icon: MonitorSmartphone, tone: 'info', title: 'Device compatibility' };
    if (/large|GB/.test(text)) return { icon: HardDrive, tone: 'warning', title: 'Large download' };
    if (/live stream/i.test(text)) return { icon: Radio, tone: 'info', title: 'Live stream' };
    if (/long video/i.test(text)) return { icon: Clock, tone: 'info', title: 'Long video' };
    return { icon: Sparkles, tone: 'neutral', title: 'Quality' };
}

const toneClass: Record<Tone, string> = {
    info: 'text-fg-2 [&_svg]:text-fg-2',
    warning: '[&_svg]:text-warning',
    neutral: '[&_svg]:text-success',
};

const VISIBLE = 2;

export function Advisories({ suggestions }: { suggestions: string[] }) {
    const [expanded, setExpanded] = useState(false);
    if (!suggestions.length) return null;
    // Warnings first, the plain "highest quality" note last.
    const items = suggestions
        .map((text) => ({ text, ...classify(text) }))
        .sort((a, b) => (a.tone === 'warning' ? 0 : a.tone === 'info' ? 1 : 2) - (b.tone === 'warning' ? 0 : b.tone === 'info' ? 1 : 2));
    const shown = expanded ? items : items.slice(0, VISIBLE);
    const hidden = items.length - VISIBLE;

    return (
        <div className="animate-fade-up space-y-1.5">
            <ul className="grid gap-1.5 md:grid-cols-2">
                {shown.map(({ text, icon: Icon, tone, title }) => (
                    <li
                        key={text}
                        className={cn('flex gap-2.5 rounded-lg border border-border bg-surface/60 px-3 py-2.5', toneClass[tone])}
                    >
                        <Icon className="mt-px size-4 shrink-0" aria-hidden />
                        <div className="min-w-0">
                            <p className="text-xs font-medium text-fg">{title}</p>
                            <p className="mt-0.5 text-xs leading-relaxed text-fg-2">{text}</p>
                        </div>
                    </li>
                ))}
            </ul>
            {hidden > 0 && (
                <button
                    type="button"
                    onClick={() => setExpanded((v) => !v)}
                    aria-expanded={expanded}
                    className="inline-flex items-center gap-1 rounded px-1 text-xs text-fg-3 transition-colors hover:text-fg"
                >
                    <ChevronDown className={cn('size-3.5 transition-transform', expanded && 'rotate-180')} aria-hidden />
                    {expanded ? 'Show fewer notes' : `Show ${hidden} more note${hidden === 1 ? '' : 's'}`}
                </button>
            )}
        </div>
    );
}
