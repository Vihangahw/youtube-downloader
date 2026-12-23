import type { Container, VideoCodec } from './types';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:5000';

type Json = Record<string, unknown>;

export interface ApiResult {
    ok: boolean;
    status: number;
    data: Json;
}

async function request(path: string, init?: RequestInit): Promise<ApiResult> {
    const response = await fetch(`${API_URL}${path}`, init);
    let data: Json;
    try {
        data = await response.json();
    } catch {
        data = { error: `Server returned ${response.status}` };
    }
    return { ok: response.ok, status: response.status, data };
}

const post = (path: string, body?: unknown) =>
    request(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
    });

export const api = {
    health: () => request('/health'),
    info: (url: string) => post('/info', { url }),
    download: (payload: {
        url: string;
        quality: string;
        startTime: string;
        endTime: string;
        container: Container;
        videoCodec?: VideoCodec;
    }) => post('/download', payload),
    status: (taskId: string) => request(`/status/${taskId}`),
    retry: (taskId: string) => post(`/retry/${taskId}`),
    fileUrl: (taskId: string) => `${API_URL}/file/${taskId}`,
    /** Delete the server's copy of a finished or failed download. */
    discard: (taskId: string) => request(`/file/${taskId}`, { method: 'DELETE' }),
};

export function errorMessage(data: Json, fallback: string): string {
    return typeof data.error === 'string' && data.error ? data.error : fallback;
}
