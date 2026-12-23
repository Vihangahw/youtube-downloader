'use client';
import { ArrowRight, Download, Film, Info, Music, Scissors } from 'lucide-react';
import type { AudioFormat, Container, DownloadMode, QualityOption, VideoCodec } from '@/lib/types';
import { formatBytes, formatDuration, shortResolution } from '@/lib/format';
import { Button, Card, FieldLabel, Segmented, SectionTitle, cn, inputClass } from './ui';

const CODEC_NAME: Record<VideoCodec, string> = { h264: 'H.264', h265: 'H.265' };

export interface ClipState {
    start: string;
    end: string;
    error: string;
    /** Clip length in seconds, when it can be worked out. */
    length: number | null;
    /** Valid and not empty. */
    ready: boolean;
}

export function DownloadConfig({
    mode,
    onModeChange,
    container,
    onContainerChange,
    videoCodec,
    onVideoCodecChange,
    audioFormat,
    onAudioFormatChange,
    audioClip,
    onAudioClipChange,
    clip,
    onClipChange,
    videoOption,
    audioOption,
    sizeFactor,
    duration,
    isLive,
    ffmpeg,
    onDownload,
    submitting,
    error,
}: {
    mode: DownloadMode;
    onModeChange: (mode: DownloadMode) => void;
    container: Container;
    onContainerChange: (c: Container) => void;
    videoCodec: VideoCodec;
    onVideoCodecChange: (c: VideoCodec) => void;
    audioFormat: AudioFormat;
    onAudioFormatChange: (f: AudioFormat) => void;
    audioClip: boolean;
    onAudioClipChange: (v: boolean) => void;
    clip: ClipState;
    onClipChange: (patch: { start?: string; end?: string }) => void;
    videoOption?: QualityOption;
    audioOption?: QualityOption;
    sizeFactor: number;
    duration: number | null;
    isLive: boolean;
    ffmpeg: boolean;
    onDownload: () => void;
    submitting: boolean;
    error: string;
}) {
    const isAudio = mode === 'audio';
    const showClip = mode === 'clip' || (isAudio && audioClip);
    const option = isAudio ? audioOption : videoOption;
    const size = option?.estimatedSize ? option.estimatedSize * sizeFactor : null;
    const converts = container !== 'original';
    const hdr = Boolean(videoOption?.hdr);

    // What will happen to the video stream, in plain words.
    const sourceCodec = videoOption?.codec;
    const targetCodec = CODEC_NAME[videoCodec];
    const processing = isAudio
        ? audioFormat === 'mp3'
            ? 'Best audio stream, converted to MP3'
            : 'Best audio stream, saved as M4A (AAC)'
        : !converts
          ? `Original ${sourceCodec ?? ''} stream, no conversion`
          : sourceCodec === targetCodec
            ? 'Repackaged only, no quality loss'
            : `Re-encoded from ${sourceCodec ?? 'source'} to ${targetCodec}, can take a while`;

    return (
        <Card className="animate-fade-up">
            <div className="p-4">
                <SectionTitle>Download options</SectionTitle>
                <div className="grid gap-5 md:grid-cols-2 md:gap-6">
                    {/* Left: what to download */}
                    <div className="space-y-4">
                        <div>
                            <FieldLabel>Download type</FieldLabel>
                            <Segmented<DownloadMode>
                                label="Download type"
                                value={mode}
                                onChange={onModeChange}
                                options={[
                                    { value: 'full', label: 'Full video', icon: Film },
                                    {
                                        value: 'clip',
                                        label: 'Custom clip',
                                        icon: Scissors,
                                        disabled: !ffmpeg || isLive,
                                        title: !ffmpeg ? 'Clipping needs FFmpeg' : isLive ? 'Live streams cannot be clipped' : undefined,
                                    },
                                    { value: 'audio', label: 'Audio only', icon: Music, disabled: !audioOption },
                                ]}
                            />
                        </div>

                        {isAudio && (
                            <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-fg-2 select-none">
                                <input
                                    type="checkbox"
                                    checked={audioClip}
                                    onChange={(e) => onAudioClipChange(e.target.checked)}
                                    disabled={!ffmpeg || isLive}
                                    className="size-4 rounded accent-[var(--accent-strong)]"
                                />
                                Only download part of the audio
                            </label>
                        )}

                        <div
                            className={cn(
                                'grid transition-[grid-template-rows,opacity] duration-300 ease-out',
                                showClip ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
                            )}
                            aria-hidden={!showClip}
                        >
                            <div className="overflow-hidden">
                                <div className="grid grid-cols-2 gap-3 p-px">
                                    <div>
                                        <FieldLabel htmlFor="clip-start">Start time</FieldLabel>
                                        <input
                                            id="clip-start"
                                            className={cn(inputClass, 'font-mono tabular-nums')}
                                            placeholder="0:00"
                                            value={clip.start}
                                            onChange={(e) => onClipChange({ start: e.target.value })}
                                            aria-invalid={Boolean(clip.error) && Boolean(clip.start)}
                                            tabIndex={showClip ? 0 : -1}
                                            inputMode="numeric"
                                        />
                                    </div>
                                    <div>
                                        <FieldLabel htmlFor="clip-end">End time</FieldLabel>
                                        <input
                                            id="clip-end"
                                            className={cn(inputClass, 'font-mono tabular-nums')}
                                            placeholder={duration ? formatDuration(duration) : 'End'}
                                            value={clip.end}
                                            onChange={(e) => onClipChange({ end: e.target.value })}
                                            aria-invalid={Boolean(clip.error) && Boolean(clip.end)}
                                            tabIndex={showClip ? 0 : -1}
                                            inputMode="numeric"
                                        />
                                    </div>
                                </div>
                                <p className={cn('mt-2 text-xs', clip.error ? 'text-danger' : 'text-fg-3')} role={clip.error ? 'alert' : undefined}>
                                    {clip.error ||
                                        (clip.length !== null
                                            ? `Clip length ${formatDuration(clip.length)}`
                                            : 'Use 1:30, 01:02:30 or seconds. Leave a field empty for the start or end.')}
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Right: output format */}
                    <div className="space-y-4">
                        {isAudio ? (
                            <div>
                                <FieldLabel>Audio format</FieldLabel>
                                <Segmented<AudioFormat>
                                    label="Audio format"
                                    value={audioFormat}
                                    onChange={onAudioFormatChange}
                                    options={[
                                        { value: 'm4a', label: 'M4A', disabled: !ffmpeg },
                                        { value: 'mp3', label: 'MP3', disabled: !ffmpeg },
                                    ]}
                                />
                            </div>
                        ) : (
                            <>
                                <div>
                                    <FieldLabel>Video format</FieldLabel>
                                    <Segmented<Container>
                                        label="Video format"
                                        value={container}
                                        onChange={onContainerChange}
                                        options={[
                                            { value: 'mp4', label: 'MP4', disabled: !ffmpeg, title: 'Plays on almost every device and editor' },
                                            { value: 'mov', label: 'MOV', disabled: !ffmpeg, title: 'For QuickTime, Final Cut and Apple devices' },
                                            { value: 'original', label: 'WebM', title: 'YouTube’s original file, no conversion' },
                                        ]}
                                    />
                                </div>
                                {converts && (
                                    <div className="animate-fade-up">
                                        <FieldLabel>Video codec</FieldLabel>
                                        <Segmented<VideoCodec>
                                            label="Video codec"
                                            value={videoCodec}
                                            onChange={onVideoCodecChange}
                                            options={[
                                                {
                                                    value: 'h264',
                                                    label: 'H.264',
                                                    disabled: hdr,
                                                    title: hdr ? 'H.264 cannot keep HDR. Pick an SDR quality to use it.' : 'Most compatible',
                                                },
                                                { value: 'h265', label: 'H.265', title: 'Smaller files, keeps HDR' },
                                            ]}
                                        />
                                        <p className="mt-1.5 text-xs text-fg-3">
                                            {hdr
                                                ? 'HDR video is kept as 10-bit H.265.'
                                                : videoCodec === 'h264'
                                                  ? 'Plays on practically every device.'
                                                  : 'About 40% smaller, but needs a newer device.'}
                                        </p>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                </div>
            </div>

            {/* Summary + action */}
            <div className="flex flex-col gap-3 border-t border-border bg-bg/40 px-4 py-3.5 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] font-medium">
                        {isAudio ? (
                            <span>Audio · {audioFormat.toUpperCase()}</span>
                        ) : (
                            <>
                                <span className="font-mono">{shortResolution(videoOption?.resolution) || '—'}</span>
                                {videoOption?.fps && videoOption.fps > 30 ? <span className="text-fg-2">{videoOption.fps}fps</span> : null}
                                {videoOption?.hdr && <span className="text-warning">HDR</span>}
                                <span className="text-fg-3">·</span>
                                {converts ? (
                                    <span className="inline-flex items-center gap-1">
                                        {sourceCodec !== targetCodec && (
                                            <>
                                                <span className="text-fg-2">{sourceCodec}</span>
                                                <ArrowRight className="size-3 text-fg-3" aria-label="to" />
                                            </>
                                        )}
                                        {targetCodec} {container.toUpperCase()}
                                    </span>
                                ) : (
                                    <span>{sourceCodec} WebM</span>
                                )}
                            </>
                        )}
                        {showClip && clip.ready && (
                            <>
                                <span className="text-fg-3">·</span>
                                <span className="font-mono text-fg-2">
                                    {clip.start || '0:00'}–{clip.end || 'end'}
                                </span>
                            </>
                        )}
                        <span className="text-fg-3">·</span>
                        <span className="font-mono text-fg-2">{formatBytes(size, true)}</span>
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-fg-3">
                        <Info className="size-3" aria-hidden />
                        {processing}
                    </p>
                </div>
                <Button
                    variant="primary"
                    size="lg"
                    icon={Download}
                    onClick={onDownload}
                    loading={submitting}
                    disabled={!option || !option.available || (showClip && !clip.ready)}
                    className="sm:min-w-44"
                >
                    {isAudio ? 'Download Audio' : 'Download Video'}
                </Button>
            </div>
            {error && (
                <p role="alert" className="border-t border-danger/25 bg-danger/[0.07] px-4 py-2.5 text-xs text-danger">
                    {error}
                </p>
            )}
        </Card>
    );
}
