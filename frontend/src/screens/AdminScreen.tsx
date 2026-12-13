/**
 * Admin console tab (#pane-admin), migrated from loadAdminConsole() / loadSystemLogs() and the
 * #eemts-portal-user-form handler in state.js. Talks to the REST API only through the shared
 * legacy apiFetch (auth header, CSRF, retries); the server still enforces require_user_manager.
 */
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Icon } from '../components/Icon';
import { TableBodySkeleton } from '../components/Skeleton';
import { apiFetch, apiPost } from '../legacy';
import { tr } from '../i18n';
import { toastError } from '../records/RecordTable';
import { useLegacyState } from '../useLegacyState';
import { usePaneOpened } from '../usePaneOpened';
import {
	DEFAULT_SYSLOG_SUMMARY,
	EMPTY_USER_FORM,
	LOG_LEVELS,
	canManageUsers,
	durationText,
	levelClass,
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

type Load<T> = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T };

function errorMessage(err: unknown, fallback: string): string {
	return err instanceof Error && err.message ? err.message : fallback;
}

function FieldError({ id, message }: { id: string; message?: string }) {
	return message ? (
		<div className="invalid-feedback d-block" id={id}>
			{message}
		</div>
	) : null;
}

function UserAccessCard({ roles, rolesError, onRetryRoles, onSaved }: { roles: AdminRole[]; rolesError: string; onRetryRoles: () => void; onSaved: () => Promise<void> }) {
	const uid = useId();
	const [values, setValues] = useState<UserFormValues>(EMPTY_USER_FORM);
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
		const errs = validateUserForm(values);
		setErrors(errs);
		const first = (Object.keys(errs) as Array<keyof UserFormValues>)[0];
		if (first) {
			const el = document.getElementById(`${uid}-${first}`);
			// On phones the role list is hidden in favour of the tap chips: focus the first chip instead.
			const chip = first === 'roles' && el && getComputedStyle(el).display === 'none'
				? document.getElementById(`${uid}-roles-chips`)?.querySelector<HTMLElement>('button')
				: null;
			(chip ?? el)?.focus();
			return;
		}
		setSaving(true);
		try {
			const res = await apiPost<{ queued?: boolean }>('/admin/users', userPayload(values));
			setValues(EMPTY_USER_FORM);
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
			<div className="row g-2">
				<div className="col-md-6">
					<label className="visually-hidden" htmlFor={`${uid}-fullName`}>
						Full Name
					</label>
					<input
						type="text"
						className={`form-control form-control-sm eemts-pill-input${errors.fullName ? ' is-invalid' : ''}`}
						placeholder="Full Name *"
						value={values.fullName}
						onChange={(e) => set('fullName', e.target.value)}
						{...field('fullName')}
					/>
					<FieldError id={`${uid}-fullName-err`} message={errors.fullName} />
				</div>
				<div className="col-md-6">
					<label className="visually-hidden" htmlFor={`${uid}-email`}>
						Email Address
					</label>
					<input
						type="email"
						className={`form-control form-control-sm eemts-pill-input${errors.email ? ' is-invalid' : ''}`}
						placeholder="Email Address *"
						value={values.email}
						onChange={(e) => set('email', e.target.value)}
						{...field('email')}
					/>
					<FieldError id={`${uid}-email-err`} message={errors.email} />
				</div>
				<div className="col-12">
					<label className="form-label small fw-semibold mb-1" htmlFor={`${uid}-roles`} id={`${uid}-roles-lbl`}>
						Assign Role(s) <span className="text-muted fw-normal d-none d-md-inline">(Hold Ctrl/Cmd to select multiple)</span>
					</label>
					<select
						multiple
						size={4}
						className={`form-select form-select-sm eemts-rx-role-select d-none d-md-block${errors.roles ? ' is-invalid' : ''}`}
						value={values.roles}
						onChange={(e) =>
							set(
								'roles',
								Array.from(e.target.selectedOptions, (o) => o.value),
							)
						}
						{...field('roles')}
					>
						{roles.map((r) => (
							<option key={r.name} value={r.name}>
								{r.name}
							</option>
						))}
					</select>
					{roles.length > 0 && (
						<div
							id={`${uid}-roles-chips`}
							className="eemts-rx-role-chips mt-md-2 d-md-none"
							role="group"
							aria-labelledby={`${uid}-roles-lbl`}
							aria-describedby={errors.roles ? `${uid}-roles-err` : undefined}
						>
							{roles.map((r) => {
								const picked = values.roles.includes(r.name);
								return (
									<button
										key={r.name}
										type="button"
										aria-pressed={picked}
										className={`eemts-rx-role-chip${picked ? ' is-picked' : ''}`}
										onClick={() => set('roles', picked ? values.roles.filter((x) => x !== r.name) : [...values.roles, r.name])}
									>
										{r.name}
									</button>
								);
							})}
						</div>
					)}
					{rolesError && (
						<div className="small eemts-rx-danger-text mt-1" role="alert">
							{rolesError}{' '}
							<button type="button" className="btn btn-sm btn-link p-0 fw-semibold" onClick={onRetryRoles}>
								Retry
							</button>
						</div>
					)}
					<FieldError id={`${uid}-roles-err`} message={errors.roles} />
				</div>
				<div className="col-md-6">
					<label className="visually-hidden" htmlFor={`${uid}-scope`}>
						Scope
					</label>
					<input
						type="text"
						className={`form-control form-control-sm eemts-pill-input${errors.scope ? ' is-invalid' : ''}`}
						placeholder="Scope (e.g. East Africa or Uganda, Kenya)"
						value={values.scope}
						onChange={(e) => set('scope', e.target.value)}
						{...field('scope')}
					/>
					<FieldError id={`${uid}-scope-err`} message={errors.scope} />
				</div>
				{notice && (
					<div className="col-12">
						<div className={`small mb-0 ${notice.tone === 'danger' ? 'text-danger' : 'text-muted'}`} role={notice.tone === 'danger' ? 'alert' : 'status'}>
							{notice.text}
						</div>
					</div>
				)}
				<div className="col-12 mt-2">
					<button type="submit" className="btn btn-sm eemts-btn-primary fw-semibold px-3" disabled={saving}>
						{saving ? 'Saving...' : 'Save User Access'}
					</button>
				</div>
			</div>
		</form>
	);
}

function UsersTable({ load, onRevoke, onRetry, revoking }: { load: Load<AdminUser[]>; onRevoke: (u: AdminUser) => void; onRetry: () => void; revoking: string | null }) {
	return (
		<div className="table-responsive mt-4">
			<table className="table eemts-airy-table table-sm align-middle mb-0">
				<thead>
					<tr>
						<th>{tr('Name')}</th>
						<th>{tr('Role')}</th>
						<th>{tr('Scope')}</th>
						<th>
							<span className="visually-hidden">Actions</span>
						</th>
					</tr>
				</thead>
				<tbody>
					{load.status === 'loading' ? (
						<TableBodySkeleton rows={3} colSpan={4} />
					) : load.status === 'error' ? (
						<tr>
							<td colSpan={4} className="text-center py-3" role="alert">
								<span className="eemts-rx-danger-text small me-2">{load.message}</span>
								<button type="button" className="btn btn-sm eemts-btn-outline fw-semibold" onClick={onRetry}>
									Retry
								</button>
							</td>
						</tr>
					) : load.data.length ? (
						load.data.map((u) => (
							<tr key={String(u.id)}>
								<td>
									<strong>{u.full_name}</strong>
									<div className="small text-muted">{u.email}</div>
								</td>
								<td>{u.role}</td>
								<td className="small">{u.jurisdiction_scope}</td>
								<td>
									<button
										type="button"
										className="btn btn-sm btn-outline-danger"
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
							<td colSpan={4} className="text-center text-muted">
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
		<div className="eemts-card p-3 p-md-4">
			<h6 className="eemts-card-title mb-3">{tr('Recent System Audit Log')}</h6>
			<div className="table-responsive" style={{ maxHeight: 380, overflow: 'auto' }}>
				<table className="table eemts-airy-table table-sm align-middle mb-0 small">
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
								<td colSpan={4} className="text-center py-3" role="alert">
									<span className="eemts-rx-danger-text small me-2">{load.message}</span>
									<button type="button" className="btn btn-sm eemts-btn-outline fw-semibold" onClick={onRetry}>
										Retry
									</button>
								</td>
							</tr>
						) : load.data.length ? (
							load.data.map((l, i) => (
								<tr key={String(l.id ?? `${l.logged_at}-${i}`)}>
									<td className="text-nowrap">{l.logged_at}</td>
									<td>{l.user_name}</td>
									<td>
										<span className="eemts-soft-badge">{l.action_type}</span>
									</td>
									<td>{l.details}</td>
								</tr>
							))
						) : (
							<tr>
								<td colSpan={4} className="text-center text-muted">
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
		<div className="eemts-card p-4">
			<div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
				<div>
					<h6 className="eemts-card-title mb-0">{tr('EEMTS System Logs & Performance Telemetry')}</h6>
					<div className="eemts-card-sub">{load.status === 'ready' ? systemLogSummary(load.data.stats) : DEFAULT_SYSLOG_SUMMARY}</div>
				</div>
				<div className="d-flex flex-wrap align-items-center gap-2">
					<select className="form-select form-select-sm eemts-pill-input w-auto" aria-label="Log level" value={level} onChange={(e) => setLevel(e.target.value)}>
						<option value="">All Levels</option>
						{LOG_LEVELS.map((l) => (
							<option key={l} value={l}>
								{l}
							</option>
						))}
					</select>
					<button type="button" className="btn btn-sm eemts-btn-outline fw-semibold" disabled={load.status === 'loading'} onClick={() => void refresh(level)}>
						<Icon name="refresh" className="eemts-icon-xs me-1" /> Refresh
					</button>
				</div>
			</div>
			<div className="table-responsive" style={{ maxHeight: 360, overflow: 'auto' }}>
				<table className="table eemts-airy-table table-sm align-middle mb-0 small">
					<thead>
						<tr>
							<th>{tr('Time')}</th>
							<th>{tr('Level')}</th>
							<th>{tr('Category')}</th>
							<th>{tr('Message')}</th>
							<th className="text-end">{tr('Speed')}</th>
						</tr>
					</thead>
					<tbody>
						{load.status === 'loading' ? (
							<TableBodySkeleton rows={4} colSpan={5} />
						) : load.status === 'error' ? (
							<tr>
								<td colSpan={5} className="text-center py-3" role="alert">
									<span className="eemts-rx-danger-text small me-2">{load.message}</span>
									<button type="button" className="btn btn-sm eemts-btn-outline fw-semibold" onClick={() => void refresh(level)}>
										Retry
									</button>
								</td>
							</tr>
						) : load.data.logs.length ? (
							load.data.logs.map((r, i) => (
								<tr key={String(r.id ?? `${r.logged_at}-${i}`)}>
									<td className="text-nowrap">{r.logged_at}</td>
									<td>
										<span className={`badge ${levelClass(r.level)}`}>{r.level}</span>
									</td>
									<td>
										<code>{r.category}</code>
									</td>
									<td>{r.message}</td>
									<td className="text-end text-nowrap">{durationText(r.duration_ms)}</td>
								</tr>
							))
						) : (
							<tr>
								<td colSpan={5} className="text-center text-muted py-3">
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
			<div className="eemts-card p-3 p-md-4 eemts-rx-admin" aria-busy="true" aria-label="Loading admin console">
				<div className="eemts-skel eemts-skel-lg mb-3" style={{ width: '36%' }} />
				<div className="eemts-skel mb-2" style={{ width: '100%', height: 120 }} />
			</div>
		);
	}

	if (!allowed) {
		return (
			<div className="eemts-card p-3 p-md-4 eemts-rx-admin">
				<p className="text-muted mb-0">The admin console is available to administrators and user managers.</p>
			</div>
		);
	}

	return (
		<div className="row g-4 eemts-rx-admin">
			<div className="col-lg-6">
				<div className="eemts-card p-3 p-md-4">
					<h6 className="eemts-card-title mb-3">{tr('Grant / Update User Access')}</h6>
					<UserAccessCard roles={roles} rolesError={rolesError} onRetryRoles={() => void loadConsole()} onSaved={loadConsole} />
					<UsersTable load={users} onRevoke={(u) => void revoke(u)} onRetry={() => void loadConsole()} revoking={revoking} />
				</div>
			</div>
			<div className="col-lg-6">
				<AuditCard load={audit} onRetry={() => void loadConsole()} />
			</div>
			<div className="col-12">
				<SystemLogsCard />
			</div>
		</div>
	);
}
