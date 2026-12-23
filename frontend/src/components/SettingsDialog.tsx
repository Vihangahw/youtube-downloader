'use client';
import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { API_URL } from '@/lib/api';
import type { AudioFormat, Container, Settings } from '@/lib/types';
import { Button, IconButton, Segmented } from './ui';
import type { BackendState } from './TopBar';

export function SettingsDialog({
    open,
    onClose,
    settings,
    onChange,
    theme,
    onThemeChange,
    backend,
    ffmpeg,
}: {
    open: boolean;
    onClose: () => void;
    settings: Settings;
    onChange: (settings: Settings) => void;
    theme: 'dark' | 'light';
    onThemeChange: (theme: 'dark' | 'light') => void;
    backend: BackendState;
    ffmpeg: boolean | null;
}) {
    const ref = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        const dialog = ref.current;
        if (!dialog) return;
        if (open && !dialog.open) dialog.showModal();
        if (!open && dialog.open) dialog.close();
    }, [open]);

    return (
        <dialog
            ref={ref}
            onClose={onClose}
            onClick={(e) => e.target === ref.current && onClose()}
            aria-labelledby="settings-title"
            className="m-auto w-[min(440px,calc(100vw-2rem))] rounded-xl border border-border bg-surface p-0 text-fg shadow-card backdrop:bg-black/50"
        >
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
                <h2 id="settings-title" className="text-sm font-semibold">
                    Settings
                </h2>
                <IconButton icon={X} label="Close settings" onClick={onClose} />
            </div>

            <div className="space-y-5 px-5 py-5">
                <Row label="Theme">
                    <Segmented
                        label="Theme"
                        value={theme}
                        onChange={onThemeChange}
                        options={[
                            { value: 'dark', label: 'Dark' },
                            { value: 'light', label: 'Light' },
                        ]}
                    />
                </Row>
                <Row label="Default video format" hint="Used each time you analyse a new video.">
                    <Segmented<Container>
                        label="Default video format"
                        value={settings.defaultContainer}
                        onChange={(defaultContainer) => onChange({ ...settings, defaultContainer })}
                        options={[
                            { value: 'mp4', label: 'MP4' },
                            { value: 'mov', label: 'MOV' },
                            { value: 'original', label: 'WebM' },
                        ]}
                    />
                </Row>
                <Row label="Default audio format">
                    <Segmented<AudioFormat>
                        label="Default audio format"
                        value={settings.defaultAudioFormat}
                        onChange={(defaultAudioFormat) => onChange({ ...settings, defaultAudioFormat })}
                        options={[
                            { value: 'm4a', label: 'M4A' },
                            { value: 'mp3', label: 'MP3' },
                        ]}
                    />
                </Row>

                <dl className="space-y-2 rounded-lg border border-border bg-bg px-3.5 py-3 text-xs">
                    <div className="flex justify-between gap-4">
                        <dt className="text-fg-3">Download server</dt>
                        <dd className="truncate font-mono text-fg-2">{API_URL}</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                        <dt className="text-fg-3">Status</dt>
                        <dd className="text-fg-2">{backend === 'online' ? 'Connected' : backend === 'offline' ? 'Not reachable' : 'Checking…'}</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                        <dt className="text-fg-3">FFmpeg</dt>
                        <dd className="text-fg-2">
                            {ffmpeg === null ? 'Unknown' : ffmpeg ? 'Available' : 'Not installed (conversion disabled)'}
                        </dd>
                    </div>
                </dl>
            </div>

            <div className="flex justify-end border-t border-border px-5 py-3">
                <Button variant="secondary" size="sm" onClick={onClose}>
                    Done
                </Button>
            </div>
        </dialog>
    );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
    return (
        <div>
            <p className="mb-1.5 text-xs font-medium text-fg-2">{label}</p>
            {children}
            {hint && <p className="mt-1.5 text-xs text-fg-3">{hint}</p>}
        </div>
    );
}
