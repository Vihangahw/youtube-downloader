'use client';
import { useCallback, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import type { Toast, ToastTone } from '@/lib/types';
import { cn } from './ui';

const TOAST_MS = 4500;

export function useToasts() {
    const [toasts, setToasts] = useState<Toast[]>([]);
    const nextId = useRef(1);

    const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

    const notify = useCallback(
        (tone: ToastTone, title: string, description?: string) => {
            const id = nextId.current++;
            setToasts((t) => [...t.slice(-3), { id, tone, title, description }]);
            setTimeout(() => dismiss(id), TOAST_MS);
        },
        [dismiss],
    );

    return { toasts, notify, dismiss };
}

const ICONS = { success: CheckCircle2, error: AlertCircle, info: Info };
const COLORS = { success: 'text-success', error: 'text-danger', info: 'text-fg-2' };

export function Toasts({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: number) => void }) {
    return (
        <div
            className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-end gap-2 sm:inset-x-auto sm:right-5 sm:bottom-5"
            role="status"
            aria-live="polite"
        >
            {toasts.map((toast) => {
                const Icon = ICONS[toast.tone];
                return (
                    <div
                        key={toast.id}
                        className="pointer-events-auto flex w-full animate-toast-in items-start gap-3 rounded-lg border border-border bg-elevated px-3.5 py-3 shadow-card sm:w-[340px]"
                    >
                        <Icon className={cn('mt-0.5 size-4 shrink-0', COLORS[toast.tone])} aria-hidden />
                        <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-medium">{toast.title}</p>
                            {toast.description && <p className="mt-0.5 line-clamp-2 text-xs text-fg-2">{toast.description}</p>}
                        </div>
                        <button
                            type="button"
                            onClick={() => onDismiss(toast.id)}
                            aria-label="Dismiss notification"
                            className="-mr-1 rounded p-0.5 text-fg-3 transition-colors hover:text-fg"
                        >
                            <X className="size-3.5" aria-hidden />
                        </button>
                    </div>
                );
            })}
        </div>
    );
}
