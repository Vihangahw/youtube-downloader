'use client';
import React from 'react';
import { Loader2, type LucideIcon } from 'lucide-react';

export function cn(...classes: (string | false | null | undefined)[]): string {
    return classes.filter(Boolean).join(' ');
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger-ghost';
type ButtonSize = 'sm' | 'md' | 'lg';

const buttonVariants: Record<ButtonVariant, string> = {
    primary:
        'bg-accent-strong text-white hover:brightness-110 active:brightness-95 shadow-[inset_0_1px_0_rgb(255_255_255/0.12)]',
    secondary: 'bg-elevated text-fg border border-border hover:bg-hover hover:border-border-strong',
    ghost: 'text-fg-2 hover:text-fg hover:bg-hover',
    'danger-ghost': 'text-fg-2 hover:text-danger hover:bg-danger/10',
};

const buttonSizes: Record<ButtonSize, string> = {
    sm: 'h-8 px-3 text-[13px] gap-1.5',
    md: 'h-9 px-3.5 text-sm gap-2',
    lg: 'h-11 px-5 text-sm gap-2',
};

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: ButtonVariant;
    size?: ButtonSize;
    icon?: LucideIcon;
    loading?: boolean;
}

export function Button({
    variant = 'secondary',
    size = 'md',
    icon: Icon,
    loading = false,
    className,
    children,
    disabled,
    ...props
}: ButtonProps) {
    return (
        <button
            {...props}
            disabled={disabled || loading}
            className={cn(
                'inline-flex shrink-0 items-center justify-center rounded-lg font-medium whitespace-nowrap',
                'transition-[background-color,border-color,color,filter,transform] duration-150 active:scale-[0.98]',
                'disabled:pointer-events-none disabled:opacity-45',
                buttonVariants[variant],
                buttonSizes[size],
                className,
            )}
        >
            {loading ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
                Icon && <Icon className="size-4" aria-hidden strokeWidth={2} />
            )}
            {children}
        </button>
    );
}

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    icon: LucideIcon;
    label: string;
    tone?: 'default' | 'danger';
}

export function IconButton({ icon: Icon, label, tone = 'default', className, ...props }: IconButtonProps) {
    return (
        <button
            {...props}
            type={props.type ?? 'button'}
            aria-label={label}
            title={label}
            className={cn(
                'inline-flex size-8 shrink-0 items-center justify-center rounded-md transition-colors duration-150',
                'disabled:pointer-events-none disabled:opacity-40',
                tone === 'danger' ? 'text-fg-3 hover:bg-danger/10 hover:text-danger' : 'text-fg-2 hover:bg-hover hover:text-fg',
                className,
            )}
        >
            <Icon className="size-4" aria-hidden strokeWidth={2} />
        </button>
    );
}

export interface SegmentOption<T extends string> {
    value: T;
    label: string;
    icon?: LucideIcon;
    disabled?: boolean;
    title?: string;
}

/** Radio-group style segmented control with arrow-key support. */
export function Segmented<T extends string>({
    value,
    onChange,
    options,
    label,
    className,
    stretch = true,
}: {
    value: T;
    onChange: (value: T) => void;
    options: SegmentOption<T>[];
    label: string;
    className?: string;
    stretch?: boolean;
}) {
    const refs = React.useRef<(HTMLButtonElement | null)[]>([]);

    const move = (from: number, step: number) => {
        for (let i = 1; i <= options.length; i++) {
            const next = (from + step * i + options.length) % options.length;
            if (!options[next].disabled) {
                onChange(options[next].value);
                refs.current[next]?.focus();
                return;
            }
        }
    };

    return (
        <div
            role="radiogroup"
            aria-label={label}
            className={cn('flex rounded-lg border border-border bg-bg p-0.5', stretch && 'w-full', className)}
        >
            {options.map((option, index) => {
                const active = option.value === value;
                const Icon = option.icon;
                return (
                    <button
                        key={option.value}
                        ref={(el) => {
                            refs.current[index] = el;
                        }}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        tabIndex={active ? 0 : -1}
                        disabled={option.disabled}
                        title={option.title}
                        onClick={() => onChange(option.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                                e.preventDefault();
                                move(index, 1);
                            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                                e.preventDefault();
                                move(index, -1);
                            }
                        }}
                        className={cn(
                            'inline-flex h-8 items-center justify-center gap-1.5 rounded-md px-2 text-[13px] font-medium whitespace-nowrap transition-all duration-150 sm:px-3',
                            stretch && 'flex-1',
                            active
                                ? 'bg-elevated text-fg shadow-[0_1px_2px_rgb(0_0_0/0.25)] ring-1 ring-border-strong'
                                : 'text-fg-2 hover:text-fg',
                            'disabled:cursor-not-allowed disabled:opacity-40',
                        )}
                    >
                        {Icon && <Icon className="hidden size-3.5 min-[400px]:block" aria-hidden />}
                        {option.label}
                    </button>
                );
            })}
        </div>
    );
}

type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

const badgeTones: Record<BadgeTone, string> = {
    neutral: 'bg-elevated text-fg-2 ring-border',
    accent: 'bg-accent/10 text-accent ring-accent/25',
    success: 'bg-success/10 text-success ring-success/25',
    warning: 'bg-warning/10 text-warning ring-warning/25',
    danger: 'bg-danger/10 text-danger ring-danger/25',
};

export function Badge({
    tone = 'neutral',
    children,
    className,
}: {
    tone?: BadgeTone;
    children: React.ReactNode;
    className?: string;
}) {
    return (
        <span
            className={cn(
                'inline-flex h-5 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium tracking-wide ring-1 ring-inset',
                badgeTones[tone],
                className,
            )}
        >
            {children}
        </span>
    );
}

export function FieldLabel({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
    return (
        <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-medium text-fg-2">
            {children}
        </label>
    );
}

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
    return (
        <section className={cn('rounded-xl border border-border bg-surface shadow-card', className)}>{children}</section>
    );
}

export function SectionTitle({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
    return (
        <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-[13px] font-semibold tracking-tight text-fg">{children}</h2>
            {aside}
        </div>
    );
}

export function ProgressBar({ value, tone = 'accent' }: { value: number | null; tone?: 'accent' | 'success' }) {
    const color = tone === 'success' ? 'bg-success' : 'bg-accent';
    return (
        <div
            className="h-1 w-full overflow-hidden rounded-full bg-elevated"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={value ?? undefined}
        >
            {value === null ? (
                <div className={cn('h-full w-2/5 rounded-full animate-indeterminate', color)} />
            ) : (
                <div
                    className={cn('h-full rounded-full transition-[width] duration-500 ease-out', color)}
                    style={{ width: `${Math.max(2, Math.min(100, value))}%` }}
                />
            )}
        </div>
    );
}

export const inputClass = cn(
    'h-10 w-full rounded-lg border border-border bg-bg px-3 text-sm text-fg placeholder:text-fg-3',
    'transition-[border-color,box-shadow] duration-150 outline-none',
    'hover:border-border-strong focus:border-fg-3 focus:ring-3 focus:ring-fg/10',
    'aria-[invalid=true]:border-danger/60 aria-[invalid=true]:focus:ring-danger/15',
);
