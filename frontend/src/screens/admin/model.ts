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
