/**
 * Typed client for scaleMode v2 read endpoints (/v2/rollups/summary, /v2/workshops,
 * /v2/implementations, /v2/stories). Lives in runtime/ so Vite places it in shared-core.
 */
import type { GovernanceStory } from '../governance';
import { apiFetch } from '../legacy';
import type { Implementation } from '../screens/implementations/model';
import type { Workshop } from '../screens/workshops/model';

export interface RollupSummaryFilters {
	nation?: string;
	year?: string;
	fromMonth?: string;
	toMonth?: string;
	programId?: number;
}

export interface RollupKpis {
	ws_total: number;
	ws_completed: number;
	ws_cancelled: number;
	ws_churches: number;
	ws_participants: number;
	ws_tb_used: number;
	ws_ab_used: number;
	impl_total: number;
	impl_ongoing: number;
	impl_graduated: number;
	impl_halted: number;
	impl_enrolled: number;
	impl_graduated_pax: number;
	impl_materials_issued?: number;
	impl_materials_used?: number;
	stories_total: number;
	standalone_stories: number;
}

export interface RollupMonthlyPoint {
	yearMonth: string;
	wsCompleted: number;
	wsParticipants: number;
	wsChurches: number;
	implGraduated: number;
	implGraduatedPax: number;
}

export interface RollupNationRow {
	nationId: number;
	nationName?: string;
	wsCompleted: number;
	wsChurches: number;
	wsParticipants: number;
	implGraduated: number;
	implGraduatedPax?: number;
	storiesTotal: number;
}

export interface RollupProgramRow {
	programId: number;
	programName?: string;
	wsTotal: number;
	wsParticipants: number;
	implTotal: number;
	implGraduatedPax: number;
}

export interface RollupSummaryResponse {
	success?: boolean;
	dataVersion?: string;
	kpis: RollupKpis;
	monthlyTrend: RollupMonthlyPoint[];
	byNation: RollupNationRow[];
	byProgram: RollupProgramRow[];
	source?: string;
}

export interface ScalePageParams {
	limit?: number;
	cursor?: string | null;
	nation?: string;
	year?: string;
	status?: string;
	q?: string;
	programId?: number | string | null;
	recordType?: string;
}

export interface ScalePageResponse<T> {
	items: T[];
	nextCursor: string | null;
	hasMore: boolean;
	limit: number;
}

const rollupEtagCache = new Map<string, { etag: string; data: RollupSummaryResponse }>();

export function clearScaleCacheForTests(): void {
	rollupEtagCache.clear();
}

function isAllNation(val: string | undefined): boolean {
	const v = String(val ?? '').trim();
	return !v || v === 'ALL_REGION' || v === 'ALL';
}

function isAllYear(val: string | undefined): boolean {
	const v = String(val ?? '').trim();
	return !v || v === 'ALL';
}

function buildRollupQuery(filters: RollupSummaryFilters): { qs: string; cacheKey: string } {
	const params = new URLSearchParams();
	const nation = isAllNation(filters.nation) ? '' : String(filters.nation).trim();
	const year = isAllYear(filters.year) ? '' : String(filters.year).trim();
	const fromMonth = String(filters.fromMonth ?? '').trim();
	const toMonth = String(filters.toMonth ?? '').trim();
	const programId = Number(filters.programId) > 0 ? Math.floor(Number(filters.programId)) : 0;

	if (nation) params.set('nation', nation);
	if (year) params.set('year', year);
	if (fromMonth) params.set('fromMonth', fromMonth);
	if (toMonth) params.set('toMonth', toMonth);
	if (programId > 0) params.set('programId', String(programId));

	const qs = params.toString();
	const cacheKey = JSON.stringify({ nation, year, fromMonth, toMonth, programId });
	return { qs, cacheKey };
}

export async function fetchRollupSummary(
	filters: RollupSummaryFilters = {},
	options: { signal?: AbortSignal } = {},
): Promise<RollupSummaryResponse> {
	const { qs, cacheKey } = buildRollupQuery(filters);
	const path = `/v2/rollups/summary${qs ? `?${qs}` : ''}`;
	const cached = rollupEtagCache.get(cacheKey);
	const restUrl = window.EEMTS_CONFIG?.restUrl?.replace(/\/+$/, '');

	if (restUrl && typeof fetch === 'function') {
		const url = `${restUrl}${path}`;
		const headers: Record<string, string> = {
			...(window.EEMTS_CONFIG?.nonce ? { 'X-WP-Nonce': window.EEMTS_CONFIG.nonce } : {}),
			...(window.EEMTS_Auth?.headers('GET') ?? {}),
		};
		if (cached?.etag) {
			headers['If-None-Match'] = cached.etag;
		}
		const resp = await fetch(url, {
			method: 'GET',
			credentials: 'same-origin',
			headers,
			...(options.signal ? { signal: options.signal } : {}),
		});

		if (resp.status === 304 && cached) {
			const nextEtag = resp.headers?.get?.('ETag') || resp.headers?.get?.('etag');
			if (nextEtag) {
				rollupEtagCache.set(cacheKey, { etag: nextEtag, data: cached.data });
			}
			return cached.data;
		}

		if (!resp.ok) {
			let msg = `Request failed (${resp.status})`;
			try {
				const errJson = (await resp.json()) as { error?: unknown; message?: unknown };
				if (errJson?.error || errJson?.message) {
					msg = String(errJson.error || errJson.message);
				}
			} catch {
				// Ignore non-JSON error body.
			}
			throw new Error(msg);
		}

		const data = (await resp.json()) as RollupSummaryResponse;
		const etag = resp.headers?.get?.('ETag') || resp.headers?.get?.('etag') || '';
		if (etag) {
			rollupEtagCache.set(cacheKey, { etag, data });
		}
		return data;
	}

	const data = await apiFetch<RollupSummaryResponse>(path, {
		...(cached?.etag ? { headers: { 'If-None-Match': cached.etag } } : {}),
		...(options.signal ? { signal: options.signal } : {}),
	});
	return data;
}

function buildPageQuery(params: ScalePageParams): string {
	const q = new URLSearchParams();
	const limit = Number(params.limit);
	if (Number.isFinite(limit) && limit > 0) {
		q.set('limit', String(Math.floor(limit)));
	}
	if (params.cursor) {
		q.set('cursor', String(params.cursor));
	}
	if (!isAllNation(params.nation)) {
		q.set('nation', String(params.nation).trim());
	}
	if (!isAllYear(params.year)) {
		q.set('year', String(params.year).trim());
	}
	const status = String(params.status ?? '').trim();
	if (status && status.toUpperCase() !== 'ALL') {
		q.set('status', status);
	}
	const search = String(params.q ?? '').trim();
	if (search) {
		q.set('q', search);
	}
	const pid = Number(params.programId);
	if (Number.isFinite(pid) && pid > 0) {
		q.set('programId', String(Math.floor(pid)));
	}
	const recordType = String(params.recordType ?? '').trim();
	if (recordType && recordType.toLowerCase() !== 'all') {
		q.set('recordType', recordType);
	}
	return q.toString();
}

function normalizeWorkshopRow(raw: Record<string, unknown>): Workshop {
	return {
		...raw,
		code: String(raw.code ?? ''),
		programId: (raw.programId ?? raw.program_id ?? 0) as number | string,
		programName: String(raw.programName ?? raw.program_name ?? ''),
		nation: String(raw.nation ?? raw.nation_name ?? ''),
		startDate: String(raw.startDate ?? raw.start_date ?? ''),
		endDate: String(raw.endDate ?? raw.end_date ?? ''),
		host: String(raw.host ?? ''),
		location: String(raw.location ?? ''),
		language: String(raw.language ?? ''),
		churches: (raw.churches ?? 0) as number | string,
		participants: (raw.participants ?? raw.participants_count ?? 0) as number | string,
		tbUsed: (raw.tbUsed ?? raw.tb_used ?? 0) as number | string,
		abUsed: (raw.abUsed ?? raw.ab_used ?? 0) as number | string,
		abImpl: (raw.abImpl ?? raw.ab_impl ?? 0) as number | string,
		traineePaidBooks: (raw.traineePaidBooks ?? raw.trainee_paid_books ?? 0) as number | string,
		status: String(raw.status ?? ''),
		approvalStatus: String(raw.approvalStatus ?? raw.approval_status ?? ''),
		storyCount: (raw.storyCount ?? raw.story_count ?? 0) as number | string,
		commsArchived: Boolean(raw.commsArchived ?? raw.comms_archived),
		deletionRequested: Boolean(raw.deletionRequested ?? raw.deletion_requested),
		deletionRequestedBy: raw.deletionRequestedBy !== undefined ? String(raw.deletionRequestedBy) : raw.deletion_requested_by !== undefined ? String(raw.deletion_requested_by) : undefined,
		customFields: (raw.customFields && typeof raw.customFields === 'object' ? raw.customFields : {}) as Record<string, unknown>,
	};
}

function normalizeImplementationRow(raw: Record<string, unknown>): Implementation {
	return {
		...raw,
		code: String(raw.code ?? ''),
		programId: (raw.programId ?? raw.program_id ?? 0) as number | string,
		programName: String(raw.programName ?? raw.program_name ?? ''),
		nation: String(raw.nation ?? raw.nation_name ?? ''),
		semester: (raw.semester ?? '') as string | number,
		startDate: String(raw.startDate ?? raw.start_date ?? ''),
		distDate: String(raw.distDate ?? raw.dist_date ?? ''),
		church: String(raw.church ?? ''),
		location: String(raw.location ?? ''),
		coordName: String(raw.coordName ?? raw.coord_name ?? ''),
		coordPhone: String(raw.coordPhone ?? raw.coord_phone ?? ''),
		coordEmail: String(raw.coordEmail ?? raw.coord_email ?? ''),
		language: String(raw.language ?? ''),
		targetChildren: (raw.targetChildren ?? raw.target_children ?? 0) as number | string,
		actualEnrolled: (raw.actualEnrolled ?? raw.actual_enrolled ?? 0) as number | string,
		gradChildren: (raw.gradChildren ?? raw.grad_children ?? 0) as number | string,
		abIssued: (raw.abIssued ?? raw.ab_issued ?? raw.materials_issued ?? 0) as number | string,
		abUsed: (raw.abUsed ?? raw.ab_used ?? raw.materials_used ?? 0) as number | string,
		materialsIssuedByNational: String(raw.materialsIssuedByNational ?? raw.materials_issued_by_national ?? ''),
		status: String(raw.status ?? ''),
		approvalStatus: String(raw.approvalStatus ?? raw.approval_status ?? ''),
		storyCount: (raw.storyCount ?? raw.story_count ?? 0) as number | string,
		commsArchived: Boolean(raw.commsArchived ?? raw.comms_archived),
		deletionRequested: Boolean(raw.deletionRequested ?? raw.deletion_requested),
		deletionRequestedBy: raw.deletionRequestedBy !== undefined ? String(raw.deletionRequestedBy) : raw.deletion_requested_by !== undefined ? String(raw.deletion_requested_by) : undefined,
		customFields: (raw.customFields && typeof raw.customFields === 'object' ? raw.customFields : {}) as Record<string, unknown>,
	};
}

function normalizeStoryRow(raw: Record<string, unknown>): GovernanceStory {
	return {
		...raw,
		id: (raw.id ?? 0) as number | string,
		recordType: String(raw.recordType ?? raw.record_type ?? 'workshop'),
		recordCode: String(raw.recordCode ?? raw.record_code ?? ''),
		storyCategory: String(raw.storyCategory ?? raw.story_category ?? ''),
		storyStatus: String(raw.storyStatus ?? raw.status ?? ''),
		storyTitle: String(raw.storyTitle ?? raw.story_title ?? ''),
		storyDate: String(raw.storyDate ?? raw.story_date ?? ''),
		createdAt: String(raw.createdAt ?? raw.created_at ?? ''),
		submittedBy: String(raw.submittedBy ?? raw.submitted_by ?? ''),
		nationName: String(raw.nationName ?? raw.nation_name ?? ''),
		iso2: raw.iso2 !== undefined ? String(raw.iso2) : undefined,
		flagEmoji: raw.flagEmoji !== undefined ? String(raw.flagEmoji) : raw.flag_emoji !== undefined ? String(raw.flag_emoji) : undefined,
		programId: (raw.programId ?? raw.program_id ?? 0) as number | string,
		programName: String(raw.programName ?? raw.program_name ?? ''),
		hostChurch: String(raw.hostChurch ?? raw.host_church ?? raw.location_label ?? ''),
		directQuote: String(raw.directQuote ?? raw.direct_quote ?? ''),
		captionText: String(raw.captionText ?? raw.caption_text ?? ''),
		coverUrl: String(raw.coverUrl ?? raw.cover_url ?? ''),
		coverMime: String(raw.coverMime ?? raw.cover_mime ?? ''),
		posterUrl: String(raw.posterUrl ?? raw.poster_url ?? ''),
		canComment: Boolean(raw.canComment ?? raw.can_comment),
		openComments: Number(raw.openComments ?? raw.open_comments ?? 0),
		consentStatus: String(raw.consentStatus ?? raw.consent_status ?? ''),
		isFeatured: Boolean(raw.isFeatured ?? raw.is_featured),
	};
}

async function fetchPagedEndpoint<T>(
	endpoint: string,
	params: ScalePageParams,
	normalize: (raw: Record<string, unknown>) => T,
	options: { signal?: AbortSignal } = {},
): Promise<ScalePageResponse<T>> {
	const qs = buildPageQuery(params);
	const path = `${endpoint}${qs ? `?${qs}` : ''}`;
	const res = await apiFetch<Record<string, unknown>>(
		path,
		options.signal ? { signal: options.signal } : undefined,
	);
	const rawItems = Array.isArray(res?.items) ? (res.items as Array<Record<string, unknown>>) : [];
	return {
		items: rawItems.map(normalize),
		nextCursor: res?.nextCursor ? String(res.nextCursor) : null,
		hasMore: Boolean(res?.hasMore),
		limit: Number(res?.limit) || Number(params.limit) || 50,
	};
}

export function fetchPagedWorkshops(
	params: ScalePageParams = {},
	options: { signal?: AbortSignal } = {},
): Promise<ScalePageResponse<Workshop>> {
	return fetchPagedEndpoint('/v2/workshops', params, normalizeWorkshopRow, options);
}

export function fetchPagedImplementations(
	params: ScalePageParams = {},
	options: { signal?: AbortSignal } = {},
): Promise<ScalePageResponse<Implementation>> {
	return fetchPagedEndpoint('/v2/implementations', params, normalizeImplementationRow, options);
}

export function fetchPagedStories(
	params: ScalePageParams = {},
	options: { signal?: AbortSignal } = {},
): Promise<ScalePageResponse<GovernanceStory>> {
	return fetchPagedEndpoint('/v2/stories', params, normalizeStoryRow, options);
}
