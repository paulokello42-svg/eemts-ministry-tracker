/**
 * Admin console tab (#pane-admin), migrated from loadAdminConsole() / loadSystemLogs() and the
 * #eemts-portal-user-form handler in state.js. Talks to the REST API only through the shared
 * legacy apiFetch (auth header, CSRF, retries); the server still enforces require_user_manager.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { Icon } from '../components/Icon';
import { TableBodySkeleton } from '../components/Skeleton';
import { apiFetch, apiPost } from '../legacy';
import { tr } from '../i18n';
import { toastError } from '../records/RecordTable';
import { FieldError as UiFieldError } from '../ui';
import { useLegacyState } from '../useLegacyState';
import { usePaneOpened } from '../usePaneOpened';
import {
	DEFAULT_SYSLOG_SUMMARY,
	EMPTY_USER_FORM,
	LOG_LEVELS,
	canManageUsers,
	durationText,
	addScopeToken,
	levelClass,
	scopeOptions,
	scopeTokens,
	systemLogSummary,
	userPayload,
	validateUserForm,
	type AdminRole,
	type AdminUser,
	type AuditLog,
	type SystemLog,
	type SystemLogStats,
	type UserFormErrors,
	type UserFormValues,
} from './admin/model';
import { ScopePicker } from './admin/ScopePicker';

type Load<T> = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T };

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
}: {
	roles: AdminRole[];
	rolesError: string;
	onRetryRoles: () => void;
	onSaved: () => Promise<void>;
	continentMap: Record<string, Record<string, string[]>> | undefined;
	allowGlobal: boolean;
}) {
	const uid = useId();
	const [values, setValues] = useState<UserFormValues>(EMPTY_USER_FORM);
	const [scopeDraft, setScopeDraft] = useState('');
	const places = useMemo(() => scopeOptions(continentMap, allowGlobal), [continentMap, allowGlobal]);
	const [errors, setErrors] = useState<UserFormErrors>({});
	const [submitted, setSubmitted] = useState(false);
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<{ tone: 'danger' | 'info'; text: string } | null>(null);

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
			if (res && res.queued) {
				setNotice({ tone: 'info', text: 'Saved locally — syncing when you are back online.' });
			} else {
				window.EEMTS_UI?.toast('User access saved.', 'success');
				await onSaved();
			}
		} catch (err) {
			setNotice({ tone: 'danger', text: errorMessage(err, 'Could not save user access.') });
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
		<form noValidate onSubmit={(e) => void submit(e)} aria-label="Grant or update user access">
			<div className="tw-grid tw-grid-cols-12 tw-gap-2">
				<div className="tw-col-span-12 md:tw-col-span-6">
					<label className="eemts-ui-label eemts-ui-small tw-font-semibold tw-mb-1" htmlFor={`${uid}-fullName`}>
						Full Name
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
						Email Address
					</label>
					<input
						type="email"
						inputMode="email"
						autoComplete="off"
						spellCheck={false}
						className="eemts-ui-control eemts-ui-control-sm eemts-pill-input"
						placeholder="name@example.org"
						value={values.email}
						onChange={(e) => set('email', e.target.value)}
						{...field('email')}
					/>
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
								Retry
							</button>
						</div>
					)}
					<FieldError id={`${uid}-roles-err`} message={errors.roles} />
				</div>
				<div className="tw-col-span-12">
					<label className="eemts-ui-label eemts-ui-small tw-font-semibold tw-mb-1" htmlFor={`${uid}-scope`}>
						Scope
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
						{saving ? 'Saving...' : 'Save User Access'}
					</button>
				</div>
			</div>
		</form>
	);
}

function UsersTable({ load, onRevoke, onRetry, revoking }: { load: Load<AdminUser[]>; onRevoke: (u: AdminUser) => void; onRetry: () => void; revoking: string | null }) {
	return (
		<div className="eemts-ui-table-wrap tw-mt-6">
			<table className="eemts-ui-table eemts-airy-table tw-align-middle tw-mb-0">
				<thead>
					<tr>
						<th>{tr('Name')}</th>
						<th>{tr('Role')}</th>
						<th>{tr('Scope')}</th>
						<th>
							<span className="tw-sr-only">Actions</span>
						</th>
					</tr>
				</thead>
				<tbody>
					{load.status === 'loading' ? (
						<TableBodySkeleton rows={3} colSpan={4} />
					) : load.status === 'error' ? (
						<tr>
							<td colSpan={4} className="tw-text-center tw-py-4" role="alert">
								<span className="eemts-rx-danger-text eemts-ui-small tw-me-2">{load.message}</span>
								<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" onClick={onRetry}>
									Retry
								</button>
							</td>
						</tr>
					) : load.data.length ? (
						load.data.map((u) => (
							<tr key={String(u.id)}>
								<td>
									<strong>{u.full_name}</strong>
									<div className="eemts-ui-small tw-text-eemts-muted-text">{u.email}</div>
								</td>
								<td>{u.role}</td>
								<td className="eemts-ui-small">{u.jurisdiction_scope}</td>
								<td>
									<button
										type="button"
										className="eemts-ui-btn eemts-ui-btn-sm eemts-ui-btn-danger-outline"
										title="Revoke access"
										aria-label={`Revoke access for ${u.full_name}`}
										disabled={revoking === String(u.id)}
										onClick={() => onRevoke(u)}
									>
										<Icon name="userX" />
									</button>
								</td>
							</tr>
						))
					) : (
						<tr>
							<td colSpan={4} className="tw-text-center tw-text-eemts-muted-text">
								No users added yet.
							</td>
						</tr>
					)}
				</tbody>
			</table>
		</div>
	);
}

function AuditCard({ load, onRetry }: { load: Load<AuditLog[]>; onRetry: () => void }) {
	return (
		<div className="eemts-card tw-p-4 md:tw-p-6">
			<h6 className="eemts-card-title tw-mb-4">{tr('Recent System Audit Log')}</h6>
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
										Retry
									</button>
								</td>
							</tr>
						) : load.data.length ? (
							load.data.map((l, i) => (
								<tr key={String(l.id ?? `${l.logged_at}-${i}`)}>
									<td className="tw-whitespace-nowrap">{l.logged_at}</td>
									<td>{l.user_name}</td>
									<td>
										<span className="eemts-soft-badge">{l.action_type}</span>
									</td>
									<td>{l.details}</td>
								</tr>
							))
						) : (
							<tr>
								<td colSpan={4} className="tw-text-center tw-text-eemts-muted-text">
									No audit events recorded yet.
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
			if (mine === seq.current) setLoad({ status: 'error', message: 'Unable to load system logs.' });
		}
	}, []);

	useEffect(() => {
		void refresh(level);
	}, [level, refresh]);

	return (
		<div className="eemts-card tw-p-6">
			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mb-4">
				<div>
					<h6 className="eemts-card-title tw-mb-0">{tr('EEMTS System Logs & Performance Telemetry')}</h6>
					<div className="eemts-card-sub">{load.status === 'ready' ? systemLogSummary(load.data.stats) : DEFAULT_SYSLOG_SUMMARY}</div>
				</div>
				<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
					<select className="eemts-ui-control eemts-ui-select eemts-ui-control-sm eemts-pill-input tw-w-auto" aria-label="Log level" value={level} onChange={(e) => setLevel(e.target.value)}>
						<option value="">All Levels</option>
						{LOG_LEVELS.map((l) => (
							<option key={l} value={l}>
								{l}
							</option>
						))}
					</select>
					<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" disabled={load.status === 'loading'} onClick={() => void refresh(level)}>
						<Icon name="refresh" className="eemts-icon-xs tw-me-1" /> Refresh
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
										Retry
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
									No EEMTS system log entries found.
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>
		</div>
	);
}

export function AdminScreen() {
	const ctx = useLegacyState((s) => s.context);
	const isLoadingCtx = useLegacyState((s) => Boolean(s.isLoading && !s.context));
	const allowed = canManageUsers(ctx);
	const [users, setUsers] = useState<Load<AdminUser[]>>({ status: 'loading' });
	const [roles, setRoles] = useState<AdminRole[]>([]);
	const [rolesError, setRolesError] = useState('');
	const [audit, setAudit] = useState<Load<AuditLog[]>>({ status: 'loading' });
	const [revoking, setRevoking] = useState<string | null>(null);
	const consoleSeq = useRef(0);

	const loadConsole = useCallback(async () => {
		const mine = ++consoleSeq.current;
		const [u, r, l] = await Promise.allSettled([
			apiFetch<{ users?: AdminUser[] }>('/admin/users'),
			apiFetch<{ roles?: AdminRole[] }>('/admin/roles'),
			apiFetch<{ logs?: AuditLog[] }>('/admin/audit-logs'),
		]);
		if (mine !== consoleSeq.current) return;
		setUsers(u.status === 'fulfilled' ? { status: 'ready', data: u.value?.users ?? [] } : { status: 'error', message: errorMessage(u.reason, 'Unable to load users.') });
		if (r.status === 'fulfilled') {
			setRoles(r.value?.roles ?? []);
			setRolesError('');
		} else {
			setRolesError(errorMessage(r.reason, 'Unable to load roles.'));
		}
		setAudit(l.status === 'fulfilled' ? { status: 'ready', data: l.value?.logs ?? [] } : { status: 'error', message: errorMessage(l.reason, 'Unable to load the audit log.') });
	}, []);

	// Fetched when an admin first opens the tab, not at every sign-in.
	const opened = usePaneOpened('admin');
	useEffect(() => {
		if (allowed && opened) void loadConsole();
	}, [allowed, opened, loadConsole]);

	const revoke = async (u: AdminUser) => {
		const confirm = window.EEMTS_UI?.confirmDialog;
		if (confirm && !(await confirm('Revoke User Access', `Revoke portal access for ${u.full_name}?`, 'Revoke', true))) return;
		setRevoking(String(u.id));
		try {
			await apiFetch(`/admin/users/${encodeURIComponent(String(u.id))}`, { method: 'DELETE' });
			window.EEMTS_UI?.toast(`Access revoked for ${u.full_name}.`, 'success');
			await loadConsole();
		} catch (err) {
			toastError(err, 'Could not revoke access.');
		} finally {
			setRevoking(null);
		}
	};

	if (isLoadingCtx) {
		return (
			<div className="eemts-card tw-p-4 md:tw-p-6 eemts-rx-admin" aria-busy="true" aria-label="Loading admin console">
				<div className="eemts-skel eemts-skel-lg tw-mb-4" style={{ width: '36%' }} />
				<div className="eemts-skel tw-mb-2" style={{ width: '100%', height: 120 }} />
			</div>
		);
	}

	if (!allowed) {
		return (
			<div className="eemts-card tw-p-4 md:tw-p-6 eemts-rx-admin">
				<p className="tw-text-eemts-muted-text tw-mb-0">The admin console is available to administrators and user managers.</p>
			</div>
		);
	}

	return (
		<div className="tw-grid tw-grid-cols-12 tw-gap-6 eemts-rx-admin">
			<div className="tw-col-span-12 lg:tw-col-span-6">
				<div className="eemts-card tw-p-4 md:tw-p-6">
					<h6 className="eemts-card-title tw-mb-4">{tr('Grant / Update User Access')}</h6>
					<UserAccessCard
						roles={roles}
						rolesError={rolesError}
						onRetryRoles={() => void loadConsole()}
						onSaved={loadConsole}
						continentMap={ctx?.continentMap as Record<string, Record<string, string[]>> | undefined}
						allowGlobal={Boolean(ctx?.isAdmin || ctx?.isGlobal)}
					/>
					<UsersTable load={users} onRevoke={(u) => void revoke(u)} onRetry={() => void loadConsole()} revoking={revoking} />
				</div>
			</div>
			<div className="tw-col-span-12 lg:tw-col-span-6">
				<AuditCard load={audit} onRetry={() => void loadConsole()} />
			</div>
			<div className="tw-col-span-12">
				{opened ? <SystemLogsCard /> : null}
			</div>
		</div>
	);
}
