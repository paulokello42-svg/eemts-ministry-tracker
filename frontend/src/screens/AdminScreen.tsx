/**
 * Admin console tab (#pane-admin), migrated from loadAdminConsole() / loadSystemLogs() and the
 * #eemts-portal-user-form handler in state.js. Talks to the REST API only through the shared
 * legacy apiFetch (auth header, CSRF, retries); the server still enforces require_user_manager.
 */
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Icon } from '../components/Icon';
import { apiFetch, apiPost } from '../legacy';
import { toastError } from '../records/RecordTable';
import { useLegacyState } from '../useLegacyState';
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

function UserAccessCard({ roles, onSaved }: { roles: AdminRole[]; onSaved: () => Promise<void> }) {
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
			document.getElementById(`${uid}-${first}`)?.focus();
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
					<label className="form-label small fw-semibold mb-1" htmlFor={`${uid}-roles`}>
						Assign Role(s) <span className="text-muted fw-normal">(Hold Ctrl/Cmd to select multiple)</span>
					</label>
					<select
						multiple
						size={4}
						className={`form-select form-select-sm eemts-rx-role-select${errors.roles ? ' is-invalid' : ''}`}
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

function UsersTable({ load, onRevoke, revoking }: { load: Load<AdminUser[]>; onRevoke: (u: AdminUser) => void; revoking: string | null }) {
	return (
		<div className="table-responsive mt-4">
			<table className="table eemts-airy-table table-sm align-middle mb-0">
				<thead>
					<tr>
						<th>Name</th>
						<th>Role</th>
						<th>Scope</th>
						<th>
							<span className="visually-hidden">Actions</span>
						</th>
					</tr>
				</thead>
				<tbody>
					{load.status === 'loading' ? (
						<tr>
							<td colSpan={4} className="text-center text-muted">
								Loading users...
							</td>
						</tr>
					) : load.status === 'error' ? (
						<tr>
							<td colSpan={4} className="text-center text-muted">
								{load.message}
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

function AuditCard({ load }: { load: Load<AuditLog[]> }) {
	return (
		<div className="eemts-card p-4">
			<h6 className="eemts-card-title mb-3">Recent System Audit Log</h6>
			<div className="table-responsive" style={{ maxHeight: 380, overflow: 'auto' }}>
				<table className="table eemts-airy-table table-sm align-middle mb-0 small">
					<thead>
						<tr>
							<th>Time</th>
							<th>User</th>
							<th>Action</th>
							<th>Details</th>
						</tr>
					</thead>
					<tbody>
						{load.status !== 'ready' ? (
							<tr>
								<td colSpan={4} className="text-center text-muted">
									{load.status === 'loading' ? 'Loading audit log...' : load.message}
								</td>
							</tr>
						) : load.data.length ? (
							load.data.map((l, i) => (
								<tr key={String(l.id ?? `${l.logged_at}-${i}`)}>
									<td className="text-nowrap">{l.logged_at}</td>
									<td>{l.user_name}</td>
									<td>
										<span className="badge bg-secondary">{l.action_type}</span>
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
					<h6 className="eemts-card-title mb-0">EEMTS System Logs &amp; Performance Telemetry</h6>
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
							<th>Time</th>
							<th>Level</th>
							<th>Category</th>
							<th>Message</th>
							<th className="text-end">Speed</th>
						</tr>
					</thead>
					<tbody>
						{load.status !== 'ready' ? (
							<tr>
								<td colSpan={5} className="text-center text-muted py-3">
									{load.status === 'loading' ? 'Loading system logs...' : load.message}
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
	const allowed = canManageUsers(ctx);
	const [users, setUsers] = useState<Load<AdminUser[]>>({ status: 'loading' });
	const [roles, setRoles] = useState<AdminRole[]>([]);
	const [audit, setAudit] = useState<Load<AuditLog[]>>({ status: 'loading' });
	const [revoking, setRevoking] = useState<string | null>(null);

	const loadConsole = useCallback(async () => {
		const [u, r, l] = await Promise.allSettled([
			apiFetch<{ users?: AdminUser[] }>('/admin/users'),
			apiFetch<{ roles?: AdminRole[] }>('/admin/roles'),
			apiFetch<{ logs?: AuditLog[] }>('/admin/audit-logs'),
		]);
		setUsers(u.status === 'fulfilled' ? { status: 'ready', data: u.value?.users ?? [] } : { status: 'error', message: errorMessage(u.reason, 'Unable to load users.') });
		if (r.status === 'fulfilled') setRoles(r.value?.roles ?? []);
		setAudit(l.status === 'fulfilled' ? { status: 'ready', data: l.value?.logs ?? [] } : { status: 'error', message: errorMessage(l.reason, 'Unable to load the audit log.') });
	}, []);

	useEffect(() => {
		if (allowed) void loadConsole();
	}, [allowed, loadConsole]);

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

	if (!allowed) {
		return (
			<div className="eemts-card p-4 eemts-rx-admin">
				<p className="text-muted mb-0">The admin console is available to administrators and user managers.</p>
			</div>
		);
	}

	return (
		<div className="row g-4 eemts-rx-admin">
			<div className="col-lg-6">
				<div className="eemts-card p-4">
					<h6 className="eemts-card-title mb-3">Grant / Update User Access</h6>
					<UserAccessCard roles={roles} onSaved={loadConsole} />
					<UsersTable load={users} onRevoke={(u) => void revoke(u)} revoking={revoking} />
				</div>
			</div>
			<div className="col-lg-6">
				<AuditCard load={audit} />
			</div>
			<div className="col-12">
				<SystemLogsCard />
			</div>
		</div>
	);
}
