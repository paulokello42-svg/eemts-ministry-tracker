/**
 * Workshop form rules, ported 1:1 from modals.js (openWorkshopModal, syncWorkshopConditionalFields,
 * syncWorkshopMaterialLabelsOnly, submitWorkshop). Validation messages are field-level here
 * (CLAUDE.md §8A.1) where the legacy form used toasts.
 */
import type { CategoryLabels } from '../../legacy';

export const WORKSHOP_STATUSES = ['Scheduled', 'Confirmed', 'Ongoing', 'Completed', 'Cancelled'] as const;

export interface FormProgram {
	id: number | string;
	name?: string;
	category?: string;
	code_prefix?: string;
	data_collection_config?: Record<string, unknown> | null;
	[key: string]: unknown;
}

export interface WorkshopValues {
	mode: 'add' | 'edit';
	code: string;
	programId: string;
	nation: string;
	zoneId: string;
	startDate: string;
	endDate: string;
	host: string;
	location: string;
	latitude: string;
	longitude: string;
	churches: string;
	participants: string;
	language: string;
	status: string;
	tbUsed: string;
	abUsed: string;
	abImpl: string;
	traineePaidBooks: string;
	cancelReason: string;
}

export type WorkshopField = keyof WorkshopValues;
export type WorkshopErrors = Partial<Record<WorkshopField, string>>;

const str = (v: unknown): string => (v == null ? '' : String(v));
const num = (v: unknown): string => String(Number(v || 0));

/** findProgram(): the program by id, else the first one. */
export function findProgram(programs: FormProgram[], id: unknown): FormProgram | null {
	return programs.find((p) => Number(p.id) === Number(id)) ?? programs[0] ?? null;
}

export function isHfkProgram(prog: FormProgram | null): boolean {
	if (!prog) return false;
	return str(prog.code_prefix).toUpperCase().trim() === 'HFK' || str(prog.name).toLowerCase().includes('hope for kids');
}

/** openWorkshopModal(): an existing row, or a blank form on the given program and nation. */
export function initialWorkshopValues(row: Record<string, unknown> | null, defaultProgId: unknown, defaultNation: string, programs: FormProgram[], nations: string[], defaultStartDate = ''): WorkshopValues {
	const prog = findProgram(programs, row ? row.programId : defaultProgId);
	const wantNation = row ? str(row.nation) : defaultNation;
	const nation = nations.includes(wantNation) ? wantNation : (nations[0] ?? '');
	const status = row ? (str(row.status) === 'Pending' ? 'Scheduled' : str(row.status) || 'Scheduled') : 'Scheduled';
	return {
		mode: row ? 'edit' : 'add',
		code: row ? str(row.code) : '',
		programId: prog ? str(prog.id) : '',
		nation,
		zoneId: row ? num(row.zoneId) : '0',
		startDate: row ? str(row.startDate) : str(defaultStartDate),
		endDate: row ? str(row.endDate) : '',
		host: row ? str(row.host) : '',
		location: row ? str(row.location) : '',
		latitude: row && row.latitude != null ? String(row.latitude) : '',
		longitude: row && row.longitude != null ? String(row.longitude) : '',
		churches: row ? num(row.churches) : '1',
		participants: row ? num(row.participants) : '0',
		language: (row ? str(row.language) : '') || 'English (US)',
		status,
		tbUsed: row ? num(row.tbUsed) : '0',
		abUsed: row ? num(row.abUsed) : '0',
		abImpl: row ? num(row.abImpl) : '0',
		traineePaidBooks: row ? num(row.traineePaidBooks) : '0',
		cancelReason: row ? str(row.cancelReason) : '',
	};
}

export interface MaterialLabels {
	participants: string;
	heading: string;
	sub: string;
	primary: string;
	secondary: string;
	/** Hidden for single-book programs. */
	showSecondary: boolean;
	/** Hope for Kids only. */
	showAbImpl: boolean;
	/** Every program except Hope for Kids. */
	showTraineePaid: boolean;
}

export function materialLabels(prog: FormProgram | null, labels: CategoryLabels): MaterialLabels {
	const cfg = (prog?.data_collection_config ?? {}) as Record<string, unknown>;
	const pName = str(cfg.primary_material_name) || "Teacher's Book (TB)";
	const sName = str(cfg.secondary_material_name) || 'Activity Book (AB)';
	const pRatio = Number(cfg.primary_per_trainee ?? 1);
	const sRatio = Number(cfg.secondary_per_trainee ?? 1);
	const hfk = isHfkProgram(prog);
	// The legacy `!sName` test never fires (sName has a default), so only these two make it single-book.
	const single = Boolean(cfg.single_book_only || sRatio <= 0);
	const name = prog ? str(prog.name) : 'Program';
	return {
		participants: hfk ? 'Teachers / Trainees Trained' : `${labels.participant_term} Trained`,
		heading: hfk ? 'Hope for Kids Materials Dispensed (TBs Used · ABs Used · AB Implementation)' : `${name} Materials Given vs. Trainee-Purchased Books`,
		sub: hfk
			? 'All three fields deduct from national Hope for Kids warehouse stock.'
			: 'Books supplied by the national ministry deduct from national warehouse stock; Books Paid by Trainee are recorded separately.',
		primary: hfk ? `TBs Used (${pRatio}x)` : `${pName} Given by National (${pRatio}x)`,
		secondary: hfk ? `ABs Used (${sRatio}x)` : `${sName || 'Secondary Book'} Given by National (${sRatio}x)`,
		showSecondary: !single,
		showAbImpl: hfk,
		showTraineePaid: !hfk,
	};
}

const REQUIRED: Array<[WorkshopField, string]> = [
	['programId', 'Choose a training program.'],
	['nation', 'Choose a nation.'],
	['startDate', 'Enter the start date.'],
	['endDate', 'Enter the end date.'],
	['host', 'Enter the host church or organization.'],
	['location', 'Enter the location or city.'],
	['churches', 'Enter the number of churches represented.'],
	['participants', 'Enter the number trained.'],
	['language', 'Choose the material language.'],
];

const NON_NEGATIVE: WorkshopField[] = ['churches', 'participants', 'tbUsed', 'abUsed', 'abImpl', 'traineePaidBooks'];

/**
 * A filled-in record date must be a real date with a year from 1960 to two years ahead (6.11.1), the
 * same rule as RestRoutes::invalid_date_param(). A typo such as 2908 used to stretch the dashboard charts.
 */
export function dateYearError(value: string, now: Date = new Date()): string | undefined {
	const raw = value.trim();
	if (!raw) return undefined;
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
	if (!m) return 'Enter a valid date.';
	const max = now.getFullYear() + 2;
	const year = Number(m[1]);
	if (year < 1960 || year > max) return `Check the year: use a year from 1960 to ${max}.`;
	return undefined;
}

/** The latest date the record forms accept (31 December, two years ahead); for the date inputs' max. */
export function maxRecordDate(now: Date = new Date()): string {
	return `${now.getFullYear() + 2}-12-31`;
}

export const MIN_RECORD_DATE = '1960-01-01';

export function validateWorkshop(v: WorkshopValues): WorkshopErrors {
	const errors: WorkshopErrors = {};
	for (const [field, msg] of REQUIRED) {
		if (!v[field].trim()) errors[field] = msg;
	}
	for (const field of NON_NEGATIVE) {
		const raw = v[field].trim();
		if (raw && !(Number(raw) >= 0 && Number.isFinite(Number(raw)))) errors[field] = 'Enter 0 or more.';
	}
	for (const field of ['startDate', 'endDate'] as const) {
		const bad = errors[field] ? undefined : dateYearError(v[field]);
		if (bad) errors[field] = bad;
	}
	if (!errors.startDate && !errors.endDate && v.endDate < v.startDate) errors.endDate = 'End date cannot be earlier than the start date.';
	if (v.status === 'Cancelled' && !v.cancelReason.trim()) errors.cancelReason = 'Please provide a cancellation reason.';
	const latRaw = v.latitude.trim();
	const lngRaw = v.longitude.trim();
	if (latRaw || lngRaw) {
		if (!latRaw || !lngRaw) {
			if (!latRaw) errors.latitude = 'Enter Latitude alongside Longitude.';
			if (!lngRaw) errors.longitude = 'Enter Longitude alongside Latitude.';
		} else {
			const latN = Number(latRaw);
			const lngN = Number(lngRaw);
			if (!Number.isFinite(latN) || latN < -90 || latN > 90) errors.latitude = 'Latitude must be between -90 and 90.';
			if (!Number.isFinite(lngN) || lngN < -180 || lngN > 180) errors.longitude = 'Longitude must be between -180 and 180.';
		}
	}
	return errors;
}

/** The confirmations the legacy form asked for before saving (in order), or none. */
export function saveConfirmations(v: WorkshopValues): Array<{ title: string; message: string; label: string }> {
	const churches = Number(v.churches || 0);
	const participants = Number(v.participants || 0);
	const out: Array<{ title: string; message: string; label: string }> = [];
	if (participants > 150) out.push({ title: 'Verify High Attendance', message: `You entered ${participants} trainees. Please confirm this figure is accurate.`, label: 'Yes, Confirm' });
	if (v.status === 'Completed' && (participants === 0 || churches === 0)) {
		out.push({ title: 'Verify Completed Counts', message: `You are marking this workshop Completed with ${churches} church(es) and ${participants} trainee(s). Continue saving?`, label: 'Yes, Save' });
	}
	return out;
}

/** POST /workshops body (same keys as the legacy form). */
export function workshopPayload(v: WorkshopValues, stories: Array<Record<string, unknown>>, customFields?: Record<string, unknown>): Record<string, unknown> {
	return {
		mode: v.mode,
		code: v.code,
		programId: Number(v.programId),
		nation: v.nation,
		zoneId: Number(v.zoneId || 0),
		startDate: v.startDate,
		endDate: v.endDate,
		host: v.host.trim(),
		location: v.location.trim(),
		latitude: v.latitude.trim() || null,
		longitude: v.longitude.trim() || null,
		churches: Number(v.churches || 0),
		participants: Number(v.participants || 0),
		language: v.language.trim(),
		status: v.status,
		tbUsed: Number(v.tbUsed || 0),
		abUsed: Number(v.abUsed || 0),
		abImpl: Number(v.abImpl || 0),
		traineePaidBooks: Number(v.traineePaidBooks || 0),
		reason: v.cancelReason.trim(),
		stories,
		...(customFields && Object.keys(customFields).length ? { custom_fields: customFields } : {}),
	};
}

/** Zones of one nation for the (hidden) scope select. */
export function nationZones(zones: Array<{ id: number | string; name: string; nation_name?: string }>, nation: string): Array<{ id: string; name: string }> {
	return zones.filter((z) => str(z.nation_name).toLowerCase() === nation.toLowerCase()).map((z) => ({ id: str(Number(z.id)), name: str(z.name) }));
}
