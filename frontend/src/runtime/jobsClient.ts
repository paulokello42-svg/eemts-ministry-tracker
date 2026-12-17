/**
 * Typed client for async background jobs (formula-safe CSV exports & multi-year rollup rebuilds).
 * All JSON endpoints route through apiFetch/apiPost (legacy auth headers, CSRF, 401 refresh retry);
 * authenticated file downloads stream as Blobs using window.EEMTS_CONFIG.restUrl + EEMTS_Auth.headers().
 */
import { apiFetch, apiPost } from '../legacy';

export type BackgroundJobType = 'export_csv' | 'rebuild_rollups';
export type BackgroundJobStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
export type BackgroundExportEntity = 'workshops' | 'implementations' | 'stories' | 'churches';

export interface BackgroundJob {
	id: string;
	jobType: BackgroundJobType;
	status: BackgroundJobStatus;
	createdByEmail: string;
	nationScope: string;
	processedRows: number;
	totalRows: number;
	progressPct: number;
	hasDownload: boolean;
	errorMessage: string;
	createdAt: string;
	updatedAt: string;
	expiresAt: string;
	entity?: string;
	downloadFilename?: string;
}

export interface EnqueueExportParams {
	entity: BackgroundExportEntity;
	nation?: string;
	year?: string | number;
	status?: string;
	q?: string;
}

export interface PollJobOptions {
	intervalMs?: number;
	maxAttempts?: number;
	signal?: AbortSignal;
	onUpdate?: (job: BackgroundJob) => void;
}

const VALID_JOB_TYPES = new Set<string>(['export_csv', 'rebuild_rollups']);
const VALID_STATUSES = new Set<string>(['queued', 'running', 'done', 'failed', 'cancelled']);

export function isActiveJobStatus(status: BackgroundJobStatus): boolean {
	return status === 'queued' || status === 'running';
}

export function isTerminalJobStatus(status: BackgroundJobStatus): boolean {
	return status === 'done' || status === 'failed' || status === 'cancelled';
}

function toFiniteNumber(val: unknown, fallback = 0): number {
	const n = Number(val);
	return Number.isFinite(n) ? n : fallback;
}

function normalizeJob(raw: unknown): BackgroundJob {
	const envelope = raw && typeof raw === 'object' && 'job' in raw && raw.job && typeof raw.job === 'object' ? raw.job : raw;
	if (!envelope || typeof envelope !== 'object') {
		throw new Error('Invalid background job response from server.');
	}
	const rec = envelope as Record<string, unknown>;
	const id = String(rec.id ?? '').trim();
	if (!id) {
		throw new Error('Background job response is missing a job ID.');
	}

	const rawType = String(rec.jobType ?? 'export_csv');
	const jobType: BackgroundJobType = VALID_JOB_TYPES.has(rawType) ? (rawType as BackgroundJobType) : 'export_csv';

	const rawStatus = String(rec.status ?? 'queued');
	const status: BackgroundJobStatus = VALID_STATUSES.has(rawStatus) ? (rawStatus as BackgroundJobStatus) : 'queued';

	const processedRows = Math.max(0, toFiniteNumber(rec.processedRows, 0));
	const totalRows = Math.max(0, toFiniteNumber(rec.totalRows, 0));
	const computedPct = totalRows > 0 ? Math.min(100, Math.round((processedRows / totalRows) * 100)) : status === 'done' ? 100 : 0;
	const rawPct = rec.progressPct !== undefined && rec.progressPct !== null ? toFiniteNumber(rec.progressPct, computedPct) : computedPct;
	const progressPct = Math.max(0, Math.min(100, Math.round(rawPct)));

	return {
		id,
		jobType,
		status,
		createdByEmail: String(rec.createdByEmail ?? ''),
		nationScope: String(rec.nationScope ?? ''),
		processedRows,
		totalRows,
		progressPct,
		hasDownload: Boolean(rec.hasDownload ?? rec.hasArtifact),
		errorMessage: String(rec.errorMessage ?? ''),
		createdAt: String(rec.createdAt ?? ''),
		updatedAt: String(rec.updatedAt ?? ''),
		expiresAt: String(rec.expiresAt ?? ''),
		...(rec.entity ? { entity: String(rec.entity) } : {}),
		...(rec.downloadFilename ? { downloadFilename: String(rec.downloadFilename) } : {}),
	};
}

export async function enqueueExportJob(params: EnqueueExportParams): Promise<BackgroundJob> {
	const body: Record<string, unknown> = { entity: params.entity };
	if (params.nation) body.nation = params.nation;
	if (params.year !== undefined && params.year !== '') body.year = params.year;
	if (params.status) body.status = params.status;
	if (params.q) body.q = params.q;
	const res = await apiPost<unknown>('/v2/jobs/export', body);
	return normalizeJob(res);
}

export async function enqueueRebuildRollupsJob(): Promise<BackgroundJob> {
	const res = await apiPost<unknown>('/admin/jobs/rebuild-rollups', {});
	return normalizeJob(res);
}

export async function listBackgroundJobs(): Promise<BackgroundJob[]> {
	const res = await apiFetch<unknown>('/v2/jobs');
	const rawList = Array.isArray(res) ? res : res && typeof res === 'object' && Array.isArray((res as { jobs?: unknown[] }).jobs) ? (res as { jobs: unknown[] }).jobs : [];
	return rawList.map(normalizeJob);
}

export async function getBackgroundJob(uuid: string): Promise<BackgroundJob> {
	const res = await apiFetch<unknown>(`/v2/jobs/${encodeURIComponent(uuid)}`);
	return normalizeJob(res);
}

export async function cancelBackgroundJob(uuid: string): Promise<BackgroundJob> {
	const res = await apiPost<unknown>(`/v2/jobs/${encodeURIComponent(uuid)}/cancel`, {});
	return normalizeJob(res);
}

function parseFilename(disposition: string | null, fallback: string): string {
	if (!disposition) return fallback;
	const utf8Match = disposition.match(/filename\*=UTF-8''([^;\s]+)/i);
	if (utf8Match?.[1]) {
		try {
			const decoded = decodeURIComponent(utf8Match[1]).replace(/[\r\n"\\/]/g, '');
			if (decoded) return decoded;
		} catch {
			// Fall through to plain filename match.
		}
	}
	const plainMatch = disposition.match(/filename="?([^";\r\n]+)"?/i);
	if (plainMatch?.[1]) {
		const cleaned = plainMatch[1].trim().replace(/[\r\n"\\/]/g, '');
		if (cleaned) return cleaned;
	}
	return fallback;
}

export async function downloadBackgroundJob(uuid: string, fallbackFilename?: string): Promise<void> {
	const restUrl = (window.EEMTS_CONFIG?.restUrl || '/wp-json/eemts/v1').replace(/\/+$/, '');
	const url = `${restUrl}/v2/jobs/${encodeURIComponent(uuid)}/download`;
	const headers: Record<string, string> = {
		...(window.EEMTS_CONFIG?.nonce ? { 'X-WP-Nonce': window.EEMTS_CONFIG.nonce } : {}),
		...(window.EEMTS_Auth?.headers('GET') ?? {}),
	};

	const resp = await fetch(url, {
		method: 'GET',
		credentials: 'same-origin',
		headers,
	});

	if (!resp.ok) {
		let errText = '';
		try {
			const text = await resp.text();
			if (text) {
				const parsed = JSON.parse(text) as { error?: unknown; message?: unknown };
				errText = String(parsed.error || parsed.message || '');
			}
		} catch {
			// Ignore JSON parse errors on error responses.
		}
		throw new Error(errText || `Could not download export (HTTP ${resp.status}).`);
	}

	const defaultName = fallbackFilename || `eemts-export-${uuid.slice(0, 8)}.csv`;
	const filename = parseFilename(resp.headers.get('Content-Disposition'), defaultName);

	if (typeof URL.createObjectURL !== 'function') {
		const a = document.createElement('a');
		a.href = url;
		a.download = filename;
		a.target = '_blank';
		a.rel = 'noopener noreferrer';
		document.body.appendChild(a);
		a.click();
		a.remove();
		return;
	}

	const blob = await resp.blob();
	const blobUrl = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = blobUrl;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	a.remove();
	window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

function createAbortError(): Error {
	const err = new Error('Polling aborted');
	err.name = 'AbortError';
	return err;
}

function waitMs(ms: number, signal?: AbortSignal): Promise<void> {
	if (signal?.aborted) {
		return Promise.reject(createAbortError());
	}
	return new Promise((resolve, reject) => {
		const onAbort = () => {
			window.clearTimeout(timer);
			reject(createAbortError());
		};
		const timer = window.setTimeout(() => {
			signal?.removeEventListener('abort', onAbort);
			resolve();
		}, ms);
		signal?.addEventListener('abort', onAbort, { once: true });
	});
}

export async function pollJobUntilDone(uuid: string, opts: PollJobOptions = {}): Promise<BackgroundJob> {
	const intervalMs = opts.intervalMs ?? 2000;
	const maxAttempts = opts.maxAttempts ?? 150;
	const { signal, onUpdate } = opts;

	for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
		if (signal?.aborted) {
			throw createAbortError();
		}
		const job = await getBackgroundJob(uuid);
		if (signal?.aborted) {
			throw createAbortError();
		}
		onUpdate?.(job);
		if (isTerminalJobStatus(job.status)) {
			return job;
		}
		await waitMs(intervalMs, signal);
	}

	throw new Error('Background job is still running. Check the Admin Background Jobs panel for status.');
}
