export type Status = 'Pending' | 'Downloading' | 'Processing' | 'Completed' | 'Failed';

/** Output container. "original" keeps YouTube's own file (usually WebM). */
export type Container = 'mp4' | 'mov' | 'original';
export type VideoCodec = 'h264' | 'h265';
export type AudioFormat = 'm4a' | 'mp3';
export type DownloadMode = 'full' | 'clip' | 'audio';

/** One quality choice as returned by the backend's /info endpoint. */
export interface QualityOption {
    id: string;
    label: string;
    kind: 'video' | 'audio';
    height?: number | null;
    resolution?: string;
    fps?: number | null;
    hdr?: boolean;
    codec?: string;
    abr?: number | null;
    audioCodec?: string;
    estimatedSize: number | null;
    available: boolean;
    recommended?: boolean;
}

export interface VideoInfo {
    url: string;
    title: string;
    uploader: string | null;
    duration: number | null;
    thumbnail: string | null;
    isLive: boolean;
    ffmpeg: boolean;
    options: QualityOption[];
    recommended: string;
    suggestions: string[];
}

export interface DownloadItem {
    id: string;
    taskId: string;
    url: string;
    title: string;
    thumbnail: string | null;
    kind: 'video' | 'audio';
    /** e.g. "2160p 60fps" or "Audio" */
    qualitySummary: string;
    /** e.g. "MP4 · H.264" or "MP3" */
    formatSummary: string;
    qualityLabel: string;
    startTime: string;
    endTime: string;
    status: Status;
    progress: number | null;
    stage: string;
    speed: number | null;
    eta: number | null;
    totalBytes: number | null;
    fileSize: number | null;
    estimatedSize: number | null;
    error: string;
    filename: string | null;
    /** The browser received the whole file and the server deleted its copy. */
    saved: boolean;
    /** Why the server copy is gone: "saved", "expired" or "discarded". */
    serverRemoved: string | null;
}

export interface Settings {
    defaultContainer: Container;
    defaultAudioFormat: AudioFormat;
}

export type ToastTone = 'success' | 'error' | 'info';

export interface Toast {
    id: number;
    tone: ToastTone;
    title: string;
    description?: string;
}
