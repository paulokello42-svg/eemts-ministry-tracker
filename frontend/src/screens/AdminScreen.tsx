/**
 * Admin console tab (#pane-admin), migrated from loadAdminConsole() / loadSystemLogs() and the
 * #eemts-portal-user-form handler in state.js. Talks to the REST API only through the shared
 * legacy apiFetch (auth header, CSRF, retries); the server still enforces require_user_manager.
 */
import { useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { TableBodySkeleton } from '../components/Skeleton';
import { apiFetch, apiPost } from '../legacy';
import { fmt, tr, useLocaleVersion } from '../i18n';
import { toastError } from '../records/RecordTable';
import { DateField, FieldError as UiFieldError, SearchField, SelectField, SortableTh, sortRows, useSort } from '../ui';
import { useLegacyState } from '../useLegacyState';
import { usePaneOpened } from '../usePaneOpened';
import {
	DEFAULT_SYSLOG_SUMMARY,
	EMPTY_AUDIT_FILTER,
	EMPTY_USER_FORM,
	LOG_LEVELS,
	SUPPORT_ACTIONS,
	auditCsv,
	auditFilterActive,
	canManageUsers,
	distinctValues,
	durationText,
	addScopeToken,
	editValues,
	filterAudit,
	filterUsers,
	hasTwoFactor,
	lastSignInText,
	levelClass,
	scopeOptions,
	scopeTokens,
	systemLogSummary,
	userPayload,
	validateUserForm,
	type AdminRole,
	type AdminUser,
	type AuditFilter,
	type AuditLog,
	type SupportAction,
	type SystemLog,
	type SystemLogStats,
	type UserFormErrors,
	type UserFormValues,
} from './admin/model';
import { ScopePicker } from './admin/ScopePicker';
import { CustomFieldsCard } from './admin/CustomFieldsCard';
import { BackgroundJobsPanel } from './admin/BackgroundJobsPanel';
import { DataQualityScorecardCard } from './analytics/DataQualityScorecardCard';

type Load<T> = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T };
type AdminUsersResponse = { users?: AdminUser[] };
type AdminRolesResponse = { roles?: AdminRole[] };
type AdminAuditResponse = { logs?: AuditLog[] };

const GOOGLE_CLIENT_ID_RE = /^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/;

function errorMessage(err: unknown, fallback: string): string {
	return err instanceof Error && err.message ? err.message : fallback;
}

function FieldError({ id, message }: { id: string; message?: string }) {
	return <UiFieldError id={id}>{message}</UiFieldError>;
}

function UserAccessCard({
	roles,
	rolesError,
	onRetryRoles,
	onSaved,
	continentMap,
	allowGlobal,
	editing,
	onCancelEdit,
	onSupport,
	supportBusy,
}: {
	roles: AdminRole[];
	rolesError: string;
	onRetryRoles: () => void;
	onSaved: () => Promise<void>;
	continentMap: Record<string, Record<string, string[]>> | undefined;
	allowGlobal: boolean;
	/** The person being edited (6.11.1), or null for a new grant. */
	editing: AdminUser | null;
	onCancelEdit: () => void;
	onSupport: (u: AdminUser, action: SupportAction) => void;
	supportBusy: SupportAction | null;
}) {
	const uid = useId();
	const [values, setValues] = useState<UserFormValues>(EMPTY_USER_FORM);
	const [scopeDraft, setScopeDraft] = useState('');
	const places = useMemo(() => scopeOptions(continentMap, allowGlobal), [continentMap, allowGlobal]);
	const [errors, setErrors] = useState<UserFormErrors>({});
	const [submitted, setSubmitted] = useState(false);
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<{ tone: 'danger' | 'info'; text: string } | null>(null);

	// Edit fills the form with the person's access; Cancel (or a save) empties it again.
	useEffect(() => {
		setValues(editing ? editValues(editing) : EMPTY_USER_FORM);
		setScopeDraft('');
		setErrors({});
		setSubmitted(false);
		setNotice(null);
		if (editing) {
			const el = document.getElementById(`${uid}-fullName`);
			el?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
			el?.focus({ preventScroll: true });
		}
	}, [editing, uid]);

	const set = <K extends keyof UserFormValues>(key: K, value: UserFormValues[K]) => {
		const next = { ...values, [key]: value };
		setValues(next);
		// Re-validate as the user fixes fields, but only after a first submit attempt.
		if (submitted) setErrors(validateUserForm(next));
	};

	const submit = async (e: FormEvent) => {
		e.preventDefault();
		setSubmitted(true);
		setNotice(null);
		// A place typed but not yet added with Enter still counts (6.11.1).
		const typed = scopeDraft.trim();
		const known = typed ? places.find((o) => o.value.toLowerCase() === typed.toLowerCase())?.value ?? typed : '';
		const ready = typed ? { ...values, scope: addScopeToken(scopeTokens(values.scope), known).join(', ') } : values;
		if (typed) {
			setValues(ready);
			setScopeDraft('');
		}
		const errs = validateUserForm(ready);
		setErrors(errs);
		const first = (Object.keys(errs) as Array<keyof UserFormValues>)[0];
		if (first) {
			document.getElementById(`${uid}-${first}`)?.focus();
			return;
		}
		setSaving(true);
		try {
			const res = await apiPost<{ queued?: boolean }>('/admin/users', userPayload(ready));
			setValues(EMPTY_USER_FORM);
			setScopeDraft('');
			setSubmitted(false);
			setErrors({});
			if (editing) onCancelEdit();
			if (res && res.queued) {
				setNotice({ tone: 'info', text: tr('Saved locally — syncing when you are back online.') });
			} else {
				window.EEMTS_UI?.toast(tr('User access saved.'), 'success');
				await onSaved();
			}
		} catch (err) {
			setNotice({ tone: 'danger', text: errorMessage(err, tr('Could not save user access.')) });
		} finally {
			setSaving(false);
		}
	};

	const field = (key: keyof UserFormValues) => ({
		id: `${uid}-${key}`,
		'aria-invalid': errors[key] ? true : undefined,
		'aria-describedby': errors[key] ? `${uid}-${key}-err` : undefined,
	});

	return (
		<form noValidate onSubmit={(e) => void submit(e)} aria-label={tr('Grant or update user access')}>
			{editing && (
				<div className="eemts-rx-editing-banner" role="status">
					<span>
						{tr('Editing access for')} <strong translate="no">{editing.full_name}</strong>
					</span>
					<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-ui-btn-link tw-p-0 tw-font-semibold" onClick={onCancelEdit}>
						{tr('Cancel')}
					</button>
				</div>
			)}
			<div className="tw-grid tw-grid-cols-12 tw-gap-2">
				<div className="tw-col-span-12 md:tw-col-span-6">
					<label className="eemts-ui-label eemts-ui-small tw-font-semibold tw-mb-1" htmlFor={`${uid}-fullName`}>
						{tr('Full Name')}
					</label>
					<input
						type="text"
						autoComplete="off"
						className="eemts-ui-control eemts-ui-control-sm eemts-pill-input"
						value={values.fullName}
						onChange={(e) => set('fullName', e.target.value)}
						{...field('fullName')}
					/>
					<FieldError id={`${uid}-fullName-err`} message={errors.fullName} />
				</div>
				<div className="tw-col-span-12 md:tw-col-span-6">
					<label className="eemts-ui-label eemts-ui-small tw-font-semibold tw-mb-1" htmlFor={`${uid}-email`}>
						{tr('Email Address')}
					</label>
					<input
						type="email"
						inputMode="email"
						autoComplete="off"
						spellCheck={false}
						className="eemts-ui-control eemts-ui-control-sm eemts-pill-input"
						placeholder="name@example.org"
						value={values.email}
						readOnly={Boolean(editing)}
						onChange={(e) => set('email', e.target.value)}
						{...field('email')}
						aria-describedby={errors.email ? `${uid}-email-err` : editing ? `${uid}-email-hint` : undefined}
					/>
					{editing && !errors.email && (
						<div id={`${uid}-email-hint`} className="eemts-ui-small tw-text-eemts-muted-text tw-mt-1">
							{tr('The email identifies the account, so it cannot be changed here.')}
						</div>
					)}
					<FieldError id={`${uid}-email-err`} message={errors.email} />
				</div>
				<div className="tw-col-span-12">
					<fieldset
						className="eemts-rx-role-fieldset"
						aria-invalid={errors.roles ? true : undefined}
						aria-describedby={errors.roles ? `${uid}-roles-err` : undefined}
					>
						<legend className="eemts-ui-label eemts-ui-small tw-font-semibold tw-mb-1">{tr('Roles')}</legend>
						{roles.length > 0 && (
							<div className="eemts-rx-role-chips">
								{roles.map((r, i) => {
									const picked = values.roles.includes(r.name);
									return (
										<label key={r.name} className={`eemts-rx-role-chip${picked ? ' is-picked' : ''}`}>
											<input
												type="checkbox"
												id={i === 0 ? `${uid}-roles` : undefined}
												checked={picked}
												onChange={() => set('roles', picked ? values.roles.filter((x) => x !== r.name) : [...values.roles, r.name])}
											/>
											<span>{r.name}</span>
										</label>
									);
								})}
							</div>
						)}
					</fieldset>
					{rolesError && (
						<div className="eemts-ui-small eemts-rx-danger-text tw-mt-1" role="alert">
							{rolesError}{' '}
							<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-ui-btn-link tw-p-0 tw-font-semibold" onClick={onRetryRoles}>
								{tr('Retry')}
							</button>
						</div>
					)}
					<FieldError id={`${uid}-roles-err`} message={errors.roles} />
				</div>
				<div className="tw-col-span-12">
					<label className="eemts-ui-label eemts-ui-small tw-font-semibold tw-mb-1" htmlFor={`${uid}-scope`}>
						{tr('Scope')}
					</label>
					<ScopePicker
						id={`${uid}-scope`}
						value={values.scope}
						onChange={(v) => set('scope', v)}
						draft={scopeDraft}
						onDraftChange={setScopeDraft}
						options={places}
						invalid={Boolean(errors.scope)}
						errorId={errors.scope ? `${uid}-scope-err` : undefined}
					/>
					<FieldError id={`${uid}-scope-err`} message={errors.scope} />
				</div>
				{notice && (
					<div className="tw-col-span-12">
						<div className={`eemts-ui-small tw-mb-0 ${notice.tone === 'danger' ? 'eemts-rx-danger-text' : 'tw-text-eemts-muted-text'}`} role={notice.tone === 'danger' ? 'alert' : 'status'}>
							{notice.text}
						</div>
					</div>
				)}
				<div className="tw-col-span-12 tw-mt-2">
					<button type="submit" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-primary tw-font-semibold tw-px-4" disabled={saving}>
						{saving ? tr('Saving...') : editing ? tr('Update Access') : tr('Save User Access')}
					</button>
				</div>
				{editing && (
					<div className="tw-col-span-12">
						<section className="eemts-rx-account-help" aria-labelledby={`${uid}-help-h`}>
							<h6 id={`${uid}-help-h`} className="eemts-rx-form-section">
								{tr('Account help')}
							</h6>
							<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-2">{tr('Each action emails the person or changes their sign-in, and is written to the audit log.')}</p>
							<div className="eemts-rx-account-help-actions">
								{SUPPORT_ACTIONS.map((a) => {
									const off = a.id === 'reset_2fa' && !hasTwoFactor(editing);
									return (
										<button
											key={a.id}
											type="button"
											className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold"
											disabled={supportBusy !== null || off}
											title={off ? tr('2FA is not turned on for this person.') : undefined}
											onClick={() => onSupport(editing, a.id)}
										>
											{supportBusy === a.id ? tr('Working...') : tr(a.label)}
										</button>
									);
								})}
							</div>
						</section>
					</div>
				)}
			</div>
		</form>
	);
}

type UserSortKey = 'name' | 'role' | 'scope' | 'last';
const USER_SORT_KEYS: readonly UserSortKey[] = ['name', 'role', 'scope', 'last'];

function UsersTable({
	load,
	onRevoke,
	onRetry,
	revoking,
	onEdit,
	editingId,
}: {
	load: Load<AdminUser[]>;
	onRevoke: (u: AdminUser) => void;
	onRetry: () => void;
	revoking: string | null;
	onEdit: (u: AdminUser) => void;
	editingId: string | null;
}) {
	const [query, setQuery] = useState('');
	const deferred = useDeferredValue(query);
	const [sort, setSort] = useSort<UserSortKey>('admin-users', USER_SORT_KEYS, { key: null, dir: 'asc' }, (k) => (k === 'last' ? 'desc' : 'asc'));
	const all = useMemo<AdminUser[]>(() => (load.status === 'ready' ? load.data : []), [load]);
	const rows = useMemo(() => {
		const found = filterUsers(all, deferred);
		if (!sort.key) return found;
		const pick: Record<UserSortKey, (u: AdminUser) => string> = {
			name: (u) => u.full_name,
			role: (u) => u.role,
			scope: (u) => u.jurisdiction_scope,
			last: (u) => (u.last_login_at && !String(u.last_login_at).startsWith('0000') ? String(u.last_login_at) : ''),
		};
		return sortRows(found, pick[sort.key], sort.dir);
	}, [all, deferred, sort]);

	return (
		<div className="tw-mt-6">
			{load.status === 'ready' && load.data.length > 0 && (
				<div className="eemts-rx-users-toolbar">
					<SearchField size="sm" value={query} onChange={setQuery} placeholder={tr('Search people')} label={tr('Search people')} />
					<span className="eemts-ui-small tw-text-eemts-muted-text" aria-live="polite">
						{rows.length === all.length ? `${fmt(all.length)} ${tr(all.length === 1 ? 'person' : 'people')}` : `${fmt(rows.length)} ${tr('of')} ${fmt(all.length)}`}
					</span>
				</div>
			)}
			<div className="eemts-ui-table-wrap">
				<table className="eemts-ui-table eemts-airy-table tw-align-middle tw-mb-0">
					<thead>
						<tr>
							<SortableTh sortKey="name" sort={sort} onSort={setSort}>
								{tr('Name')}
							</SortableTh>
							<SortableTh sortKey="role" sort={sort} onSort={setSort}>
								{tr('Role')}
							</SortableTh>
							<SortableTh sortKey="scope" sort={sort} onSort={setSort}>
								{tr('Scope')}
							</SortableTh>
							<SortableTh sortKey="last" sort={sort} onSort={setSort}>
								{tr('Last sign-in')}
							</SortableTh>
							<th>
								<span className="tw-sr-only">{tr('Actions')}</span>
							</th>
						</tr>
					</thead>
					<tbody>
						{load.status === 'loading' ? (
							<TableBodySkeleton rows={3} colSpan={5} />
						) : load.status === 'error' ? (
							<tr>
								<td colSpan={5} className="tw-text-center tw-py-4" role="alert">
									<span className="eemts-rx-danger-text eemts-ui-small tw-me-2">{load.message}</span>
									<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" onClick={onRetry}>
										{tr('Retry')}
									</button>
								</td>
							</tr>
						) : rows.length ? (
							rows.map((u) => (
								<tr key={String(u.id)} className={editingId === String(u.id) ? 'is-editing' : undefined}>
									<td translate="no">
										<strong>{u.full_name}</strong>
										<div className="eemts-ui-small tw-text-eemts-muted-text">{u.email}</div>
									</td>
									<td translate="no">{u.role}</td>
									<td className="eemts-ui-small" translate="no">
										{u.jurisdiction_scope}
									</td>
									<td className="eemts-ui-small tw-whitespace-nowrap" title={u.last_login_at ? String(u.last_login_at) : undefined}>
										{tr(lastSignInText(u.last_login_at))}
									</td>
									<td>
										<div className="eemts-rx-user-actions">
											<button
												type="button"
												className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline"
												title={tr('Edit access')}
												aria-label={`${tr('Edit access for')} ${u.full_name}`}
												aria-pressed={editingId === String(u.id)}
												onClick={() => onEdit(u)}
											>
												<Icon name="pencil" />
											</button>
											<button
												type="button"
												className="eemts-ui-btn eemts-ui-btn-sm eemts-ui-btn-danger-outline"
												title={tr('Revoke access')}
												aria-label={`${tr('Revoke access for')} ${u.full_name}`}
												disabled={revoking === String(u.id)}
												onClick={() => onRevoke(u)}
											>
												<Icon name="userX" />
											</button>
										</div>
									</td>
								</tr>
							))
						) : (
							<tr>
								<td colSpan={5} className="tw-text-center tw-text-eemts-muted-text">
									{all.length ? tr('No one matches this search.') : tr('No users added yet.')}
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>
		</div>
	);
}

function downloadCsv(name: string, csv: string): void {
	// The byte-order mark makes Excel read the file as UTF-8 (names with accents).
	const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = name;
	document.body.appendChild(a);
	a.click();
	a.remove();
	window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function AuditCard({ load, onRetry }: { load: Load<AuditLog[]>; onRetry: () => void }) {
	const uid = useId();
	const [filter, setFilter] = useState<AuditFilter>(EMPTY_AUDIT_FILTER);
	const all = useMemo<AuditLog[]>(() => (load.status === 'ready' ? load.data : []), [load]);
	const users = useMemo(() => distinctValues(all, 'user_name'), [all]);
	const actions = useMemo(() => distinctValues(all, 'action_type'), [all]);
	const rows = useMemo(() => filterAudit(all, filter), [all, filter]);
	const active = auditFilterActive(filter);
	const setF = <K extends keyof AuditFilter>(k: K, v: AuditFilter[K]) => setFilter((f) => ({ ...f, [k]: v }));
	const exportCsv = () => {
		const today = new Date();
		const stamp = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
		downloadCsv(`eemts-audit-log-${stamp}.csv`, auditCsv(rows));
	};

	return (
		<div className="eemts-card tw-p-4 md:tw-p-6">
			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mb-4">
				<h6 className="eemts-card-title tw-mb-0">{tr('Recent System Audit Log')}</h6>
				<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" disabled={!rows.length} onClick={exportCsv}>
					<Icon name="download" className="eemts-icon-xs tw-me-1" /> {tr('Export CSV')}
				</button>
			</div>
			{load.status === 'ready' && load.data.length > 0 && (
				<div className="eemts-rx-audit-filters" role="group" aria-label={tr('Filter the audit log')}>
					<div className="eemts-rx-audit-filter">
						<span className="eemts-ui-label eemts-ui-small">{tr('Person')}</span>
						<SelectField
							size="sm"
							aria-label={tr('Person')}
							value={filter.user}
							onChange={(v) => setF('user', v)}
							options={[{ value: '', label: tr('Everyone') }, ...users.map((u) => ({ value: u, label: u, translate: 'no' as const }))]}
						/>
					</div>
					<div className="eemts-rx-audit-filter">
						<span className="eemts-ui-label eemts-ui-small">{tr('Action')}</span>
						<SelectField
							size="sm"
							aria-label={tr('Action')}
							value={filter.action}
							onChange={(v) => setF('action', v)}
							options={[{ value: '', label: tr('All actions') }, ...actions.map((a) => ({ value: a, label: a }))]}
						/>
					</div>
					<div className="eemts-rx-audit-filter">
						<label className="eemts-ui-label eemts-ui-small" htmlFor={`${uid}-from`}>{tr('From')}</label>
						<DateField id={`${uid}-from`} compact className="eemts-pill-input" value={filter.from} max={filter.to || undefined} onChange={(v) => setF('from', v)} />
					</div>
					<div className="eemts-rx-audit-filter">
						<label className="eemts-ui-label eemts-ui-small" htmlFor={`${uid}-to`}>{tr('To')}</label>
						<DateField id={`${uid}-to`} compact className="eemts-pill-input" value={filter.to} min={filter.from || undefined} onChange={(v) => setF('to', v)} />
					</div>
					<div className="eemts-rx-audit-count" id={`${uid}-count`} aria-live="polite">
						<span className="eemts-ui-small tw-text-eemts-muted-text">
							{active ? `${rows.length} ${tr('of')} ${all.length} ${tr('events')}` : `${all.length} ${tr('events')}`}
						</span>
						{active && (
							<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-ui-btn-link tw-p-0 tw-font-semibold" onClick={() => setFilter(EMPTY_AUDIT_FILTER)}>
								{tr('Clear filters')}
							</button>
						)}
					</div>
				</div>
			)}
			<div className="eemts-ui-table-wrap" style={{ maxHeight: 380, overflow: 'auto' }}>
				<table className="eemts-ui-table eemts-airy-table tw-align-middle tw-mb-0 eemts-ui-small">
					<thead>
						<tr>
							<th>{tr('Time')}</th>
							<th>{tr('User')}</th>
							<th>{tr('Action')}</th>
							<th>{tr('Details')}</th>
						</tr>
					</thead>
					<tbody>
						{load.status === 'loading' ? (
							<TableBodySkeleton rows={4} colSpan={4} />
						) : load.status === 'error' ? (
							<tr>
								<td colSpan={4} className="tw-text-center tw-py-4" role="alert">
									<span className="eemts-rx-danger-text eemts-ui-small tw-me-2">{load.message}</span>
									<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" onClick={onRetry}>
										{tr('Retry')}
									</button>
								</td>
							</tr>
						) : rows.length ? (
							rows.map((l, i) => (
								<tr key={String(l.id ?? `${l.logged_at}-${i}`)}>
									<td className="tw-whitespace-nowrap">{l.logged_at}</td>
									<td translate="no">{l.user_name}</td>
									<td>
										<span className="eemts-soft-badge">{l.action_type}</span>
									</td>
									<td translate="no">{l.details}</td>
								</tr>
							))
						) : (
							<tr>
								<td colSpan={4} className="tw-text-center tw-text-eemts-muted-text">
									{all.length ? tr('No events match these filters.') : tr('No audit events recorded yet.')}
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>
		</div>
	);
}

function SystemLogsCard() {
	const [level, setLevel] = useState('');
	const [load, setLoad] = useState<Load<{ logs: SystemLog[]; stats?: SystemLogStats }>>({ status: 'loading' });
	const seq = useRef(0);

	const refresh = useCallback(async (lvl: string) => {
		const mine = ++seq.current;
		setLoad({ status: 'loading' });
		try {
			const res = await apiFetch<{ logs?: SystemLog[]; stats?: SystemLogStats }>(`/admin/system-logs${lvl ? `?level=${encodeURIComponent(lvl)}` : ''}`);
			if (mine === seq.current) setLoad({ status: 'ready', data: { logs: res?.logs ?? [], stats: res?.stats } });
		} catch {
			if (mine === seq.current) setLoad({ status: 'error', message: tr('Unable to load system logs.') });
		}
	}, []);

	useEffect(() => {
		void refresh(level);
	}, [level, refresh]);

	return (
		<div className="eemts-card tw-p-4 md:tw-p-6">
			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mb-4">
				<div>
					<h6 className="eemts-card-title tw-mb-0">{tr('EEMTS System Logs & Performance Telemetry')}</h6>
					<div className="eemts-card-sub">{load.status === 'ready' ? systemLogSummary(load.data.stats) : tr(DEFAULT_SYSLOG_SUMMARY)}</div>
				</div>
				<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
					<SelectField
						size="sm"
						aria-label={tr('Log level')}
						value={level}
						onChange={setLevel}
						options={[{ value: '', label: tr('All Levels') }, ...LOG_LEVELS.map((l) => ({ value: l, label: l }))]}
					/>
					<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" disabled={load.status === 'loading'} onClick={() => void refresh(level)}>
						<Icon name="refresh" className="eemts-icon-xs tw-me-1" /> {tr('Refresh')}
					</button>
				</div>
			</div>
			<div className="eemts-ui-table-wrap" style={{ maxHeight: 360, overflow: 'auto' }}>
				<table className="eemts-ui-table eemts-airy-table tw-align-middle tw-mb-0 eemts-ui-small">
					<thead>
						<tr>
							<th>{tr('Time')}</th>
							<th>{tr('Level')}</th>
							<th>{tr('Category')}</th>
							<th>{tr('Message')}</th>
							<th className="tw-text-end">{tr('Speed')}</th>
						</tr>
					</thead>
					<tbody>
						{load.status === 'loading' ? (
							<TableBodySkeleton rows={4} colSpan={5} />
						) : load.status === 'error' ? (
							<tr>
								<td colSpan={5} className="tw-text-center tw-py-4" role="alert">
									<span className="eemts-rx-danger-text eemts-ui-small tw-me-2">{load.message}</span>
									<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" onClick={() => void refresh(level)}>
										{tr('Retry')}
									</button>
								</td>
							</tr>
						) : load.data.logs.length ? (
							load.data.logs.map((r, i) => (
								<tr key={String(r.id ?? `${r.logged_at}-${i}`)}>
									<td className="tw-whitespace-nowrap">{r.logged_at}</td>
									<td>
										<span className={`eemts-ui-badge ${levelClass(r.level)}`}>{r.level}</span>
									</td>
									<td>
										<code>{r.category}</code>
									</td>
									<td>{r.message}</td>
									<td className="tw-text-end tw-whitespace-nowrap">{durationText(r.duration_ms)}</td>
								</tr>
							))
						) : (
							<tr>
								<td colSpan={5} className="tw-text-center tw-text-eemts-muted-text tw-py-4">
									{tr('No EEMTS system log entries found.')}
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>
		</div>
	);
}

interface GoogleSsoConfig {
	clientId: string;
	enabled: boolean;
	allowedDomain: string;
	origin: string;
}

function GoogleWorkspaceSsoCard() {
	const uid = useId();
	const [load, setLoad] = useState<Load<GoogleSsoConfig>>({ status: 'loading' });
	const [clientId, setClientId] = useState('');
	const [fieldError, setFieldError] = useState('');
	const [saving, setSaving] = useState(false);

	const fetchConfig = useCallback(async () => {
		setLoad({ status: 'loading' });
		try {
			const res = await apiFetch<Partial<GoogleSsoConfig>>('/admin/google-sso');
			const cid = String(res?.clientId || '');
			const data: GoogleSsoConfig = {
				clientId: cid,
				enabled: Boolean(res?.enabled ?? cid),
				allowedDomain: String(res?.allowedDomain || 'eeworks.org'),
				origin: String(res?.origin || window.location.origin),
			};
			setClientId(cid);
			setFieldError('');
			setLoad({ status: 'ready', data });
		} catch (err) {
			setLoad({ status: 'error', message: errorMessage(err, tr('Unable to load Google Workspace SSO configuration.')) });
		}
	}, []);

	useEffect(() => {
		void fetchConfig();
	}, [fetchConfig]);

	const syncWindowConfig = (cid: string) => {
		if (window.EEMTS_CONFIG) {
			window.EEMTS_CONFIG.googleWorkspaceClientId = cid;
		}
	};

	const saveClientId = async (nextId: string) => {
		const trimmed = nextId.trim();
		if (trimmed && !GOOGLE_CLIENT_ID_RE.test(trimmed)) {
			setFieldError(tr('Enter a valid Google OAuth 2.0 Web Client ID ending in .apps.googleusercontent.com.'));
			return;
		}
		setFieldError('');
		setSaving(true);
		try {
			const res = await apiPost<Partial<GoogleSsoConfig>>('/admin/google-sso', { clientId: trimmed });
			const savedId = String(res?.clientId ?? trimmed);
			const nextData: GoogleSsoConfig = {
				clientId: savedId,
				enabled: Boolean(res?.enabled ?? savedId),
				allowedDomain: String(res?.allowedDomain || 'eeworks.org'),
				origin: String(res?.origin || (load.status === 'ready' ? load.data.origin : window.location.origin)),
			};
			setClientId(savedId);
			setLoad({ status: 'ready', data: nextData });
			syncWindowConfig(savedId);
			window.EEMTS_UI?.toast(
				savedId ? tr('Google Workspace (@eeworks.org) OAuth 2.0 Client ID saved.') : tr('Google Workspace (@eeworks.org) direct sign-in disabled.'),
				'success',
			);
		} catch (err) {
			const msg = errorMessage(err, tr('Could not save Google Workspace Client ID.'));
			setFieldError(msg);
		} finally {
			setSaving(false);
		}
	};

	const copyOrigin = async (origin: string) => {
		try {
			await navigator.clipboard?.writeText(origin);
			window.EEMTS_UI?.toast(tr('Authorized JavaScript origin copied.'), 'success');
		} catch {
			window.EEMTS_UI?.toast(tr('Copy this origin from the field above.'), 'info');
		}
	};

	const enabled = load.status === 'ready' && load.data.enabled;
	const origin = load.status === 'ready' ? load.data.origin : window.location.origin;

	return (
		<div className="eemts-card tw-p-4 md:tw-p-6">
			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-start tw-gap-2 tw-mb-4">
				<div>
					<h6 className="eemts-card-title tw-mb-1">{tr('Google Workspace (@eeworks.org) OAuth 2.0')}</h6>
					<div className="eemts-card-sub">
						{tr('Optional direct sign-in strictly for verified @eeworks.org staff accounts alongside the 4-digit Login PIN.')}
					</div>
				</div>
				<span className={enabled ? 'eemts-badge-green-soft' : 'eemts-soft-badge'}>
					{enabled ? tr('Enabled (@eeworks.org)') : tr('Not Configured')}
				</span>
			</div>

			{load.status === 'loading' ? (
				<div className="tw-py-2" aria-busy="true" aria-label={tr('Loading Google Workspace configuration')}>
					<div className="eemts-skel tw-mb-2" style={{ width: '40%' }} />
					<div className="eemts-skel" style={{ width: '100%', height: 38 }} />
				</div>
			) : load.status === 'error' ? (
				<div className="tw-py-2" role="alert">
					<span className="eemts-rx-danger-text eemts-ui-small tw-me-2">{load.message}</span>
					<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" onClick={() => void fetchConfig()}>
						{tr('Retry')}
					</button>
				</div>
			) : (
				<form
					noValidate
					onSubmit={(e) => {
						e.preventDefault();
						void saveClientId(clientId);
					}}
				>
					<div className="tw-grid tw-grid-cols-12 tw-gap-4 tw-items-end">
						<div className="tw-col-span-12 lg:tw-col-span-7">
							<label className="eemts-ui-label eemts-ui-small tw-font-semibold tw-mb-1" htmlFor={`${uid}-gw-client-id`}>
								{tr('Google Workspace (@eeworks.org) OAuth 2.0 Client ID (Optional Direct Sign-In)')}
							</label>
							<input
								id={`${uid}-gw-client-id`}
								type="text"
								autoComplete="off"
								spellCheck={false}
								className="eemts-ui-control eemts-ui-control-sm eemts-pill-input"
								placeholder="1234567890-abc.apps.googleusercontent.com"
								value={clientId}
								aria-invalid={Boolean(fieldError) || undefined}
								aria-describedby={fieldError ? `${uid}-gw-err` : `${uid}-gw-help`}
								onChange={(e) => {
									setClientId(e.target.value);
									if (fieldError) setFieldError('');
								}}
							/>
							<FieldError id={`${uid}-gw-err`} message={fieldError} />
							<div id={`${uid}-gw-help`} className="eemts-ui-small tw-text-eemts-muted-text tw-mt-1">
								{tr('Create an OAuth 2.0 Web application Client ID in Google Cloud Console -> Credentials and authorize the JavaScript origin shown on the right.')}
							</div>
						</div>

						<div className="tw-col-span-12 lg:tw-col-span-5">
							<div className="eemts-ui-label eemts-ui-small tw-font-semibold tw-mb-1">
								{tr('Authorized JavaScript Origin')}
							</div>
							<div className="tw-flex tw-items-center tw-gap-2 tw-flex-wrap">
								<code className="eemts-ui-small tw-text-eemts-text tw-px-2 tw-py-1 tw-rounded-eemts-pill tw-bg-eemts-bg tw-border tw-border-eemts-border" translate="no">
									{origin}
								</code>
								<button
									type="button"
									className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold"
									onClick={() => void copyOrigin(origin)}
								>
									<Icon name="copy" className="eemts-icon-xs tw-me-1" /> {tr('Copy Origin')}
								</button>
							</div>
						</div>
					</div>

					<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2 tw-mt-4">
						<button type="submit" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-primary tw-font-semibold tw-px-4" disabled={saving}>
							{saving ? tr('Saving...') : tr('Save Client ID')}
						</button>
						{enabled && (
							<button
								type="button"
								className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold"
								disabled={saving}
								onClick={() => void saveClientId('')}
							>
								{tr('Disable SSO')}
							</button>
						)}
					</div>
				</form>
			)}
		</div>
	);
}

type AdminSectionId = 'users' | 'audit' | 'custom-fields' | 'google-sso' | 'system-logs' | 'data-quality' | 'background-jobs';

const NARROW_MEDIA_QUERY = '(max-width: 1023.98px)';

const ADMIN_SECTIONS: ReadonlyArray<{
	id: AdminSectionId;
	pillLabel: string;
	title: string;
	adminOnly?: boolean;
}> = [
	{ id: 'users', pillLabel: 'Users', title: 'Grant / Update User Access' },
	{ id: 'audit', pillLabel: 'Audit', title: 'Recent System Audit Log' },
	{ id: 'custom-fields', pillLabel: 'Custom Fields', title: 'Custom Ministry Fields', adminOnly: true },
	{ id: 'google-sso', pillLabel: 'Workspace SSO', title: 'Google Workspace (@eeworks.org) OAuth 2.0', adminOnly: true },
	{ id: 'system-logs', pillLabel: 'System Logs', title: 'EEMTS System Logs & Performance Telemetry', adminOnly: true },
	{ id: 'data-quality', pillLabel: 'Data Quality', title: 'Data Quality & Completeness Scorecard', adminOnly: true },
	{ id: 'background-jobs', pillLabel: 'Background Jobs', title: 'Background Jobs', adminOnly: true },
];

function getIsNarrowViewport(): boolean {
	return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
		? window.matchMedia(NARROW_MEDIA_QUERY).matches
		: false;
}

function CollapsibleAdminSection({
	id,
	title,
	colClass,
	isNarrow,
	expanded,
	onToggle,
	sectionRef,
	toggleRef,
	children,
}: {
	id: AdminSectionId;
	title: string;
	colClass: string;
	isNarrow: boolean;
	expanded: boolean;
	onToggle: () => void;
	sectionRef: (el: HTMLElement | null) => void;
	toggleRef: (el: HTMLButtonElement | null) => void;
	children: ReactNode;
}) {
	const panelId = `eemts-admin-sec-panel-${id}`;
	const showBody = !isNarrow || expanded;
	return (
		<section id={`eemts-admin-sec-${id}`} ref={sectionRef} className={colClass}>
			{isNarrow && (
				<button
					ref={toggleRef}
					type="button"
					className="eemts-admin-sec-toggle"
					aria-expanded={expanded}
					aria-controls={panelId}
					onClick={onToggle}
				>
					<span>{tr(title)}</span>
					<Icon name={expanded ? 'chevronUp' : 'chevronDown'} className="eemts-icon-xs" />
				</button>
			)}
			<div id={panelId} className="eemts-admin-sec-body" hidden={!showBody}>
				{showBody ? children : null}
			</div>
		</section>
	);
}

export function AdminScreen() {
	useLocaleVersion();
	const ctx = useLegacyState((s) => s.context);
	const isLoadingCtx = useLegacyState((s) => Boolean(s.isLoading && !s.context));
	const allowed = canManageUsers(ctx);
	const isAdmin = Boolean(ctx?.isAdmin);
	const [isNarrow, setIsNarrow] = useState<boolean>(getIsNarrowViewport);
	const [expanded, setExpanded] = useState<Record<AdminSectionId, boolean>>({
		users: true,
		audit: false,
		'custom-fields': false,
		'google-sso': false,
		'system-logs': false,
		'data-quality': false,
		'background-jobs': false,
	});
	const [jumpTarget, setJumpTarget] = useState<{ id: AdminSectionId; seq: number } | null>(null);
	const sectionRefs = useRef<Partial<Record<AdminSectionId, HTMLElement | null>>>({});
	const toggleRefs = useRef<Partial<Record<AdminSectionId, HTMLButtonElement | null>>>({});
	const [users, setUsers] = useState<Load<AdminUser[]>>({ status: 'loading' });
	const [roles, setRoles] = useState<AdminRole[]>([]);
	const [rolesError, setRolesError] = useState('');
	const [audit, setAudit] = useState<Load<AuditLog[]>>({ status: 'loading' });
	const [revoking, setRevoking] = useState<string | null>(null);
	const [editing, setEditing] = useState<AdminUser | null>(null);
	const [supportBusy, setSupportBusy] = useState<SupportAction | null>(null);
	const consoleSeq = useRef(0);

	useEffect(() => {
		if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
		const mql = window.matchMedia(NARROW_MEDIA_QUERY);
		const update = () => setIsNarrow(mql.matches);
		update();
		if (typeof mql.addEventListener === 'function') {
			mql.addEventListener('change', update);
			return () => mql.removeEventListener('change', update);
		}
		mql.addListener?.(update);
		return () => mql.removeListener?.(update);
	}, []);

	useEffect(() => {
		if (!jumpTarget) return;
		const secEl = sectionRefs.current[jumpTarget.id];
		const btnEl = toggleRefs.current[jumpTarget.id];
		secEl?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
		btnEl?.focus?.({ preventScroll: true });
	}, [jumpTarget]);

	const toggleSection = (id: AdminSectionId) => {
		setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
	};

	const jumpToSection = (id: AdminSectionId) => {
		setExpanded((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
		setJumpTarget((prev) => ({ id, seq: (prev?.seq ?? 0) + 1 }));
	};

	const loadConsole = useCallback(async () => {
		const mine = ++consoleSeq.current;
		const [u, r, l] = await Promise.allSettled([
			apiFetch<AdminUsersResponse>('/admin/users'),
			apiFetch<AdminRolesResponse>('/admin/roles'),
			apiFetch<AdminAuditResponse>('/admin/audit-logs'),
		]);
		if (mine !== consoleSeq.current) return;
		const loadedUsers = u.status === 'fulfilled' && u.value && Array.isArray(u.value.users) ? u.value.users : [];
		const loadedRoles = r.status === 'fulfilled' && r.value && Array.isArray(r.value.roles) ? r.value.roles : [];
		const loadedLogs = l.status === 'fulfilled' && l.value && Array.isArray(l.value.logs) ? l.value.logs : [];
		setUsers(u.status === 'fulfilled' ? { status: 'ready', data: loadedUsers } : { status: 'error', message: errorMessage(u.reason, tr('Unable to load users.')) });
		if (r.status === 'fulfilled') {
			setRoles(loadedRoles);
			setRolesError('');
		} else {
			setRolesError(errorMessage(r.reason, tr('Unable to load roles.')));
		}
		setAudit(l.status === 'fulfilled' ? { status: 'ready', data: loadedLogs } : { status: 'error', message: errorMessage(l.reason, tr('Unable to load the audit log.')) });
	}, []);

	// Fetched when an admin first opens the tab, not at every sign-in.
	const opened = usePaneOpened('admin');
	useEffect(() => {
		if (allowed && opened) void loadConsole();
	}, [allowed, opened, loadConsole]);

	const revoke = async (u: AdminUser) => {
		const confirm = window.EEMTS_UI?.confirmDialog;
		if (confirm && !(await confirm(tr('Revoke User Access'), tr('Revoke portal access for {name}?').replace('{name}', u.full_name), tr('Revoke'), true))) return;
		setRevoking(String(u.id));
		try {
			await apiFetch(`/admin/users/${encodeURIComponent(String(u.id))}`, { method: 'DELETE' });
			window.EEMTS_UI?.toast(tr('Access revoked for {name}.').replace('{name}', u.full_name), 'success');
			if (editing && String(editing.id) === String(u.id)) setEditing(null);
			await loadConsole();
		} catch (err) {
			toastError(err, tr('Could not revoke access.'));
		} finally {
			setRevoking(null);
		}
	};

	// Account help for the person being edited (6.11.1): asks first, never queued offline.
	const support = async (u: AdminUser, action: SupportAction) => {
		const meta = SUPPORT_ACTIONS.find((a) => a.id === action);
		if (!meta) return;
		const confirm = window.EEMTS_UI?.confirmDialog;
		if (confirm && !(await confirm(tr(meta.label), tr(meta.confirm).replace('{name}', u.full_name), tr(meta.button), action === 'reset_2fa'))) return;
		setSupportBusy(action);
		try {
			const res = await apiPost<{ message?: string }>(`/admin/users/${encodeURIComponent(String(u.id))}/support`, { action });
			window.EEMTS_UI?.toast(res?.message || tr('Done.'), 'success');
			await loadConsole();
			if (action === 'reset_2fa') setEditing((cur) => (cur && String(cur.id) === String(u.id) ? { ...cur, totp_enabled: 0 } : cur));
		} catch (err) {
			toastError(err, tr('That did not work. Please try again.'));
		} finally {
			setSupportBusy(null);
		}
	};

	if (isLoadingCtx) {
		return (
			<div className="eemts-card tw-p-4 md:tw-p-6 eemts-rx-admin" aria-busy="true" aria-label={tr('Loading admin console')}>
				<div className="eemts-skel eemts-skel-lg tw-mb-4" style={{ width: '36%' }} />
				<div className="eemts-skel tw-mb-2" style={{ width: '100%', height: 120 }} />
			</div>
		);
	}

	if (!allowed) {
		return (
			<div className="eemts-card tw-p-4 md:tw-p-6 eemts-rx-admin">
				<p className="tw-text-eemts-muted-text tw-mb-0">{tr('The admin console is available to administrators and user managers.')}</p>
			</div>
		);
	}

	const visibleSections = ADMIN_SECTIONS.filter((s) => !s.adminOnly || (isAdmin && opened));

	return (
		<div className="tw-grid tw-grid-cols-12 tw-gap-4 md:tw-gap-6 eemts-rx-admin">
			<nav aria-label={tr('Admin sections')} className="tw-col-span-12 lg:tw-hidden eemts-admin-jump-bar">
				{visibleSections.map((sec) => (
					<button
						key={sec.id}
						type="button"
						className={`eemts-admin-jump-pill tw-rounded-eemts-pill tw-text-fs-xs tw-font-semibold${expanded[sec.id] ? ' is-active' : ''}`}
						onClick={() => jumpToSection(sec.id)}
					>
						{tr(sec.pillLabel)}
					</button>
				))}
			</nav>
			<CollapsibleAdminSection
				id="users"
				title="Grant / Update User Access"
				colClass="tw-col-span-12 lg:tw-col-span-6"
				isNarrow={isNarrow}
				expanded={expanded.users}
				onToggle={() => toggleSection('users')}
				sectionRef={(el) => {
					sectionRefs.current.users = el;
				}}
				toggleRef={(el) => {
					toggleRefs.current.users = el;
				}}
			>
				<div className="eemts-card tw-p-4 md:tw-p-6">
					<h6 className="eemts-card-title tw-mb-4">{tr('Grant / Update User Access')}</h6>
					<UserAccessCard
						roles={roles}
						rolesError={rolesError}
						onRetryRoles={() => void loadConsole()}
						onSaved={loadConsole}
						continentMap={ctx?.continentMap as Record<string, Record<string, string[]>> | undefined}
						allowGlobal={Boolean(ctx?.isAdmin || ctx?.isGlobal)}
						editing={editing}
						onCancelEdit={() => setEditing(null)}
						onSupport={(u, a) => void support(u, a)}
						supportBusy={supportBusy}
					/>
					<UsersTable
						load={users}
						onRevoke={(u) => void revoke(u)}
						onRetry={() => void loadConsole()}
						revoking={revoking}
						onEdit={(u) => setEditing((cur) => (cur && String(cur.id) === String(u.id) ? null : u))}
						editingId={editing ? String(editing.id) : null}
					/>
				</div>
			</CollapsibleAdminSection>
			<CollapsibleAdminSection
				id="audit"
				title="Recent System Audit Log"
				colClass="tw-col-span-12 lg:tw-col-span-6"
				isNarrow={isNarrow}
				expanded={expanded.audit}
				onToggle={() => toggleSection('audit')}
				sectionRef={(el) => {
					sectionRefs.current.audit = el;
				}}
				toggleRef={(el) => {
					toggleRefs.current.audit = el;
				}}
			>
				<AuditCard load={audit} onRetry={() => void loadConsole()} />
			</CollapsibleAdminSection>
			{isAdmin && opened && (
				<CollapsibleAdminSection
					id="custom-fields"
					title="Custom Ministry Fields"
					colClass="tw-col-span-12"
					isNarrow={isNarrow}
					expanded={expanded['custom-fields']}
					onToggle={() => toggleSection('custom-fields')}
					sectionRef={(el) => {
						sectionRefs.current['custom-fields'] = el;
					}}
					toggleRef={(el) => {
						toggleRefs.current['custom-fields'] = el;
					}}
				>
					<CustomFieldsCard />
				</CollapsibleAdminSection>
			)}
			{isAdmin && opened && (
				<CollapsibleAdminSection
					id="google-sso"
					title="Google Workspace (@eeworks.org) OAuth 2.0"
					colClass="tw-col-span-12"
					isNarrow={isNarrow}
					expanded={expanded['google-sso']}
					onToggle={() => toggleSection('google-sso')}
					sectionRef={(el) => {
						sectionRefs.current['google-sso'] = el;
					}}
					toggleRef={(el) => {
						toggleRefs.current['google-sso'] = el;
					}}
				>
					<GoogleWorkspaceSsoCard />
				</CollapsibleAdminSection>
			)}
			{isAdmin && opened && (
				<CollapsibleAdminSection
					id="system-logs"
					title="EEMTS System Logs & Performance Telemetry"
					colClass="tw-col-span-12"
					isNarrow={isNarrow}
					expanded={expanded['system-logs']}
					onToggle={() => toggleSection('system-logs')}
					sectionRef={(el) => {
						sectionRefs.current['system-logs'] = el;
					}}
					toggleRef={(el) => {
						toggleRefs.current['system-logs'] = el;
					}}
				>
					<SystemLogsCard />
				</CollapsibleAdminSection>
			)}
			{isAdmin && opened && (
				<CollapsibleAdminSection
					id="data-quality"
					title="Data Quality & Completeness Scorecard"
					colClass="tw-col-span-12"
					isNarrow={isNarrow}
					expanded={expanded['data-quality']}
					onToggle={() => toggleSection('data-quality')}
					sectionRef={(el) => {
						sectionRefs.current['data-quality'] = el;
					}}
					toggleRef={(el) => {
						toggleRefs.current['data-quality'] = el;
					}}
				>
					<DataQualityScorecardCard />
				</CollapsibleAdminSection>
			)}
			{isAdmin && opened && (
				<CollapsibleAdminSection
					id="background-jobs"
					title="Background Jobs"
					colClass="tw-col-span-12"
					isNarrow={isNarrow}
					expanded={expanded['background-jobs']}
					onToggle={() => toggleSection('background-jobs')}
					sectionRef={(el) => {
						sectionRefs.current['background-jobs'] = el;
					}}
					toggleRef={(el) => {
						toggleRefs.current['background-jobs'] = el;
					}}
				>
					<BackgroundJobsPanel canRebuildRollups={isAdmin} />
				</CollapsibleAdminSection>
			)}
		</div>
	);
}
