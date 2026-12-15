/**
 * Admin console rules (users, roles, audit and system logs), from loadAdminConsole() /
 * loadSystemLogs() and the #eemts-portal-user-form handler in assets/js/state.js, plus the inline
 * validation CLAUDE.md §8 requires (the server rule is UserManager: name, valid email, ≥1 role).
 */

export interface AdminUser {
	id: number | string;
	full_name: string;
	email: string;
	role: string;
	jurisdiction_scope: string;
	/** Last successful sign-in (MySQL datetime, site time), or null if never (6.11.1). */
	last_login_at?: string | null;
	totp_enabled?: number | string | boolean | null;
}

export interface AdminRole {
	name: string;
}

export interface AuditLog {
	id?: number | string;
	logged_at: string;
	user_name: string;
	action_type: string;
	details: string;
}

export const LOG_LEVELS = ['ERROR', 'CAUTION', 'PERF', 'INFO'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export interface SystemLog {
	id?: number | string;
	logged_at: string;
	level: string;
	category: string;
	message: string;
	duration_ms?: number | string;
}

export interface SystemLogStats {
	errors24h?: number;
	cautions24h?: number;
	avgMs24h?: number;
	maxMs24h?: number;
	peakMemMb?: number;
}

/** Who may open the console (same rule as canAdmin in state.js; REST enforces it again). */
export function canManageUsers(ctx: Record<string, unknown> | null | undefined): boolean {
	if (!ctx) return false;
	const caps = (ctx.capabilities ?? {}) as Record<string, unknown>;
	return Boolean(ctx.isAdmin || ctx.canManageUsers || caps.can_manage_users);
}

export interface UserFormValues {
	fullName: string;
	email: string;
	roles: string[];
	scope: string;
}

export type UserFormErrors = Partial<Record<keyof UserFormValues, string>>;

export const EMPTY_USER_FORM: UserFormValues = { fullName: '', email: '', roles: [], scope: '' };

// Deliberately simple: the server's is_email() has the final say.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateUserForm(v: UserFormValues): UserFormErrors {
	const errors: UserFormErrors = {};
	if (!v.fullName.trim()) errors.fullName = 'Enter the person’s full name.';
	if (!v.email.trim()) errors.email = 'Enter an email address.';
	else if (!EMAIL_RE.test(v.email.trim())) errors.email = 'Enter a valid email address, like name@example.org.';
	if (!v.roles.length) errors.roles = 'Choose at least one role.';
	if (!scopeTokens(v.scope).length) errors.scope = 'Choose at least one place this person can see.';
	return errors;
}

// ---- Access scope (6.11.1): a list of places instead of free text ----

export interface ScopeOption {
	value: string;
	kind: 'Global' | 'Continent' | 'Region' | 'Nation';
	/** Where it sits, e.g. "East Africa · Africa" for a nation. */
	sub: string;
}

/** Names the server reads as "everywhere" (RbacGuard: all, global, all continents, all global). */
const GLOBAL_WORDS = new Set(['all', 'global', 'all continents', 'all global']);

export function isGlobalScope(token: string): boolean {
	return GLOBAL_WORDS.has(token.trim().toLowerCase());
}

/** The places in a scope string, trimmed and without repeats (case-insensitive). */
export function scopeTokens(scope: string): string[] {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const raw of scope.split(',')) {
		const t = raw.trim();
		if (!t || seen.has(t.toLowerCase())) continue;
		seen.add(t.toLowerCase());
		out.push(t);
	}
	return out;
}

/** Adds a place. Global replaces everything; any other place replaces Global. */
export function addScopeToken(tokens: readonly string[], token: string): string[] {
	const t = token.trim();
	if (!t) return [...tokens];
	if (isGlobalScope(t)) return ['Global'];
	const rest = tokens.filter((x) => !isGlobalScope(x));
	return rest.some((x) => x.toLowerCase() === t.toLowerCase()) ? rest : [...rest, t];
}

export function removeScopeToken(tokens: readonly string[], token: string): string[] {
	return tokens.filter((x) => x.toLowerCase() !== token.toLowerCase());
}

/**
 * The places this user can hand out, from their own geography (context.continentMap:
 * continent → region → nations). Global only for those who see everything; the server checks
 * the scope again (RestRoutes / RbacGuard::scope_rank).
 */
export function scopeOptions(continentMap: Record<string, Record<string, string[]>> | null | undefined, allowGlobal: boolean): ScopeOption[] {
	const out: ScopeOption[] = [];
	if (allowGlobal) out.push({ value: 'Global', kind: 'Global', sub: '' });
	const cmap = continentMap ?? {};
	const seen = new Set<string>(['global']);
	const push = (o: ScopeOption) => {
		const k = o.value.toLowerCase();
		if (seen.has(k)) return;
		seen.add(k);
		out.push(o);
	};
	const continents = Object.keys(cmap).sort((a, b) => a.localeCompare(b));
	for (const c of continents) push({ value: c, kind: 'Continent', sub: '' });
	for (const c of continents) {
		for (const r of Object.keys(cmap[c] ?? {}).sort((a, b) => a.localeCompare(b))) push({ value: r, kind: 'Region', sub: c });
	}
	for (const c of continents) {
		for (const r of Object.keys(cmap[c] ?? {}).sort((a, b) => a.localeCompare(b))) {
			for (const n of [...(cmap[c]?.[r] ?? [])].sort((a, b) => a.localeCompare(b))) push({ value: n, kind: 'Nation', sub: r === n ? c : `${r} · ${c}` });
		}
	}
	return out;
}

/** Request body for POST /admin/users (field names expected by RestRoutes::handle_save_user). */
export function userPayload(v: UserFormValues): { full_name: string; email: string; roles: string[]; jurisdiction_scope: string } {
	return { full_name: v.fullName.trim(), email: v.email.trim(), roles: v.roles, jurisdiction_scope: v.scope.trim() };
}

export function systemLogSummary(s: SystemLogStats | undefined): string {
	const st = s ?? {};
	return `Last 24h: ${st.errors24h || 0} Error(s) • ${st.cautions24h || 0} Caution(s) • Avg API ${st.avgMs24h || 0}ms (Peak ${st.maxMs24h || 0}ms) • Peak Mem ${st.peakMemMb || 0} MB`;
}

export const DEFAULT_SYSLOG_SUMMARY = 'Tracks EEMTS errors, cautions, slow endpoints, and frontend runtime issues only';

/** CSS modifier for a log level badge; unknown levels look like INFO (legacy rule). */
export function levelClass(level: string): string {
	const l = (LOG_LEVELS as readonly string[]).includes(level) ? level : 'INFO';
	return `eemts-rx-log-badge is-${l.toLowerCase()}`;
}

export function durationText(ms: unknown): string {
	const n = Number(ms);
	return n > 0 ? `${n} ms` : '—';
}

// ---- Users table (6.11.1): search, edit, support actions, last sign-in ----

/** The form values for editing an existing person (roles are stored comma-joined). */
export function editValues(u: AdminUser): UserFormValues {
	return {
		fullName: String(u.full_name ?? ''),
		email: String(u.email ?? ''),
		roles: String(u.role ?? '')
			.split(',')
			.map((r) => r.trim())
			.filter(Boolean),
		scope: scopeTokens(String(u.jurisdiction_scope ?? '')).join(', '),
	};
}

/** Users whose name, email, role or scope contains every word typed (case-insensitive). */
export function filterUsers(users: readonly AdminUser[], query: string): AdminUser[] {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	if (!words.length) return [...users];
	return users.filter((u) => {
		const hay = `${u.full_name} ${u.email} ${u.role} ${u.jurisdiction_scope}`.toLowerCase();
		return words.every((w) => hay.includes(w));
	});
}

export function hasTwoFactor(u: AdminUser): boolean {
	const v = u.totp_enabled;
	return v === true || v === 1 || v === '1';
}

/** "Never", "Today", "Yesterday", "5 days ago", or the date for anything older than 30 days. */
export function lastSignInText(at: string | null | undefined, now: Date = new Date()): string {
	const raw = String(at ?? '').trim();
	const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
	if (!m || raw.startsWith('0000')) return 'Never';
	const then = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
	const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
	const days = Math.round((today - then) / 86_400_000);
	if (days <= 0) return 'Today';
	if (days === 1) return 'Yesterday';
	if (days <= 30) return `${days} days ago`;
	return `${m[1]}-${m[2]}-${m[3]}`;
}

export type SupportAction = 'resend_welcome' | 'reset_pin' | 'reset_2fa';

export const SUPPORT_ACTIONS: ReadonlyArray<{ id: SupportAction; label: string; confirm: string; button: string }> = [
	{ id: 'resend_welcome', label: 'Resend welcome email', confirm: 'Send {name} a new welcome email with a fresh setup link?', button: 'Send' },
	{ id: 'reset_pin', label: 'Send PIN reset link', confirm: 'Email {name} a link to choose a new PIN?', button: 'Send' },
	{ id: 'reset_2fa', label: 'Reset 2FA', confirm: 'Turn off Authenticator 2FA for {name}? They can set it up again at their next sign-in.', button: 'Reset 2FA' },
];

// ---- Audit log (6.11.1): filters and CSV export over the loaded entries ----

export interface AuditFilter {
	user: string;
	action: string;
	/** YYYY-MM-DD, inclusive; '' = open. Compared as strings (CLAUDE.md §9 rule 7). */
	from: string;
	to: string;
}

export const EMPTY_AUDIT_FILTER: AuditFilter = { user: '', action: '', from: '', to: '' };

export function auditFilterActive(f: AuditFilter): boolean {
	return Boolean(f.user || f.action || f.from || f.to);
}

export function filterAudit(logs: readonly AuditLog[], f: AuditFilter): AuditLog[] {
	return logs.filter((l) => {
		const day = String(l.logged_at ?? '').slice(0, 10);
		if (f.user && l.user_name !== f.user) return false;
		if (f.action && l.action_type !== f.action) return false;
		if (f.from && day < f.from) return false;
		if (f.to && day > f.to) return false;
		return true;
	});
}

/** The distinct non-empty values of one column, sorted. */
export function distinctValues(logs: readonly AuditLog[], key: 'user_name' | 'action_type'): string[] {
	return [...new Set(logs.map((l) => String(l[key] ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function csvCell(v: unknown): string {
	let s = String(v ?? '');
	// Spreadsheet formula injection: a cell starting with = + - @ (or a tab / CR) is read as text.
	if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
	return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function auditCsv(logs: readonly AuditLog[]): string {
	const rows = [['Time', 'User', 'Action', 'Details'], ...logs.map((l) => [l.logged_at, l.user_name, l.action_type, l.details])];
	return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
