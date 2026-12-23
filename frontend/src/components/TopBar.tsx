'use client';
import { Moon, Settings as SettingsIcon, Sun } from 'lucide-react';
import { IconButton, cn } from './ui';
import { API_URL } from '@/lib/api';

export type BackendState = 'checking' | 'online' | 'offline';

export function Logo() {
    return (
        <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
            <rect x="1" y="1" width="22" height="22" rx="6" className="fill-accent-strong" />
            <path d="M12 6.5v8m0 0-3.25-3.25M12 14.5l3.25-3.25" stroke="white" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <path d="M7.5 17.5h9" stroke="white" strokeWidth="1.9" strokeLinecap="round" opacity="0.75" />
        </svg>
    );
}

const stateText: Record<BackendState, string> = {
    checking: 'Connecting',
    online: 'Connected',
    offline: 'Offline',
};

export function TopBar({
    backend,
    theme,
    onToggleTheme,
    onOpenSettings,
}: {
    backend: BackendState;
    theme: 'dark' | 'light';
    onToggleTheme: () => void;
    onOpenSettings: () => void;
}) {
    return (
        <header className="sticky top-0 z-30 border-b border-border bg-bg/80 backdrop-blur-md">
            <div className="mx-auto flex h-14 max-w-[1240px] items-center gap-3 px-4 sm:px-6">
                <Logo />
                <span className="text-sm font-semibold tracking-tight">YouTube Downloader</span>

                <div className="ml-auto flex items-center gap-1">
                    <span
                        className="mr-2 hidden items-center gap-2 rounded-full border border-border px-2.5 py-1 text-xs text-fg-2 sm:inline-flex"
                        title={`Download server: ${API_URL}`}
                        role="status"
                    >
                        <span className="relative flex size-2">
                            {backend === 'online' && (
                                <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-40 [animation-duration:2.5s]" />
                            )}
                            <span
                                className={cn(
                                    'relative inline-flex size-2 rounded-full',
                                    backend === 'online' && 'bg-success',
                                    backend === 'offline' && 'bg-danger',
                                    backend === 'checking' && 'bg-fg-3',
                                )}
                            />
                        </span>
                        {stateText[backend]}
                    </span>
                    {/* Compact dot for small screens */}
                    <span
                        className={cn(
                            'mr-1 size-2 rounded-full sm:hidden',
                            backend === 'online' ? 'bg-success' : backend === 'offline' ? 'bg-danger' : 'bg-fg-3',
                        )}
                        role="status"
                        aria-label={`Server ${stateText[backend]}`}
                    />
                    <IconButton
                        icon={theme === 'dark' ? Sun : Moon}
                        label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                        onClick={onToggleTheme}
                    />
                    <IconButton icon={SettingsIcon} label="Settings" onClick={onOpenSettings} />
                </div>
            </div>
        </header>
    );
}
