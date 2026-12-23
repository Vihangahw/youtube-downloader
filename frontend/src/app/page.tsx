'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Loader2, RotateCw } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { TIME_RE, formatDuration, isValidUrl, parseTime, shortResolution } from '@/lib/format';
import type { AudioFormat, Container, DownloadItem, DownloadMode, Settings, Status, VideoCodec, VideoInfo } from '@/lib/types';
import { TopBar, type BackendState } from '@/components/TopBar';
import { SettingsDialog } from '@/components/SettingsDialog';
import { UrlInput } from '@/components/UrlInput';
import { VideoInfoCard } from '@/components/VideoInfoCard';
import { Advisories } from '@/components/Advisories';
import { QualityTable } from '@/components/QualityTable';
import { DownloadConfig, type ClipState } from '@/components/DownloadConfig';
import { DownloadQueue } from '@/components/DownloadQueue';
import { Toasts, useToasts } from '@/components/Toasts';
import { Button, Card } from '@/components/ui';

const POLL_MS = 1000;
const HEALTH_MS = 15000;
const SETTINGS_KEY = 'ytd-settings';
const THEME_KEY = 'ytd-theme';
const QUEUE_KEY = 'ytd-queue';
const DEFAULT_SETTINGS: Settings = { defaultContainer: 'mp4', defaultAudioFormat: 'm4a' };
const CODEC_NAME: Record<VideoCodec, string> = { h264: 'H.264', h265: 'H.265' };

export default function Home() {
    const { toasts, notify, dismiss } = useToasts();

    // ---- app chrome: theme, settings, server status
    const [theme, setTheme] = useState<'dark' | 'light'>('dark');
    const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [backend, setBackend] = useState<BackendState>('checking');
    const [ffmpeg, setFfmpeg] = useState<boolean | null>(null);

    // ---- analysis
    const [url, setUrl] = useState('');
    const [urlError, setUrlError] = useState('');
    const [analysing, setAnalysing] = useState(false);
    const [analyseError, setAnalyseError] = useState('');
    const [info, setInfo] = useState<VideoInfo | null>(null);

    // ---- download configuration
    const [selectedVideo, setSelectedVideo] = useState('best');
    const [mode, setMode] = useState<DownloadMode>('full');
    const [container, setContainer] = useState<Container>('mp4');
    const [codecChoice, setCodecChoice] = useState<VideoCodec>('h264');
    const [audioFormat, setAudioFormat] = useState<AudioFormat>('m4a');
    const [audioClip, setAudioClip] = useState(false);
    const [clipStart, setClipStart] = useState('');
    const [clipEnd, setClipEnd] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState('');

    // ---- queue
    const [items, setItems] = useState<DownloadItem[]>([]);
    const pollers = useRef(new Map<string, ReturnType<typeof setInterval>>());

    // Load saved theme and settings.
    useEffect(() => {
        setTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
        try {
            const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
            if (saved) setSettings({ ...DEFAULT_SETTINGS, ...saved });
        } catch {
            /* ignore corrupt settings */
        }
    }, []);

    const changeTheme = (next: 'dark' | 'light') => {
        setTheme(next);
        document.documentElement.dataset.theme = next;
        try {
            localStorage.setItem(THEME_KEY, next);
        } catch {
            /* storage unavailable */
        }
    };

    const changeSettings = (next: Settings) => {
        setSettings(next);
        try {
            localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
        } catch {
            /* storage unavailable */
        }
    };

    // Server connectivity indicator.
    const checkHealth = useCallback(async () => {
        try {
            const result = await api.health();
            setBackend(result.ok ? 'online' : 'offline');
            if (result.ok) setFfmpeg(Boolean(result.data.ffmpeg));
        } catch {
            setBackend('offline');
        }
    }, []);

    useEffect(() => {
        checkHealth();
        const interval = setInterval(checkHealth, HEALTH_MS);
        return () => clearInterval(interval);
    }, [checkHealth]);

    // Stop all polling when the page unmounts.
    useEffect(() => {
        const map = pollers.current;
        return () => {
            map.forEach((interval) => clearInterval(interval));
            map.clear();
        };
    }, []);

    // ---- derived state
    const videoOptions = useMemo(() => info?.options.filter((o) => o.kind === 'video') ?? [], [info]);
    const videoOption = videoOptions.find((o) => o.id === selectedVideo);
    const audioOption = info?.options.find((o) => o.id === `audio-${audioFormat}`);
    const hasFfmpeg = info?.ffmpeg ?? ffmpeg ?? true;
    // HDR can only be kept as H.265, so H.264 is not offered for HDR qualities.
    const videoCodec: VideoCodec = videoOption?.hdr ? 'h265' : codecChoice;
    const showClip = mode === 'clip' || (mode === 'audio' && audioClip);

    const clip: ClipState = useMemo(() => {
        const start = clipStart.trim();
        const end = clipEnd.trim();
        const duration = info?.duration ?? null;
        let error = '';
        if (start && !TIME_RE.test(start)) error = 'Start time must look like 1:30, 00:01:30 or 90.';
        else if (end && !TIME_RE.test(end)) error = 'End time must look like 2:00, 00:02:00 or 120.';
        const s = error ? null : parseTime(start);
        const e = error ? null : parseTime(end);
        if (!error && s !== null && e !== null && e <= s) error = 'End time must be after the start time.';
        if (!error && duration && s !== null && s >= duration)
            error = `Start time is past the end of the video (${formatDuration(duration)}).`;
        if (!error && !duration && start && !end) error = 'Enter an end time for this video.';
        const empty = !start && !end;
        const endSec = e ?? duration;
        const length = !error && !empty && endSec !== null ? Math.max(0, Math.min(endSec, duration ?? endSec) - (s ?? 0)) : null;
        // An empty clip isn't an error, just not ready to download yet.
        return { start, end, error, length, ready: !error && !empty };
    }, [clipStart, clipEnd, info?.duration]);

    const sizeFactor =
        showClip && clip.ready && clip.length !== null && info?.duration ? Math.min(1, clip.length / info.duration) : 1;

    // ---- analysis
    const analyse = async (target = url) => {
        const value = target.trim();
        if (!value) {
            setUrlError('Paste a YouTube link first.');
            return;
        }
        if (!isValidUrl(value)) {
            setUrlError('That doesn’t look like a link. It should start with https://');
            return;
        }
        setUrlError('');
        setAnalyseError('');
        setSubmitError('');
        setInfo(null);
        setAnalysing(true);
        try {
            const result = await api.info(value);
            if (!result.ok) {
                setAnalyseError(errorMessage(result.data, 'Could not read this link.'));
                return;
            }
            setBackend('online');
            const data = { ...(result.data as unknown as VideoInfo), url: value };
            const videos = data.options.filter((o) => o.kind === 'video');
            const recommended = videos.find((o) => o.id === data.recommended) ?? videos.find((o) => o.available);
            setInfo(data);
            setSelectedVideo(recommended?.id ?? '');
            setMode(videos.length ? 'full' : 'audio');
            setContainer(data.ffmpeg ? settings.defaultContainer : 'original');
            setAudioFormat(settings.defaultAudioFormat);
            setCodecChoice('h264');
            setAudioClip(false);
            setClipStart('');
            setClipEnd('');
        } catch (error) {
            setBackend('offline');
            setAnalyseError(`The download server isn’t responding. Make sure the backend is running. (${(error as Error).message})`);
        } finally {
            setAnalysing(false);
        }
    };

    const pasteFromClipboard = async () => {
        try {
            const text = (await navigator.clipboard.readText()).trim();
            if (!text) {
                notify('info', 'Clipboard is empty');
                return;
            }
            setUrl(text);
            if (isValidUrl(text)) analyse(text);
            else setUrlError('The clipboard doesn’t contain a link.');
        } catch {
            notify('info', 'Clipboard access was blocked', 'Click the field and press Ctrl+V to paste instead.');
        }
    };

    const changeUrl = (value: string) => {
        setUrl(value);
        setUrlError('');
        // Editing the link invalidates the analysed results.
        if (info && value.trim() !== info.url) setInfo(null);
        if (analyseError) setAnalyseError('');
    };

    // ---- queue
    const updateItem = useCallback(
        (id: string, patch: Partial<DownloadItem>) => setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i))),
        [],
    );

    const stopPolling = (id: string) => {
        const interval = pollers.current.get(id);
        if (interval) clearInterval(interval);
        pollers.current.delete(id);
    };

    const startPolling = (id: string, taskId: string) => {
        stopPolling(id);
        const interval = setInterval(async () => {
            try {
                const result = await api.status(taskId);
                if (result.status === 404) {
                    // Backend restarted and lost its in-memory task list.
                    stopPolling(id);
                    updateItem(id, {
                        status: 'Failed',
                        error: 'The server no longer knows this download (was it restarted?). Remove it and add it again.',
                    });
                    return;
                }
                if (!result.ok) return;
                const d = result.data;
                const status = d.status as Status;
                updateItem(id, {
                    status,
                    progress: (d.progress as number | null) ?? null,
                    stage: (d.stage as string) || '',
                    speed: (d.speed as number | null) ?? null,
                    eta: (d.eta as number | null) ?? null,
                    totalBytes: (d.totalBytes as number | null) ?? null,
                    fileSize: (d.fileSize as number | null) ?? null,
                    error: (d.error as string) || '',
                    title: (d.title as string) || '',
                    filename: (d.filename as string) || null,
                    saved: Boolean(d.saved),
                    serverRemoved: (d.serverRemoved as string) || null,
                });
                if (status === 'Completed') {
                    stopPolling(id);
                    notify('success', 'Download complete', d.title as string);
                } else if (status === 'Failed') {
                    stopPolling(id);
                    notify('error', 'Download failed', (d.error as string) || (d.title as string));
                }
            } catch (error) {
                console.error('Status polling error:', error);
            }
        }, POLL_MS);
        pollers.current.set(id, interval);
    };

    const startDownload = async () => {
        if (!info) return;
        if (showClip && !clip.ready) {
            setSubmitError(clip.error || 'Enter a start time, an end time, or both.');
            return;
        }
        const isAudio = mode === 'audio';
        const option = isAudio ? audioOption : videoOption;
        if (!option) {
            setSubmitError('Choose a quality first.');
            return;
        }
        setSubmitting(true);
        setSubmitError('');
        try {
            const result = await api.download({
                url: info.url,
                quality: option.id,
                startTime: showClip ? clip.start : '',
                endTime: showClip ? clip.end : '',
                container: isAudio ? 'original' : container,
                videoCodec: !isAudio && container !== 'original' ? videoCodec : undefined,
            });
            if (!result.ok) {
                setSubmitError(errorMessage(result.data, 'Failed to start the download.'));
                return;
            }
            const taskId = result.data.taskId as string;
            const quality = isAudio
                ? 'Audio'
                : `${shortResolution(option.resolution)}${option.fps && option.fps > 30 ? ` ${option.fps}fps` : ''}${option.hdr ? ' HDR' : ''}`;
            const format = isAudio
                ? audioFormat.toUpperCase()
                : container === 'original'
                  ? `WebM · ${option.codec ?? ''}`
                  : `${container.toUpperCase()} · ${CODEC_NAME[videoCodec]}`;
            const item: DownloadItem = {
                id: taskId,
                taskId,
                url: info.url,
                title: (result.data.title as string) || info.title,
                thumbnail: info.thumbnail,
                kind: isAudio ? 'audio' : 'video',
                qualitySummary: quality,
                formatSummary: format,
                qualityLabel: (result.data.qualityLabel as string) || option.label,
                startTime: showClip ? clip.start : '',
                endTime: showClip ? clip.end : '',
                status: 'Pending',
                progress: 0,
                stage: '',
                speed: null,
                eta: null,
                totalBytes: null,
                fileSize: null,
                estimatedSize: option.estimatedSize ? option.estimatedSize * sizeFactor : null,
                error: '',
                filename: null,
                saved: false,
                serverRemoved: null,
            };
            // Functional update: never overwrite items added while this request was in flight.
            setItems((prev) => [...prev.filter((i) => i.id !== taskId), item]);
            startPolling(item.id, taskId);
            notify('info', 'Added to downloads', `${quality} · ${format}`);
        } catch (error) {
            setSubmitError(`Couldn’t reach the download server: ${(error as Error).message}`);
        } finally {
            setSubmitting(false);
        }
    };

    const retry = async (item: DownloadItem) => {
        try {
            const result = await api.retry(item.taskId);
            if (result.ok) {
                updateItem(item.id, { status: 'Pending', progress: 0, stage: '', error: '', speed: null, eta: null });
                startPolling(item.id, item.taskId);
            } else {
                updateItem(item.id, { error: errorMessage(result.data, 'Retry failed.') });
            }
        } catch (error) {
            updateItem(item.id, { error: `Failed to retry: ${(error as Error).message}` });
        }
    };

    // After Save is pressed, the server deletes its copy once the browser has
    // received the whole file. Watch for that so the item can show "Saved".
    const watchUntilSaved = (item: DownloadItem) => {
        stopPolling(item.id);
        const startedAt = Date.now();
        const interval = setInterval(async () => {
            try {
                const result = await api.status(item.taskId);
                if (result.status === 404) {
                    // The server was restarted and no longer has this file.
                    stopPolling(item.id);
                    updateItem(item.id, { serverRemoved: 'lost' });
                    return;
                }
                if (Date.now() - startedAt > 30 * 60 * 1000) {
                    stopPolling(item.id);
                    return;
                }
                if (!result.ok) return;
                const saved = Boolean(result.data.saved);
                const serverRemoved = (result.data.serverRemoved as string) || null;
                updateItem(item.id, { saved, serverRemoved });
                if (serverRemoved) stopPolling(item.id);
            } catch {
                /* server briefly unreachable; keep watching */
            }
        }, 1500);
        pollers.current.set(item.id, interval);
    };

    // Removing a finished or failed item also deletes its copy on the server.
    const discardOnServer = (item: DownloadItem) => {
        if ((item.status === 'Completed' || item.status === 'Failed') && !item.serverRemoved) {
            api.discard(item.taskId).catch(() => {
                /* the server deletes unsaved files on its own after a while */
            });
        }
    };

    const remove = (item: DownloadItem) => {
        stopPolling(item.id);
        discardOnServer(item);
        setItems((prev) => prev.filter((i) => i.id !== item.id));
    };

    // ---- keep the queue across page reloads until items are removed or cleared
    const queueLoaded = useRef(false);

    useEffect(() => {
        let saved: DownloadItem[] = [];
        try {
            saved = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
        } catch {
            /* ignore a corrupt saved queue */
        }
        if (Array.isArray(saved) && saved.length) {
            setItems(saved);
            for (const item of saved) {
                if (['Pending', 'Downloading', 'Processing'].includes(item.status)) {
                    // Still running (or was, when the page closed): keep tracking it.
                    startPolling(item.id, item.taskId);
                } else if (item.status === 'Completed' && !item.serverRemoved) {
                    // Check whether the file is still on the server, and track a pending removal.
                    watchUntilSaved(item);
                }
            }
        }
        // Runs once on page load; the helpers it calls only use refs and stable setters.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        // Skip the very first run: it has the empty initial list, not the saved queue.
        if (!queueLoaded.current) {
            queueLoaded.current = true;
            return;
        }
        try {
            localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
        } catch {
            /* storage full or unavailable; the queue just won't survive a reload */
        }
    }, [items]);

    const clearCompleted = () => {
        items.filter((i) => i.status === 'Completed').forEach((i) => {
            stopPolling(i.id);
            discardOnServer(i);
        });
        setItems((prev) => prev.filter((i) => i.status !== 'Completed'));
    };

    const compact = Boolean(info) || analysing || Boolean(analyseError);

    return (
        <div className="min-h-screen">
            <TopBar
                backend={backend}
                theme={theme}
                onToggleTheme={() => changeTheme(theme === 'dark' ? 'light' : 'dark')}
                onOpenSettings={() => setSettingsOpen(true)}
            />

            <main className="mx-auto grid max-w-[1240px] gap-6 px-4 pb-20 sm:px-6 lg:grid-cols-[minmax(0,1fr)_360px]">
                <div className="min-w-0 space-y-4">
                    <UrlInput
                        value={url}
                        onChange={changeUrl}
                        onSubmit={() => analyse()}
                        onPaste={pasteFromClipboard}
                        loading={analysing}
                        error={urlError}
                        compact={compact}
                    />

                    {analysing && <AnalysingState />}

                    {analyseError && !analysing && (
                        <Card className="animate-fade-up p-5">
                            <div className="flex gap-3">
                                <AlertCircle className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-medium">This video couldn’t be analysed</p>
                                    <p className="mt-1 text-xs leading-relaxed break-words text-fg-2">{analyseError}</p>
                                    <p className="mt-2 text-xs text-fg-3">
                                        Check that the link points to a single public video (not a playlist, private or age-restricted video)
                                        and that the download server is running.
                                    </p>
                                    <Button variant="secondary" size="sm" icon={RotateCw} onClick={() => analyse()} className="mt-3">
                                        Try again
                                    </Button>
                                </div>
                            </div>
                        </Card>
                    )}

                    {info && (
                        <>
                            <VideoInfoCard info={info} />
                            <Advisories suggestions={info.suggestions} />
                            {mode !== 'audio' && videoOptions.length > 0 && (
                                <QualityTable
                                    options={videoOptions}
                                    selected={selectedVideo}
                                    onSelect={setSelectedVideo}
                                    sizeFactor={sizeFactor}
                                />
                            )}
                            <DownloadConfig
                                mode={mode}
                                onModeChange={(m) => {
                                    setMode(m);
                                    setSubmitError('');
                                }}
                                container={container}
                                onContainerChange={setContainer}
                                videoCodec={videoCodec}
                                onVideoCodecChange={setCodecChoice}
                                audioFormat={audioFormat}
                                onAudioFormatChange={setAudioFormat}
                                audioClip={audioClip}
                                onAudioClipChange={setAudioClip}
                                clip={clip}
                                onClipChange={({ start, end }) => {
                                    if (start !== undefined) setClipStart(start);
                                    if (end !== undefined) setClipEnd(end);
                                    setSubmitError('');
                                }}
                                videoOption={videoOption}
                                audioOption={audioOption}
                                sizeFactor={sizeFactor}
                                duration={info.duration}
                                isLive={info.isLive}
                                ffmpeg={hasFfmpeg}
                                onDownload={startDownload}
                                submitting={submitting}
                                error={submitError}
                            />
                        </>
                    )}
                </div>

                <aside className="min-w-0 lg:sticky lg:top-20 lg:self-start lg:pt-6">
                    <DownloadQueue
                        items={items}
                        onRetry={retry}
                        onRemove={remove}
                        onSave={watchUntilSaved}
                        onClearCompleted={clearCompleted}
                    />
                </aside>
            </main>

            <SettingsDialog
                open={settingsOpen}
                onClose={() => setSettingsOpen(false)}
                settings={settings}
                onChange={changeSettings}
                theme={theme}
                onThemeChange={changeTheme}
                backend={backend}
                ffmpeg={ffmpeg}
            />
            <Toasts toasts={toasts} onDismiss={dismiss} />
        </div>
    );
}

function AnalysingState() {
    return (
        <Card className="animate-fade-up overflow-hidden p-4" aria-busy="true">
            <div className="flex items-center gap-2 text-[13px] text-fg-2" role="status">
                <Loader2 className="size-4 animate-spin text-accent" aria-hidden />
                Analysing video streams...
            </div>
            <div className="mt-4 flex gap-4">
                <div className="aspect-video w-48 shrink-0 animate-pulse rounded-lg bg-elevated max-sm:hidden" />
                <div className="flex-1 space-y-2.5 pt-1">
                    <div className="h-3.5 w-3/4 animate-pulse rounded bg-elevated" />
                    <div className="h-3 w-1/3 animate-pulse rounded bg-elevated" />
                    <div className="flex gap-1.5 pt-2">
                        <div className="h-5 w-20 animate-pulse rounded-md bg-elevated" />
                        <div className="h-5 w-14 animate-pulse rounded-md bg-elevated" />
                        <div className="h-5 w-12 animate-pulse rounded-md bg-elevated" />
                    </div>
                </div>
            </div>
        </Card>
    );
}
