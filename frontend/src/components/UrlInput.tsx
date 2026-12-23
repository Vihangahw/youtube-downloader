'use client';
import { ClipboardPaste, Link2, Search, X } from 'lucide-react';
import { Button, IconButton, cn } from './ui';

export function UrlInput({
    value,
    onChange,
    onSubmit,
    onPaste,
    loading,
    error,
    compact,
}: {
    value: string;
    onChange: (value: string) => void;
    onSubmit: () => void;
    onPaste: () => void;
    loading: boolean;
    error: string;
    /** Once a video is loaded the input becomes a slimmer toolbar. */
    compact: boolean;
}) {
    return (
        <div className={cn('transition-all duration-300', compact ? 'pt-6' : 'pt-14 sm:pt-24')}>
            {!compact && (
                <div className="mb-7 animate-fade-up text-center">
                    <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">Download a video</h1>
                    <p className="mt-2 text-sm text-fg-2">
                        Paste a link to see every available quality, then save it as MP4, MOV or audio.
                    </p>
                </div>
            )}

            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    onSubmit();
                }}
                className={cn('mx-auto', compact ? 'max-w-none' : 'max-w-2xl')}
            >
                <label htmlFor="video-url" className="mb-1.5 block text-xs font-medium text-fg-2">
                    Video URL
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                    <div
                        className={cn(
                            'group flex h-11 flex-1 items-center gap-2 rounded-lg border bg-surface pr-1 pl-3 shadow-card transition-[border-color,box-shadow] duration-150',
                            error
                                ? 'border-danger/60 focus-within:ring-3 focus-within:ring-danger/15'
                                : 'border-border hover:border-border-strong focus-within:border-fg-3 focus-within:ring-3 focus-within:ring-fg/10',
                        )}
                    >
                        <Link2 className="size-4 shrink-0 text-fg-3" aria-hidden />
                        <input
                            id="video-url"
                            type="url"
                            inputMode="url"
                            autoComplete="off"
                            spellCheck={false}
                            autoFocus
                            placeholder="Paste a YouTube link here..."
                            value={value}
                            onChange={(e) => onChange(e.target.value)}
                            aria-invalid={Boolean(error)}
                            aria-describedby={error ? 'url-error' : undefined}
                            className="h-full min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-3"
                        />
                        {value ? (
                            <IconButton icon={X} label="Clear link" onClick={() => onChange('')} />
                        ) : (
                            <IconButton icon={ClipboardPaste} label="Paste from clipboard" onClick={onPaste} />
                        )}
                    </div>
                    <Button
                        type="submit"
                        // Once results are showing, the download button is the primary action.
                        variant={compact ? 'secondary' : 'primary'}
                        size="lg"
                        icon={Search}
                        loading={loading}
                        disabled={!value.trim()}
                        className="sm:w-auto"
                    >
                        {loading ? 'Analysing…' : 'Check Qualities'}
                    </Button>
                </div>
                {error && (
                    <p id="url-error" role="alert" className="mt-2 text-xs text-danger">
                        {error}
                    </p>
                )}
            </form>
        </div>
    );
}
